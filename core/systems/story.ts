// Moments and Founder's Calls (decisions ST1, FC1, AU2): story beats and decisions, each once per
// company. A moment fires only in its own era, the first in list order whose trigger holds, at most
// one a tick. Calls are scheduled and picked on the story stream; an unanswered call takes its
// default when its time runs out. The rules live here; titles, text and button labels are app text.
// Ported from src/sim/story.ts (stepStory, stepCalls, resolveCall, the call effects).
import { BALANCE, type EraId } from '../../content/index';
import { effectiveEra } from '../derived/mods';
import { touchMods } from '../ops/_rev';
import { retireGame } from '../ops/studio';
import type { TickCtx } from '../pipeline';
import { clampRep } from '../queries/contracts';
import { goalsMet, nextEra } from '../queries/goals';
import { callAnswered } from '../queries/story';
import { flagshipTitle } from '../queries/studio';
import { rngInt, rngPick } from '../rng';
import type { Game, GameEvent, LiveGame, World } from '../types/index';
import { derive } from '../derived/index';

const S = BALANCE.story;
const M = S.moments;
const C = S.calls;
const DAY = BALANCE.time.ticksPerDay;
const RATING_MAX = 100;

const flagship = (w: World): LiveGame | undefined => w.studio.games.find((x) => x.id === w.company.flagship);
const flagshipLive = (g: Game): boolean => flagship(g.world) !== undefined;
const players = (w: World): number => w.studio.games.reduce((a, x) => a + x.players, 0);
const readyToMove = (g: Game): boolean => {
  const next = nextEra(g.world);
  return next !== null && goalsMet(g, next);
};

export interface MomentRule {
  id: string;
  era: EraId;
  when: (g: Game) => boolean;
}

/** In announcement order within each era. */
export const MOMENTS: readonly MomentRule[] = [
  { id: 'firstLogin', era: 1, when: flagshipLive },
  { id: 'fuse', era: 1, when: (g) => g.world.power.fuseTicks > 0 },
  { id: 'hot', era: 1, when: (g) => g.world.progress.exp.hotHours > 0 },
  { id: 'rent', era: 1, when: (g) => g.world.contracts.completed >= 1 || (g.world.contracts.active.length >= derive(g).mods.slots && g.world.contracts.active.length > 0) },
  { id: 'hundred', era: 1, when: (g) => players(g.world) >= M.hundred },
  { id: 'outgrown', era: 1, when: readyToMove },
  { id: 'firstAttack', era: 2, when: (g) => g.world.ddos.active !== null },
  { id: 'twoRacks', era: 2, when: (g) => Object.keys(g.world.cables).length > 0 },
  { id: 'firstExpansion', era: 2, when: (g) => g.world.studio.games.some((x) => x.dlcs > 0) },
  { id: 'thousand', era: 2, when: (g) => players(g.world) >= M.thousand },
  { id: 'lease', era: 2, when: readyToMove },
  { id: 'secondWorld', era: 3, when: (g) => g.world.studio.games.length >= M.twoWorlds },
  { id: 'theSea', era: 3, when: (g) => players(g.world) >= M.theSea },
  { id: 'awardNight', era: 3, when: (g) => g.world.studio.awards.length > 0 },
  { id: 'listing', era: 3, when: readyToMove },
  { id: 'farAway', era: 4, when: (g) => g.world.sites.length > 0 },
  { id: 'goodPing', era: 4, when: (g) => players(g.world) >= M.goodPing },
  { id: 'twoLights', era: 4, when: (g) => g.world.sites.length >= M.twoLights },
  { id: 'goGlobal', era: 4, when: readyToMove },
  { id: 'fourAM', era: 5, when: (g) => g.world.sites.length >= M.twoLights && g.world.progress.exp.fixes > 0 },
  { id: 'byHand', era: 5, when: readyToMove },
  { id: 'threeAM', era: 6, when: (g) => g.world.tick % DAY === M.threeAmHour },
  { id: 'theCourse', era: 6, when: (g) => g.world.company.course !== null },
  { id: 'stillThere', era: 6, when: flagshipLive },
  { id: 'quietRoom', era: 6, when: (g) => g.world.story.moments.includes('theCourse') && g.world.story.moments.includes('threeAM') },
];

// ---- Founder's Calls ----

const addFans = (w: World, n: number) => (w.studio.fans = Math.max(0, w.studio.fans + n));
const scaleFans = (w: World, k: number) => (w.studio.fans = Math.max(0, w.studio.fans * k));
const addRep = (w: World, n: number) => (w.reputation = clampRep(w.reputation + n));
const rateFlagship = (w: World, n: number) => {
  const game = flagship(w);
  if (game) game.sentiment = Math.max(0, Math.min(RATING_MAX, game.sentiment + n));
};
/** The first project still being built, for the crunch call. */
const building = (w: World) => w.studio.projects.find((p) => p.work < p.need);

/** What a publisher would pay for your MMO: a few weeks of what it earns, never less than the floor. */
export function publisherOffer(w: World): number {
  return Math.round(Math.max(S.offerMin, (flagship(w)?.lastRevenue ?? 0) * DAY * S.offerDays));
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
    id: 'guild', era: 2, when: flagshipLive, fallback: 1,
    options: [
      ({ world: w }) => { w.cash -= C.guild.hostCost; addFans(w, C.guild.hostFans); rateFlagship(w, C.guild.hostRating); },
      ({ world: w }) => { w.cash += C.guild.chargeCash; rateFlagship(w, C.guild.chargeRating); },
    ],
  },
  {
    id: 'streamer', era: 2, when: flagshipLive, fallback: 1,
    options: [
      ({ world: w }) => {
        const game = flagship(w);
        if (game) game.viralTicks = Math.max(game.viralTicks, S.streamTicks);
        addFans(w, C.streamer.fans);
        addRep(w, C.streamer.rep);
      },
      nothing,
    ],
  },
  {
    id: 'publisher', era: 3, when: flagshipLive, fallback: 1,
    options: [
      (g) => {
        const game = flagship(g.world);
        if (!game) return;
        g.world.cash += publisherOffer(g.world);
        retireGame(g, game.id); // its DLCs in progress go with it; its servers go back to contracts
        scaleFans(g.world, C.publisher.sellFans);
      },
      ({ world: w }) => { scaleFans(w, C.publisher.keepFans); addRep(w, C.publisher.keepRep); },
    ],
  },
  {
    id: 'crunch', era: 3, when: (g) => building(g.world) !== undefined, fallback: 1,
    options: [
      ({ world: w }) => {
        const p = building(w);
        if (p) p.work = Math.min(p.need, p.work + p.need * S.crunchShare);
        addRep(w, C.crunch.rep);
      },
      nothing,
    ],
  },
  {
    id: 'oldTower', era: 4, when: () => true, fallback: 0,
    options: [
      ({ world: w }) => { scaleFans(w, C.oldTower.keepFans); addRep(w, C.oldTower.keepRep); },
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
    id: 'tour', era: 5, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => { w.cash -= C.tour.cost; addFans(w, C.tour.fans); addRep(w, C.tour.rep); },
      nothing,
    ],
  },
  {
    id: 'merger', era: 5, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => { w.cash += S.mergerCash; scaleFans(w, C.merger.fans); addRep(w, C.merger.rep); },
      ({ world: w }) => addRep(w, C.merger.refuseRep),
    ],
  },
  {
    // Only while you still run it: a sold or switched-off MMO keeps its id in company.flagship (legacy fix, M55 follow-up 2).
    id: 'openSource', era: 5, when: flagshipLive, fallback: 1,
    options: [
      ({ world: w }) => { w.cash -= C.openSource.cost; scaleFans(w, C.openSource.fans); addRep(w, C.openSource.rep); },
      nothing,
    ],
  },
  {
    id: 'sunset', era: 6, when: flagshipLive, fallback: 0,
    options: [
      ({ world: w }) => { w.cash -= S.sunsetCost; scaleFans(w, C.sunset.keepFans); addRep(w, C.sunset.keepRep); },
      (g) => {
        const game = flagship(g.world);
        if (game) retireGame(g, game.id); // switched off: its players leave and its servers go back to contracts
        g.world.cash += S.sunsetCost;
        scaleFans(g.world, C.sunset.dropFans);
      },
    ],
  },
  {
    id: 'ipo', era: 6, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => {
        w.cash += S.ipoCash;
        w.company.course = 'grow';
        w.company.courseSetAt = w.tick;
        touchMods(w); // the Course steers the modifiers
      },
      ({ world: w }) => addRep(w, C.ipo.refuseRep),
    ],
  },
  {
    id: 'museum', era: 6, when: () => true, fallback: 1,
    options: [
      ({ world: w }) => { scaleFans(w, C.museum.fans); addRep(w, C.museum.rep); },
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
    const last = w.studio.awards[w.studio.awards.length - 1];
    ctx.events.push({ t: 'moment', id: m.id, firstPlayer: w.company.firstPlayer, mmo: flagshipTitle(w), site: w.sites[0]?.location ?? null, awardWon: last?.result === 'won', course: w.company.course });
    break;
  }
  stepCalls(g, ctx.events);
}
