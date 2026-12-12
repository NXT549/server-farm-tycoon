// The bridge from a v12 legacy state to the rebuilt game (rebuild step 2.2): fromLegacy gives the schema-16 payload
// the M96 build would have saved, and app/persist/migrate.ts brings that to today's schema like any other save (V22
// moved the studio's retirement there, so it is written once). It does not alias its input. (toLegacy, the other
// direction, served the parity tests and went with the studio at V22.)
//
// Field map: tier → era · meta → profile · flags.gameOver / betweenRuns → world.status ·
// flags.won / keepPlaying → world.win · flags.tutorialStep (index) → onboarding.tutorialStep (id) ·
// flags.guidesSeen 'eraN' → onboarding.briefingsSeen · flags.unlockAll → debug.unlockAll ·
// entity and cable arrays → records by id · the five rng fields → world.rng ·
// lastOverloadToastTick / lastHeatToastTick / wear.lastToastTick → world.throttle ·
// story.calls 'id:choice' → story.answers · company.patents, tech, exp, upgrades → world.progress.
//
// Dropped by the rebuild: events.log, flags.hints, hintsDismissed, tipsDismissed, guidesOff, and every
// flags.guidesSeen entry that is not an era briefing.
import { ERA_IDS, type EraId } from '../../../content/index';
import { freshResearch, staffStream } from '../../../core/index';
import { TUTORIAL_STEPS_16 } from './frozen';
import type { LegacyV12State } from './v12';

/** A save's payload as the schema-16 build wrote it: plain JSON, read by the 16 → 17 migration. */
export interface Schema16Payload {
  profile: Record<string, unknown>;
  world: Record<string, unknown>;
}

const BRIEFING = /^era(\d+)$/;

function byId<T extends { id: number }>(items: readonly T[]): Record<number, T> {
  const out: Record<number, T> = {};
  for (const item of items) out[item.id] = item;
  return out;
}

const isEra = (n: number): n is EraId => (ERA_IDS as readonly number[]).includes(n);

export function fromLegacy(legacy: LegacyV12State): Schema16Payload {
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

  const profile = {
    ...s.meta,
    onboarding: { tutorialStep: s.flags.tutorialStep === null ? null : (TUTORIAL_STEPS_16[s.flags.tutorialStep] ?? null), briefingsSeen },
  };
  const world = {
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
