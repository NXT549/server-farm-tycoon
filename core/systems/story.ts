// Moments and Founder's Calls (decisions ST1, FC1, AU2): story beats and decisions, each once per
// company. A moment fires only in its own era, the first in list order whose trigger holds, at most
// one a tick. Calls are scheduled and picked on the story stream; an unanswered call takes its
// default when its time runs out. The rules live here; titles, text and button labels are app text.
// Ported from src/sim/story.ts (stepStory, stepCalls, resolveCall, the call effects). V22 (DESIGN §28.5.2): the
// moments follow your friend's MMO, the anchor client, and the calls are a hosting company's.
import { BALANCE, SCRIPT_IDS, type EraId } from '../../content/index';
import { effectiveEra } from '../derived/mods';
import { touchMods } from '../ops/_rev';
import type { TickCtx } from '../pipeline';
import { anchorOf, anchorPlayers, clampRep, slotsUsed } from '../queries/contracts';
import { goalsMet, nextEra } from '../queries/goals';
import { callAnswered } from '../queries/story';
import { rngInt, rngPick } from '../rng';
import type { Game, GameEvent, World } from '../types/index';
import { derive } from '../derived/index';

const S = BALANCE.story;
const M = S.moments;
const C = S.calls;
const DAY = BALANCE.time.ticksPerDay;
const SATISFACTION_MAX = BALANCE.contracts.satMax;

/** You still host your friend's MMO. */
const anchorHere = (g: Game): boolean => anchorOf(g.world) !== undefined;
/** Its players log in: it has somewhere to run. */
const anchorHosted = (g: Game): boolean => (anchorOf(g.world)?.host ?? null) !== null;
const players = (w: World): number => {
  const a = anchorOf(w);
  return a ? anchorPlayers(a) : 0;
};
/** A script has done its first chore for you (V22, DESIGN §28.5.2). */
const scriptWorked = (g: Game): boolean => SCRIPT_IDS.some((id) => g.world.automation.scripts[id].jobs > 0);
const readyToMove = (g: Game): boolean => {
  const next = nextEra(g.world);
  return next !== null && goalsMet(g, next);
};

export interface MomentRule {
  id: string;
  era: EraId;
  when: (g: Game) => boolean;
}

/** In announcement order within each era. firstScript is listed in the Basement and the Garage: it is told in whichever
 * of the two a script first does a chore in (once, like every moment). */
export const MOMENTS: readonly MomentRule[] = [
  { id: 'firstLogin', era: 1, when: anchorHosted },
  { id: 'fuse', era: 1, when: (g) => g.world.power.fuseTicks > 0 },
  { id: 'hot', era: 1, when: (g) => g.world.progress.exp.hotHours > 0 },
  { id: 'rent', era: 1, when: (g) => g.world.contracts.completed >= 1 || (slotsUsed(g.world) >= derive(g).mods.slots && slotsUsed(g.world) > 0) },
  { id: 'firstScript', era: 1, when: scriptWorked },
  { id: 'hundred', era: 1, when: (g) => players(g.world) >= M.hundred },
  { id: 'outgrown', era: 1, when: readyToMove },
  { id: 'firstAttack', era: 2, when: (g) => g.world.ddos.active !== null },
  { id: 'twoRacks', era: 2, when: (g) => Object.keys(g.world.cables).length > 0 },
  { id: 'firstScript', era: 2, when: scriptWorked },
  { id: 'thousand', era: 2, when: (g) => players(g.world) >= M.thousand },
  { id: 'lease', era: 2, when: readyToMove },
  { id: 'theSea', era: 3, when: (g) => players(g.world) >= M.theSea },
  { id: 'listing', era: 3, when: readyToMove },
  { id: 'farAway', era: 4, when: (g) => g.world.sites.length > 0 },
  { id: 'goodPing', era: 4, when: (g) => players(g.world) >= M.goodPing },
  { id: 'twoLights', era: 4, when: (g) => g.world.sites.length >= M.twoLights },
  { id: 'goGlobal', era: 4, when: readyToMove },
  { id: 'fourAM', era: 5, when: (g) => g.world.sites.length >= M.twoLights && g.world.progress.exp.repairs > 0 },
  { id: 'byHand', era: 5, when: readyToMove },
  { id: 'threeAM', era: 6, when: (g) => g.world.tick % DAY === M.threeAmHour },
  { id: 'theCourse', era: 6, when: (g) => g.world.company.course !== null },
  { id: 'stillThere', era: 6, when: anchorHere },
  { id: 'quietRoom', era: 6, when: (g) => g.world.story.moments.includes('theCourse') && g.world.story.moments.includes('threeAM') },
];

// ---- Founder's Calls ----

const addRep = (w: World, n: number) => (w.reputation = clampRep(w.reputation + n));
/** The anchor's satisfaction, up or down, kept in 0–satMax. */
const pleaseAnchor = (w: World, n: number) => {
  const a = anchorOf(w);
  if (a) a.satisfaction = Math.max(0, Math.min(SATISFACTION_MAX, a.satisfaction + n));
};
/** The anchor's players, up for good (its cap rises with the answer too, in anchorCap). */
const growAnchor = (w: World, k: number) => {
  const a = anchorOf(w);
  if (a) a.compute *= k;
};
/** Your friend's MMO leaves: it stops being your client. */
const dropAnchor = (w: World) => (w.contracts.active = w.contracts.active.filter((c) => !c.anchor));

/** What the poacher's goodbye cheque is worth: some days of what the MMO pays you now. */
export function goodbyeCheque(w: World): number {
  return Math.round((anchorOf(w)?.payPerTick ?? 0) * C.poacher.goodbyeHours);
}

export interface CallRule {
  id: string;
  era: EraId;
  when: (g: Game) => boolean;
  /** What each answer does. Index 0 and 1 are the two buttons. */
  options: readonly [(g: Game) => void, (g: Game) => void];
  /** The answer taken if the player doesn't choose in time. */
  fallback: 0 | 1;
}

const nothing = (): void => undefined;

/** In the order they are offered from. */
export const CALLS: readonly CallRule[] = [
  {
    id: 'guild', era: 2, when: anchorHere, fallback: 1,
    options: [
      ({ world: w }) => { w.cash -= C.guild.hostCost; growAnchor(w, C.guild.hostGrowth); },
      ({ world: w }) => { w.cash += C.guild.chargeCash; pleaseAnchor(w, C.guild.chargeSatisfaction); },
    ],
  },
  {
    id: 'streamer', era: 2, when: anchorHere, fallback: 1,
    options: [
      ({ world: w }) => { w.cash -= C.streamer.cost; growAnchor(w, C.streamer.growth); addRep(w, C.streamer.rep); },
      nothing,
    ],
  },
  {
    id: 'cryptoMiner', era: 3, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => { w.cash += C.cryptoMiner.cash; addRep(w, C.cryptoMiner.rep); },
      ({ world: w }) => addRep(w, C.cryptoMiner.refuseRep),
    ],
  },
  {
    id: 'poacher', era: 3, when: anchorHere, fallback: 0,
    options: [
      // Matching their price: the anchor pays less for good (anchorPayPerTick reads the answer).
      ({ world: w }) => addRep(w, C.poacher.rep),
      ({ world: w }) => { w.cash += goodbyeCheque(w); dropAnchor(w); },
    ],
  },
  {
    id: 'oldTower', era: 4, when: () => true, fallback: 0,
    options: [
      ({ world: w }) => addRep(w, C.oldTower.keepRep),
      ({ world: w }) => { w.cash += C.oldTower.recycleCash; },
    ],
  },
  {
    id: 'pledge', era: 4, when: (g) => g.world.sites.length > 0, fallback: 1,
    options: [
      ({ world: w }) => { w.cash -= S.pledgeCost; addRep(w, C.pledge.rep); },
      ({ world: w }) => addRep(w, C.pledge.declineRep),
    ],
  },
  {
    id: 'nightShift', era: 4, when: () => true, fallback: 0,
    options: [
      ({ world: w }) => { w.cash -= C.nightShift.retrainCost; addRep(w, C.nightShift.retrainRep); },
      ({ world: w }) => { w.cash += C.nightShift.letGoCash; addRep(w, C.nightShift.letGoRep); },
    ],
  },
  {
    // Fintech clients pay more for good once answered yes (effectivePay reads the answer).
    id: 'audit', era: 5, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => { w.cash -= C.audit.cost; },
      nothing,
    ],
  },
  {
    id: 'merger', era: 5, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => { w.cash += S.mergerCash; addRep(w, C.merger.rep); },
      ({ world: w }) => addRep(w, C.merger.refuseRep),
    ],
  },
  {
    // Script levels cost less for good once answered yes (the mods read the answer).
    id: 'openSource', era: 5, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => { w.cash -= C.openSource.cost; addRep(w, C.openSource.rep); },
      nothing,
    ],
  },
  {
    id: 'sunset', era: 6, when: anchorHere, fallback: 0,
    options: [
      ({ world: w }) => { w.cash -= S.sunsetCost; addRep(w, C.sunset.keepRep); },
      ({ world: w }) => { dropAnchor(w); w.cash += S.sunsetCost; },
    ],
  },
  {
    id: 'ipo', era: 6, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => {
        w.cash += S.ipoCash;
        w.company.course = 'growth';
        w.company.courseSetAt = w.tick;
      },
      ({ world: w }) => addRep(w, C.ipo.refuseRep),
    ],
  },
  {
    id: 'museum', era: 6, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => addRep(w, C.museum.rep),
      nothing,
    ],
  },
];

export function callRule(id: string): CallRule | undefined {
  return CALLS.find((c) => c.id === id);
}

/** Applies an answer to the pending call and schedules the next one. Shared with the answer command. */
export function resolveCall(g: Game, choice: 0 | 1, elapsed: number): CallRule | undefined {
  const w = g.world;
  const pending = w.story.call;
  const rule = pending ? callRule(pending.id) : undefined;
  if (!pending || !rule) return undefined;
  rule.options[choice](g);
  w.story.answers[rule.id] = String(choice);
  touchMods(w); // an answer can steer the modifiers for good (the Course, open-sourced scripts)
  w.story.call = null;
  w.story.nextCallAt = elapsed + rngInt(w.rng.story, S.callGapMin, S.callGapMax) * DAY;
  return rule;
}

function stepCalls(g: Game, events: GameEvent[]): void {
  const w = g.world;
  const era = effectiveEra(w);
  if (era < S.callFromEra) return;
  const elapsed = w.tick + 1;
  const pending = w.story.call;
  if (pending) {
    if (elapsed < pending.until) return;
    // Nobody answered: the default stands.
    const rule = resolveCall(g, callRule(pending.id)?.fallback ?? 1, elapsed);
    if (rule) events.push({ t: 'call.defaulted', id: rule.id, choice: rule.fallback, era });
    return;
  }
  if (w.story.nextCallAt === 0) {
    w.story.nextCallAt = elapsed + S.callFirstDays * DAY;
    return;
  }
  if (elapsed < w.story.nextCallAt) return;
  const open = CALLS.filter((c) => c.era <= era && callAnswered(w, c.id) === null && c.when(g));
  if (!open.length) {
    w.story.nextCallAt = elapsed + DAY;
    return;
  }
  const rule = rngPick(w.rng.story, open);
  w.story.call = { id: rule.id, until: elapsed + S.callDays * DAY };
  events.push({ t: 'call.opened', id: rule.id });
}

/** Events step: at most one new moment a tick, then the Founder's Calls. */
export function stepStory(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const era = effectiveEra(w);
  for (const m of MOMENTS) {
    if (m.era !== era || w.story.moments.includes(m.id) || !m.when(g)) continue;
    w.story.moments.push(m.id);
    // What the moment's words need, as it was when it happened.
    ctx.events.push({ t: 'moment', id: m.id, firstPlayer: w.company.firstPlayer, mmo: anchorOf(w)?.client ?? null, site: w.sites[0]?.location ?? null, course: w.company.course });
    break;
  }
  stepCalls(g, ctx.events);
}
