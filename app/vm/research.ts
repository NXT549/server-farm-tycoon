// The Research program's view-model (M94, DESIGN §27.8.2). Who researches what, the board of candidates, each
// queue's list with its Move up / Move down / Remove / Add buttons, the all-nighter and the finance studies. Every
// button is a ButtonVM from buttonFor, so its refusal comes from check() and cannot drift from the rules. Pure.
import { BALANCE, QUEUE_IDS, type EraId, type QueueId, type StudyId, type TechId } from '../../content/index';
import { effectiveEra, eraDef, type Command, type Game } from '../../core/index';
import { HIRE_ERA, QUEUE_ITEMS, boostWait, eraOfStudy, hoursOf, isFinance, isOpen, isScript, outputOf, payroll, signingFee, staffCap, studied, studyRatio, targetOf } from '../../core/queries/research';
import { eraLabel, scriptHint, techHint } from '../text/era';
import { formatMoney } from '../text/format';
import { FINANCE_TEXT, QUEUE_BLURB, QUEUE_LABEL, studyLabel } from '../text/labels';
import { buttonFor, type ButtonVM, type ChipVM } from './buttons';

const R = BALANCE.research;
const PERCENT = 100;

export interface PersonVM {
  key: 'you' | number;
  name: string;
  skill: number;
  /** "$3.20/h", or "Founder" for you. */
  pay: string;
  queue: QueueId;
  /** What their hours go to this hour. */
  working: string;
  /** One chip per queue; the active one is theirs. */
  move: ChipVM[];
  /** Let them go (two-step: `confirm` is its key); null for you. */
  fire: { b: ButtonVM; confirm: string } | null;
}

export interface ItemVM {
  id: StudyId;
  label: string;
  pct: number;
  /** Where it stands: experience and research, in their units. */
  detail: string;
  /** "Opens in Era 3 · Data Hall" when its era is ahead (study still counts). */
  later: string | null;
}

export interface QueuedVM extends ItemVM {
  up: ButtonVM | null;
  down: ButtonVM | null;
  remove: ButtonVM;
}

export interface QueueVM {
  id: QueueId;
  label: string;
  blurb: string;
  /** People on it (you count). */
  people: number;
  /** What its researchers work on now, in words. */
  now: string;
  items: QueuedVM[];
  /** The idle path's note when the list is empty. */
  idle: string | null;
  /** Open items not in the list, each with its Add button. */
  add: (ItemVM & { b: ButtonVM })[];
}

export interface CandidateVM {
  id: number;
  name: string;
  skill: number;
  pay: string;
  fee: string;
  hire: ButtonVM;
}

export interface ResearchVM {
  /** "You and 2 staff · 5 research-hours an hour · payroll $7.50/h". */
  summary: string;
  boost: { b: ButtonVM; status: string; on: boolean };
  people: PersonVM[];
  hire: {
    /** Why nobody can be hired yet (the Basement), else null. */
    locked: string | null;
    cap: string;
    /** "New faces in 14h". */
    refresh: string;
    candidates: CandidateVM[];
  };
  tabs: { id: QueueId; label: string; people: number }[];
  queue: QueueVM;
  finance: { id: StudyId; label: string; effect: string; done: boolean; pct: number }[];
}

const CENTS = 2; // decimals: salaries and fees are a few dollars, so the cents matter
const pay = (perHour: number): string => `${formatMoney(perHour, CENTS)}/h`;
const hoursText = (h: number): string => `${Math.floor(h)}h`;

function itemVM(g: Game, id: StudyId): ItemVM {
  const w = g.world;
  const pct = Math.min(PERCENT, PERCENT * studyRatio(w, id));
  const studiedH = `research ${Math.floor(w.research.study[id])} / ${hoursOf(id)}h`;
  if (isFinance(id)) return { id, label: studyLabel(id), pct, detail: `${FINANCE_TEXT[id].effect} · ${studiedH}`, later: null };
  // A script is learned like a tech: by doing its chore, or by research (V22, DESIGN §28.3).
  const hint = isScript(id) ? scriptHint(id) : techHint(id as TechId);
  const era = eraOfStudy(id) as EraId;
  return { id, label: studyLabel(id), pct, detail: `${hint} · ${studiedH}`, later: era > effectiveEra(w) ? `Opens in ${eraLabel(era)}` : null };
}

/** What `queue`'s researchers work on now: an item of its own, or the queue it hands its hours to. */
function nowText(g: Game, queue: QueueId): string {
  const id = targetOf(g.world, queue);
  if (id === null) return 'Nothing left to research anywhere';
  if (QUEUE_ITEMS[queue].includes(id)) return studyLabel(id);
  return `Nothing here for now: helps ${QUEUE_LABEL[QUEUE_IDS.find((q) => QUEUE_ITEMS[q].includes(id)) ?? queue]} with ${studyLabel(id)}`;
}

function queueVM(g: Game, q: QueueId): QueueVM {
  const w = g.world;
  const list = w.research.queues[q];
  const set = (items: StudyId[]): Command => ({ t: 'research.queue', queue: q, items });
  const people = (w.research.you === q ? 1 : 0) + w.research.staff.filter((s) => s.queue === q).length;
  const items = list.map((id, i): QueuedVM => {
    const swap = (j: number): StudyId[] => list.map((x, k) => (k === i ? (list[j] ?? x) : k === j ? id : x));
    return {
      ...itemVM(g, id),
      up: i > 0 ? buttonFor(g, set(swap(i - 1)), 'Move up', 'Work on this one sooner', 'ghost') : null,
      down: i < list.length - 1 ? buttonFor(g, set(swap(i + 1)), 'Move down', 'Work on this one later', 'ghost') : null,
      remove: buttonFor(g, set(list.filter((x) => x !== id)), 'Remove', 'Take it off the list (its research so far is kept)', 'ghost'),
    };
  });
  const add = QUEUE_ITEMS[q]
    .filter((id) => !list.includes(id) && isOpen(w, id))
    .map((id) => ({ ...itemVM(g, id), b: buttonFor(g, set([...list, id]), 'Add', `Put ${studyLabel(id)} at the end of the list`, 'ghost') }));
  const target = targetOf(w, q);
  return {
    id: q,
    label: QUEUE_LABEL[q],
    blurb: QUEUE_BLURB[q],
    people,
    now: nowText(g, q),
    items,
    idle: list.length ? null : `The list is empty, so it works on what is closest to done${target && QUEUE_ITEMS[q].includes(target) ? `: ${studyLabel(target)} now` : ''}. Add items to choose the order yourself.`,
    add,
  };
}

function personMoves(g: Game, staff: number | 'you', current: QueueId): ChipVM[] {
  return QUEUE_IDS.map((q): ChipVM => ({ ...buttonFor(g, { t: 'staff.assign', staff, queue: q }, QUEUE_LABEL[q], `Work on ${QUEUE_LABEL[q]}`), active: q === current }));
}

export function researchVM(g: Game, ui: { tab: QueueId }): ResearchVM {
  const w = g.world;
  const r = w.research;
  const output = outputOf(w, R.youSkill) + r.staff.reduce((a, s) => a + outputOf(w, s.skill), 0);
  const cap = staffCap(w);
  const wait = boostWait(w);
  const on = r.boostTicks > 0;
  const people: PersonVM[] = [
    { key: 'you', name: 'You', skill: R.youSkill, pay: 'Founder', queue: r.you, working: nowText(g, r.you), move: personMoves(g, 'you', r.you), fire: null },
    ...r.staff.map((s): PersonVM => ({
      key: s.id,
      name: s.name,
      skill: s.skill,
      pay: pay(s.salary),
      queue: s.queue,
      working: nowText(g, s.queue),
      move: personMoves(g, s.id, s.queue),
      fire: { b: buttonFor(g, { t: 'staff.fire', staff: s.id }, 'Let go', `${s.name} leaves; nothing is refunded`, 'danger'), confirm: `fire:${s.id}` },
    })),
  ];
  return {
    summary: `${r.staff.length ? `You and ${r.staff.length} staff` : 'You alone'} · ${output} research-hour${output === 1 ? '' : 's'} an hour${on ? ' (all-nighter)' : ''} · payroll ${pay(payroll(w))}`,
    boost: {
      b: buttonFor(g, { t: 'research.boost' }, 'Pull an all-nighter', `Everyone's research ×${R.boost.mult} for ${R.boost.ticks}h, then ${R.boost.rest}h of rest`, 'primary', 'flask'),
      status: on ? `All-nighter: ${hoursText(r.boostTicks)} left, research ×${R.boost.mult}` : wait > 0 ? `The team is resting: ready in ${hoursText(wait)}` : `Ready: research ×${R.boost.mult} for ${R.boost.ticks}h`,
      on,
    },
    people,
    hire: {
      locked: cap > 0 ? null : `You research alone until ${eraLabel(HIRE_ERA as EraId)}; from there you can hire`,
      cap: `${r.staff.length} of ${cap} staff in ${eraDef(effectiveEra(w)).name}`,
      refresh: cap > 0 ? `New faces in ${hoursText(Math.max(0, r.refreshAt - w.tick))}` : '',
      candidates: r.candidates.map((c): CandidateVM => ({
        id: c.id,
        name: c.name,
        skill: c.skill,
        pay: pay(c.salary),
        fee: formatMoney(signingFee(c.salary), CENTS),
        hire: buttonFor(g, { t: 'staff.hire', candidate: c.id }, `Hire · ${formatMoney(signingFee(c.salary), CENTS)}`, `${c.name} researches ${c.skill}h an hour for ${pay(c.salary)}, from the signing fee on`, 'primary'),
      })),
    },
    tabs: QUEUE_IDS.map((q) => ({ id: q, label: QUEUE_LABEL[q], people: (r.you === q ? 1 : 0) + r.staff.filter((s) => s.queue === q).length })),
    queue: queueVM(g, ui.tab),
    finance: QUEUE_ITEMS.finance.map((id) => ({ id, label: studyLabel(id), effect: isFinance(id) ? FINANCE_TEXT[id].effect : '', done: studied(w, id), pct: Math.min(PERCENT, PERCENT * studyRatio(w, id)) })),
  };
}
