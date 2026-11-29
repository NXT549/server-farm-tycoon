// The bridge between a v12 legacy state and the rebuilt Game (rebuild step 2.2). Save import rests on
// fromLegacy; the parity tests rest on both directions. Neither aliases its input.
//
// Field map: tier → era · meta → profile · flags.gameOver / betweenRuns → world.status ·
// flags.won / keepPlaying → world.win · flags.tutorialStep (index) → onboarding.tutorialStep (id) ·
// flags.guidesSeen 'eraN' → onboarding.briefingsSeen · flags.unlockAll → debug.unlockAll ·
// entity and cable arrays → records by id · the five rng fields → world.rng ·
// lastOverloadToastTick / lastHeatToastTick / wear.lastToastTick → world.throttle ·
// story.calls 'id:choice' → story.answers · company.patents, tech, exp, upgrades → world.progress.
//
// Dropped by the rebuild (toLegacy writes their defaults): events.log, flags.hints, hintsDismissed,
// tipsDismissed, guidesOff, and every flags.guidesSeen entry that is not an era briefing.
import { ERA_IDS, TUTORIAL_STEPS, type EraId } from '../../../content/index';
import { freshResearch, staffStream } from '../../../core/index';
import type { Game, Profile, World } from '../../../core/types/index';
import type { LegacyV12State } from './v12';

const BRIEFING = /^era(\d+)$/;

function byId<T extends { id: number }>(items: readonly T[]): Record<number, T> {
  const out: Record<number, T> = {};
  for (const item of items) out[item.id] = item;
  return out;
}

const isEra = (n: number): n is EraId => (ERA_IDS as readonly number[]).includes(n);

export function fromLegacy(legacy: LegacyV12State): Game {
  const s = structuredClone(legacy);
  const briefingsSeen: EraId[] = [];
  for (const id of s.flags.guidesSeen) {
    const era = Number(BRIEFING.exec(id)?.[1]);
    if (isEra(era) && !briefingsSeen.includes(era)) briefingsSeen.push(era);
  }
  const answers: Record<string, string> = {};
  for (const entry of s.story.calls) {
    const cut = entry.indexOf(':');
    const id = cut < 0 ? entry : entry.slice(0, cut);
    // A call is only offered while unanswered, so ids are unique; if a hand-edited save repeats one,
    // the first answer stands, as the legacy lookup (Array.find) read it.
    if (!(id in answers)) answers[id] = cut < 0 ? '' : entry.slice(cut + 1);
  }
  const { rng: studioRng, ...studio } = s.studio;
  const { patents, ...company } = s.company;

  const profile: Profile = {
    ...s.meta,
    onboarding: { tutorialStep: s.flags.tutorialStep === null ? null : (TUTORIAL_STEPS[s.flags.tutorialStep] ?? null), briefingsSeen },
  };
  const world: World = {
    seed: s.seed,
    tick: s.tick,
    speed: s.speed,
    status: s.flags.gameOver ? 'bankrupt' : s.flags.betweenRuns ? 'sold' : 'running',
    // The legacy game had no Research (M94): a v1.0 save starts it fresh, on its own stream from its seed.
    rng: { main: s.rng, ddos: s.ddos.rng, wear: s.wear.rng, studio: studioRng, story: s.story.rng, staff: staffStream(s.seed) },
    location: s.location,
    era: s.tier,
    cash: s.cash,
    lifetimeEarnings: s.lifetimeEarnings,
    reputation: s.reputation,
    negativeCashTicks: s.negativeCashTicks,
    room: { cols: s.roomCols, rows: s.roomRows, expansions: s.expansions, temps: s.temps },
    entities: byId(s.entities),
    cables: byId(s.cables),
    nextId: s.nextId,
    power: { draw: s.power.draw, capacity: s.power.capacity, overloaded: s.power.overloaded, fuseTicks: s.power.fuseTicks },
    contracts: { offers: s.offers, refreshAt: s.offersRefreshAt, active: s.contracts, completed: s.contractsCompleted, day: s.day },
    studio,
    ddos: { nextAt: s.ddos.nextAt, incoming: s.ddos.incoming, active: s.ddos.active, attacks: s.ddos.attacks, repelled: s.ddos.repelled },
    energy: { stored: s.energy.stored, last: { gridW: s.energy.gridW, solarW: s.energy.solarW, batteryW: s.energy.batteryW, priceMult: s.energy.priceMult, bill: s.energy.lastBill }, saved: s.energy.saved },
    wear: { failures: s.wear.failures },
    bank: s.bank,
    progress: { tech: s.tech, patents, exp: s.exp, upgrades: s.upgrades },
    company,
    sites: s.sites,
    research: freshResearch(),
    infra: { built: [], building: null },
    story: { moments: s.story.moments, call: s.story.call, answers, nextCallAt: s.story.nextCallAt },
    events: { nextAt: s.events.nextAt, active: s.events.active },
    stats: { incomeHistory: s.incomeHistory, uptimeHistory: s.uptimeHistory, income: s.income },
    win: { reached: s.flags.won, keepPlaying: s.flags.keepPlaying },
    throttle: { overload: s.power.lastOverloadToastTick, heat: s.lastHeatToastTick, wear: s.wear.lastToastTick },
    debug: { unlockAll: s.flags.unlockAll },
    rev: { topology: 0, layout: 0, mods: 0 },
  };
  return { world, profile };
}

export function toLegacy(game: Game): LegacyV12State {
  const { world: w, profile: p } = structuredClone(game);
  const { onboarding, ...meta } = p;
  const step = onboarding.tutorialStep;
  return {
    saveVersion: 12,
    tick: w.tick,
    speed: w.speed,
    rng: w.rng.main,
    seed: w.seed,
    location: w.location,
    cash: w.cash,
    lifetimeEarnings: w.lifetimeEarnings,
    reputation: w.reputation,
    roomCols: w.room.cols,
    roomRows: w.room.rows,
    expansions: w.room.expansions,
    entities: Object.values(w.entities),
    cables: Object.values(w.cables),
    temps: w.room.temps,
    offers: w.contracts.offers,
    offersRefreshAt: w.contracts.refreshAt,
    contracts: w.contracts.active,
    contractsCompleted: w.contracts.completed,
    power: { draw: w.power.draw, capacity: w.power.capacity, overloaded: w.power.overloaded, lastOverloadToastTick: w.throttle.overload, fuseTicks: w.power.fuseTicks },
    uptimeHistory: w.stats.uptimeHistory,
    day: w.contracts.day,
    incomeHistory: w.stats.incomeHistory,
    events: { nextAt: w.events.nextAt, active: w.events.active, log: [] },
    negativeCashTicks: w.negativeCashTicks,
    lastHeatToastTick: w.throttle.heat,
    tier: w.era,
    tech: w.progress.tech,
    exp: w.progress.exp,
    upgrades: w.progress.upgrades,
    meta,
    ddos: { ...w.ddos, rng: w.rng.ddos },
    bank: w.bank,
    energy: { stored: w.energy.stored, gridW: w.energy.last.gridW, solarW: w.energy.last.solarW, batteryW: w.energy.last.batteryW, priceMult: w.energy.last.priceMult, lastBill: w.energy.last.bill, saved: w.energy.saved },
    studio: { ...w.studio, rng: w.rng.studio },
    wear: { rng: w.rng.wear, failures: w.wear.failures, lastToastTick: w.throttle.wear },
    company: { ...w.company, patents: w.progress.patents },
    sites: w.sites,
    story: { moments: w.story.moments, call: w.story.call, calls: Object.entries(w.story.answers).map(([id, choice]) => `${id}:${choice}`), nextCallAt: w.story.nextCallAt, rng: w.rng.story },
    income: w.stats.income,
    flags: {
      gameOver: w.status === 'bankrupt',
      won: w.win.reached,
      keepPlaying: w.win.keepPlaying,
      hintsDismissed: false,
      tipsDismissed: [],
      hints: { accepted: false, placedServer: false, unpaused: false },
      unlockAll: w.debug.unlockAll,
      betweenRuns: w.status === 'sold',
      tutorialStep: step === null ? null : TUTORIAL_STEPS.indexOf(step),
      guidesSeen: onboarding.briefingsSeen.map((era) => `era${era}`),
      guidesOff: false,
    },
    nextId: w.nextId,
  };
}
