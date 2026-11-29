// Research's commands (V21, DESIGN §27.8.2): hire from the board, let someone go, put people on queues, set what a
// queue works on, and pull an all-nighter. New in v3 "98": no legacy action to match.
import { BALANCE, QUEUE_IDS, type EraId, type QueueId, type StudyId } from '../../content/index';
import { HIRE_ERA, QUEUE_ITEMS, hasWorkNow, signingFee, staffCap, studied } from '../queries/research';
import type { Game, Reason, World } from '../types/index';
import type { CommandDefs } from './def';

const R = BALANCE.research;

/** This group's commands. */
export type ResearchCommand =
  /** Hire a candidate from the board: a day's pay to sign, then the salary every hour. */
  | { t: 'staff.hire'; candidate: number }
  /** Let a researcher go. Nothing is refunded. */
  | { t: 'staff.fire'; staff: number }
  /** Put a researcher, or yourself ('you'), on a queue. */
  | { t: 'staff.assign'; staff: number | 'you'; queue: QueueId }
  /** What a queue works on, first first. An empty list is its idle path: the closest item of its kind. */
  | { t: 'research.queue'; queue: QueueId; items: StudyId[] }
  /** Pull an all-nighter: every researcher's output doubled for a while, then a rest. */
  | { t: 'research.boost' };

/** Why this group's commands are refused. */
export type ResearchReasonCode =
  /** { era }: hiring comes with that era. */
  | 'staffLocked'
  | 'noSuchCandidate'
  /** { cap }: as many people as this era allows. */
  | 'staffFull'
  /** { need }: the signing fee. */
  | 'noCash'
  | 'noSuchStaff'
  | 'noSuchQueue'
  /** That researcher (or you) already works on that queue. */
  | 'alreadyOnQueue'
  /** { item, queue }: the item belongs to another queue. */
  | 'notInQueue'
  /** { item }: learned or done already. */
  | 'alreadyStudied'
  /** { item }: listed twice. */
  | 'repeatedItem'
  /** { left }: hours left of the all-nighter running. */
  | 'boostRunning'
  /** { wait }: hours until the team can pull another. */
  | 'boostResting';

/** What this group's commands report. */
export type ResearchEvent =
  | { t: 'staff.hired'; name: string; skill: number; salary: number }
  | { t: 'staff.left'; name: string }
  | { t: 'research.boosted'; ticks: number };

/**
 * The queue a new hire starts on: the one with the fewest people (you count) that has work for now, in the
 * program's order on a tie. Hardware when none has.
 */
export function defaultQueue(w: World): QueueId {
  const people = (q: QueueId): number => (w.research.you === q ? 1 : 0) + w.research.staff.filter((s) => s.queue === q).length;
  let best: QueueId | null = null;
  for (const q of QUEUE_IDS) {
    if (!hasWorkNow(w, q)) continue;
    if (best === null || people(q) < people(best)) best = q;
  }
  return best ?? 'hardware';
}

function hireReason(g: Game, candidate: number): Reason | null {
  const w = g.world;
  const cap = staffCap(w);
  if (cap <= 0) return { code: 'staffLocked', era: HIRE_ERA as EraId };
  const c = w.research.candidates.find((x) => x.id === candidate);
  if (!c) return { code: 'noSuchCandidate' };
  if (w.research.staff.length >= cap) return { code: 'staffFull', cap };
  const fee = signingFee(c.salary);
  if (w.cash < fee) return { code: 'noCash', need: fee };
  return null;
}

function queueReason(w: World, queue: QueueId, items: readonly StudyId[]): Reason | null {
  if (!QUEUE_IDS.includes(queue)) return { code: 'noSuchQueue' };
  const seen = new Set<StudyId>();
  for (const item of items) {
    if (!QUEUE_ITEMS[queue].includes(item)) return { code: 'notInQueue', item, queue };
    if (studied(w, item)) return { code: 'alreadyStudied', item };
    if (seen.has(item)) return { code: 'repeatedItem', item };
    seen.add(item);
  }
  return null;
}

export const RESEARCH_COMMANDS: CommandDefs<ResearchCommand> = {
  'staff.hire': {
    check: (g, c) => hireReason(g, c.candidate),
    run(g, c, out) {
      const w = g.world;
      const r = w.research;
      const cand = r.candidates.find((x) => x.id === c.candidate);
      if (!cand) return; // check() found it
      w.cash -= signingFee(cand.salary);
      r.candidates = r.candidates.filter((x) => x.id !== cand.id);
      r.staff.push({ ...cand, queue: defaultQueue(w), hiredAt: w.tick });
      out.push({ t: 'staff.hired', name: cand.name, skill: cand.skill, salary: cand.salary });
    },
  },
  'staff.fire': {
    check: (g, c) => (g.world.research.staff.some((s) => s.id === c.staff) ? null : { code: 'noSuchStaff' }),
    run(g, c, out) {
      const r = g.world.research;
      const who = r.staff.find((s) => s.id === c.staff);
      r.staff = r.staff.filter((s) => s.id !== c.staff);
      if (who) out.push({ t: 'staff.left', name: who.name });
    },
  },
  'staff.assign': {
    check(g, c) {
      const r = g.world.research;
      if (!QUEUE_IDS.includes(c.queue)) return { code: 'noSuchQueue' };
      const now = c.staff === 'you' ? r.you : r.staff.find((s) => s.id === c.staff)?.queue;
      if (now === undefined) return { code: 'noSuchStaff' };
      if (now === c.queue) return { code: 'alreadyOnQueue' };
      return null;
    },
    run(g, c) {
      const r = g.world.research;
      if (c.staff === 'you') r.you = c.queue;
      else for (const s of r.staff) if (s.id === c.staff) s.queue = c.queue;
    },
  },
  'research.queue': {
    check: (g, c) => queueReason(g.world, c.queue, c.items),
    run(g, c) {
      g.world.research.queues[c.queue] = [...c.items];
    },
  },
  'research.boost': {
    check(g): Reason | null {
      const w = g.world;
      if (w.research.boostTicks > 0) return { code: 'boostRunning', left: w.research.boostTicks };
      if (w.tick < w.research.boostReadyAt) return { code: 'boostResting', wait: w.research.boostReadyAt - w.tick };
      return null;
    },
    run(g, _c, out) {
      const w = g.world;
      w.research.boostTicks = R.boost.ticks;
      w.research.boostReadyAt = w.tick + R.boost.ticks + R.boost.rest;
      out.push({ t: 'research.boosted', ticks: R.boost.ticks });
    },
  },
};
