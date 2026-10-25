// First-run tutorial (DESIGN §20, decision TU1). Pure: the step list and which step is showing,
// from the game state plus the one bit of UI state the steps care about. Action steps finish
// when the player does the thing; info steps wait for Next. The overlay is render/tutorial.ts.
import { BALANCE } from './balance';
import { holidayAt, nextHoliday } from './sim/calendar';
import { tariffOn } from './sim/energy';
import { effectiveTier, upgradePrice } from './sim/modifiers';
import type { ChapterId } from './handbook';
import { UPGRADE_IDS, type EntityKind, type GameState } from './state';

export type TutorialStepId =
  | 'welcome'
  | 'pickRack'
  | 'placeRack'
  | 'addServer'
  | 'startGame'
  | 'devCluster'
  | 'unpause'
  | 'money'
  | 'power'
  | 'heat'
  | 'progress'
  | 'done';

export const TUTORIAL_STEPS: readonly TutorialStepId[] = [
  'welcome',
  'pickRack',
  'placeRack',
  'addServer',
  'startGame',
  'devCluster',
  'unpause',
  'money',
  'power',
  'heat',
  'progress',
  'done',
];

/** The UI state some steps read (picking a rack to build is UI, not game state). */
export interface TutorialView {
  buildKind: EntityKind | null;
}

const hasRack = (s: GameState) => s.entities.some((e) => e.slots);
const hasServer = (s: GameState) => s.entities.some((e) => e.slots?.some((x) => x !== null));

/** True once an action step is done; null for info steps, which need Next. */
export function actionDone(id: TutorialStepId, s: GameState, view: TutorialView): boolean | null {
  switch (id) {
    case 'pickRack':
      return view.buildKind === 'rack' || hasRack(s);
    case 'placeRack':
      return hasRack(s);
    case 'addServer':
      return hasServer(s);
    case 'startGame':
      return s.studio.projects.length + s.studio.games.length + s.studio.past.length > 0;
    case 'devCluster':
      return s.entities.some((e) => e.task?.kind === 'dev') || s.studio.games.length + s.studio.past.length > 0;
    case 'unpause':
      return s.speed > 0;
    default:
      return null;
  }
}

export function stepId(step: number): TutorialStepId {
  return TUTORIAL_STEPS[Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, step))] ?? 'done';
}

/**
 * The step to show now: from `step`, move past action steps the player has already done (so a
 * replay mid-game, or doing things out of order, never asks for something that's finished).
 */
export function resolveStep(step: number, s: GameState, view: TutorialView): number {
  let i = Math.max(0, step);
  while (i < TUTORIAL_STEPS.length - 1 && actionDone(stepId(i), s, view) === true) i++;
  return i;
}

// ---- Feature guides (DESIGN §21.2, decision GD1) ----
// Short guides that appear the first time each feature does. Each has a trigger on the game state;
// the overlay shows the first unseen guide whose trigger holds, one at a time.

export type GuideId =
  | 'ddos'
  | 'failure'
  | 'heat'
  | 'power'
  | 'wear'
  | 'events'
  | 'tierUp'
  | 'studio'
  | 'energy'
  | 'battery'
  | 'solar'
  | 'upgrades'
  | 'bank'
  | 'clients'
  | 'release'
  | 'lag'
  | 'fading'
  | 'hype'
  | 'holiday'
  | 'liveEvent'
  | 'rival'
  | 'awards'
  | 'builds'
  | 'achievements'
  | 'stats'
  | 'sell'
  | 'skillTree';

const servers = (s: GameState) => s.entities.flatMap((e) => (e.slots ?? []).filter((x) => x !== null));
const rackTileOver = (s: GameState, t: number) => s.entities.some((e) => e.slots?.some((x) => x !== null) && (s.temps[e.y * s.roomCols + e.x] ?? 0) > t);

/** When each guide's moment has come. Order = priority: urgent problems first. */
export const GUIDE_TRIGGERS: Readonly<Record<GuideId, (s: GameState) => boolean>> = {
  ddos: (s) => s.ddos.incoming !== null || s.ddos.active !== null,
  failure: (s) => servers(s).some((x) => x?.status === 'failed'),
  heat: (s) => rackTileOver(s, BALANCE.heat.warn),
  power: (s) => servers(s).length > 0 && (s.power.overloaded || s.power.draw >= BALANCE.guides.powerShare * s.power.capacity),
  wear: (s) => servers(s).some((x) => x !== null && x.status !== 'failed' && x.wear >= BALANCE.wear.failFrom),
  events: (s) => s.events.active.length > 0,
  tierUp: (s) => s.tier >= 2,
  studio: (s) => s.entities.some((e) => e.slots?.some((x) => x !== null)) && s.studio.projects.length === 0 && s.studio.games.length === 0 && s.studio.past.length === 0, // v0.9: the studio is the point (DESIGN §23)
  energy: (s) => tariffOn(s), // v0.8 (DESIGN §22.4): prices start following the hour
  battery: (s) => s.entities.some((e) => e.kind === 'battery'),
  solar: (s) => effectiveTier(s) >= BALANCE.upgrades.solar.tier && s.upgrades.solar === 0 && s.cash >= upgradePrice(s, 'solar'),
  upgrades: (s) => UPGRADE_IDS.some((id) => effectiveTier(s) >= BALANCE.upgrades[id].tier && s.upgrades[id] < BALANCE.upgrades[id].max && s.cash >= upgradePrice(s, id)),
  bank: (s) => s.contractsCompleted >= 1,
  clients: (s) => [...s.offers, ...s.contracts].some((c) => c.type !== 'web'),
  // v0.9 studio guides (DESIGN §23.4): ready to ship, players lagging, a game fading.
  release: (s) => s.studio.projects.some((p) => p.work >= p.need),
  lag: (s) => s.studio.games.some((g) => g.served < 1 && g.launchTicks === 0),
  fading: (s) => s.studio.games.some((g) => g.freshness < BALANCE.studio.guideFadingAt),
  // v1.0 live-ops guides (DESIGN §24): market a game nearing release, a holiday coming, live events, rivals, the awards.
  hype: (s) => s.studio.projects.some((p) => p.kind === 'game' && p.campaigns.length === 0 && p.work >= BALANCE.studio.guideHypeAt * p.need),
  holiday: (s) => s.studio.games.length > 0 && (holidayAt(s.tick) !== null || nextHoliday(s.tick).startsAt - s.tick <= BALANCE.calendar.warnDays * BALANCE.time.ticksPerDay),
  liveEvent: (s) => effectiveTier(s) >= BALANCE.studio.event.tier && s.studio.games.some((g) => g.launchTicks === 0 && g.events === 0),
  rival: (s) => s.studio.rivals.games.length > 0,
  awards: (s) => s.studio.awards.length > 0,
  builds: (s) => effectiveTier(s) >= BALANCE.parts.cpu.highClock.tier && s.entities.some((e) => e.slots),
  achievements: (s) => s.meta.achievements.length > 0,
  stats: (s) => s.tier >= 3,
  sell: (s) => s.tier >= BALANCE.rebirth.minTier,
  skillTree: (s) => s.flags.betweenRuns,
};

export const GUIDE_IDS = Object.keys(GUIDE_TRIGGERS) as GuideId[];

/** The Handbook chapter each guide's "Read more" opens. */
export const GUIDE_CHAPTER: Readonly<Record<GuideId, ChapterId>> = {
  ddos: 'ddos',
  failure: 'failures',
  heat: 'heat',
  power: 'power',
  wear: 'wear',
  events: 'events',
  tierUp: 'tiers',
  studio: 'studio',
  energy: 'energy',
  battery: 'energy',
  solar: 'energy',
  upgrades: 'upgrades',
  bank: 'bank',
  clients: 'clients',
  release: 'studio',
  lag: 'liveGames',
  fading: 'liveGames',
  hype: 'studio',
  holiday: 'liveOps',
  liveEvent: 'liveOps',
  rival: 'liveOps',
  awards: 'liveOps',
  builds: 'builds',
  achievements: 'stats',
  stats: 'stats',
  sell: 'selling',
  skillTree: 'skills',
};

/**
 * The guide to show now, or null: none while the first-run tutorial runs or guides are off; the
 * skill-tree guide only between companies, every other guide only during one.
 */
export function nextGuide(s: GameState): GuideId | null {
  if (s.flags.tutorialStep !== null || s.flags.guidesOff || s.flags.gameOver) return null;
  for (const id of GUIDE_IDS) {
    if (s.flags.guidesSeen.includes(id)) continue;
    if ((id === 'skillTree') !== s.flags.betweenRuns) continue;
    if (GUIDE_TRIGGERS[id](s)) return id;
  }
  return null;
}
