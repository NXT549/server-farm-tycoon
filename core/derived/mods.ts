// Every number that eras, upgrades, perks, the location and the Course change is computed here, so
// systems never read those tables themselves. Identity rule: a fresh game (Basement, no upgrades, no
// perks, Hometown) gives exactly the base numbers. Ported from src/sim/modifiers.ts (modsWith); the
// Derived cache (rebuild step 2.3) memoises it on world.rev.mods.
import { BALANCE, ERA_IDS, SERVER_KINDS, type EraId, type ServerKind, type UpgradeId } from '../../content/index';
import type { Game, World } from '../types/index';

export type EraDef = (typeof BALANCE.progression.eras)[number];

export const MAX_ERA: EraId = ERA_IDS[ERA_IDS.length - 1] ?? 1;

export function eraDef(era: EraId): EraDef {
  const def = BALANCE.progression.eras[era - 1];
  if (!def) throw new Error(`No era ${era}`);
  return def;
}

/** The era whose rewards apply: debug "Unlock all" grants the last era's. */
export function effectiveEra(w: Pick<World, 'era' | 'debug'>): EraId {
  return w.debug.unlockAll ? MAX_ERA : w.era;
}

/** The room's outside temperature: heat.ambient shifted by the location. */
export function ambientOf(w: Pick<World, 'location'>): number {
  return BALANCE.heat.ambient + BALANCE.locations[w.location].ambientDelta;
}

export interface Mods {
  computeMult: number;
  /**
   * The milestones' compute multiplier for each server kind (V24, DESIGN §31.3): ×2 for each threshold of servers
   * owned. derive() merges it in from the layout; computeMods alone gives 1 for every kind.
   */
  kindMult: Record<ServerKind, number>;
  heatMult: number;
  wattsMult: number;
  coolingMult: number;
  /** Entity and server prices (Bulk Purchasing). */
  priceMult: number;
  electricityMult: number;
  repairCostMult: number;
  repairTicks: number;
  /** Client pay, applied at payout so active contracts benefit straight away (the Course too, V22). */
  payMult: number;
  /** Satisfaction lost per unserved tick (the Course too, V22). */
  satUnserved: number;
  mainsW: number;
  /** Active-contract slots. */
  slots: number;
  /** room.expand stops here; rooms already wider are kept. */
  roomMaxCols: number;
  /** The largest generated offer before reputation, reach and offerMult (the era's, V22). */
  offerMax: number;
  /** Multiplies a generated offer's size (the Course). */
  offerMult: number;
  /** The compute your friend's MMO grows toward, before reach (the era's, V22). */
  anchorCap: number;
  upgradePriceMult: number;
  /** Era goals are ceil(base × goalMult) (Fast Track). */
  goalMult: number;
  /** DDoS attack strength (Traffic Filtering, Hardened Network, location). */
  ddosMult: number;
  /** Server part prices (Silicon Partners). */
  partPriceMult: number;
  /** Server wear (the Reliability Course). */
  wearMult: number;
  /** What automation costs an hour (Change Control, the Efficiency Course). */
  feeMult: number;
  /** Script level prices (the Automation Fund, open-sourced scripts). */
  scriptPriceMult: number;
  /** A new offer's pay (a running Sales Desk negotiates, DESIGN §28.3). */
  offerPayMult: number;
  /** A renewal's pay (a running Account Manager negotiates). */
  renewPayMult: number;
  ambient: number;
  /** Rooftop Solar output at noon, W, after the location. */
  solarPeakW: number;
  /** The Basement's house circuit: an overload blows the fuse. */
  fuse: boolean;
  /** The era moves' price (Investor Relations, a finance study). */
  moveMult: number;
  /** The bank's largest loan (Credit Rating, a finance study). */
  loanMult: number;
}

/** Every kind at ×1: the mods before derive() merges in the milestones reached. */
const NO_MILESTONES: Readonly<Record<ServerKind, number>> = Object.fromEntries(SERVER_KINDS.map((k) => [k, 1])) as Record<ServerKind, number>;

/** Mods as they'd be with these upgrade levels (the Improve panel previews the next level with it). */
export function computeMods(g: Game, upgrades: Record<UpgradeId, number> = g.world.progress.upgrades): Mods {
  const w = g.world;
  const era = effectiveEra(w);
  const t = eraDef(era);
  const U = BALANCE.upgrades;
  const lv = upgrades;
  const PK = BALANCE.perks;
  const pk = g.profile.perks;
  const loc = BALANCE.locations[w.location];
  const C = BALANCE.course;
  const S = BALANCE.story.calls;
  // The Course only steers a company that runs itself.
  const course = era >= BALANCE.tech.directives.era ? w.company.course : null;
  // Finance studies (M94, DESIGN §27.8.2): each multiplier is 1 until research has taught it.
  const F = BALANCE.research.finance;
  const fin = w.research.finance;
  const study = (id: keyof typeof F, mult: number): number => (fin.includes(id) ? mult : 1);
  // The Course (V22, DESIGN §28.5.1): each multiplier is 1 unless its Course is set.
  const steer = (on: boolean, mult: number): number => (on ? mult : 1);
  // Scripts' rules (V22, DESIGN §28.3) apply while the script runs: the level it runs at, or 0. Read from the world
  // here (core/queries/automation.ts builds on the mods).
  const SC = BALANCE.scripts;
  const running = (id: keyof typeof SC): number => {
    const s = w.automation.scripts[id];
    return s.level > 0 && (s.on || era >= BALANCE.automation.alwaysOnEra) ? s.level : 0;
  };
  const row = (xs: readonly number[], level: number): number => (level > 0 ? (xs[Math.min(xs.length, level) - 1] ?? 0) : 0);
  const repairer = running('autoRepair');
  return {
    computeMult: 1 + U.overclock.perLevel * lv.overclock,
    kindMult: NO_MILESTONES,
    heatMult: 1 + U.overclock.heatPerLevel * lv.overclock,
    wattsMult: 1 - U.psu.perLevel * lv.psu,
    coolingMult: (1 + U.aisles.perLevel * lv.aisles) * (1 + PK.coolingResearch.perLevel * pk.coolingResearch) * t.coolingMult,
    priceMult: (1 - U.bulk.perLevel * lv.bulk) * study('supplierTerms', F.supplierTerms.priceMult),
    electricityMult: (1 - U.energy.perLevel * lv.energy) * (1 - PK.greenEnergy.perLevel * pk.greenEnergy) * loc.electricityMult * steer(course === 'growth', C.growth.electricity) * steer(course === 'efficiency', C.efficiency.electricity) * study('bookkeeping', F.bookkeeping.electricityMult),
    // The Runbook's first level gives Auto-repair (decision SC1); further levels cut repair prices, and so does a
    // running Auto-repair from its cheaperFrom level, which from fasterFrom also shortens every repair.
    repairCostMult: (1 - U.oncall.perLevel * lv.oncall) * (1 - PK.autoMaint.perLevel * Math.max(0, pk.autoMaint - 1)) * steer(repairer >= SC.autoRepair.cheaperFrom, 1 - SC.autoRepair.cheaper),
    repairTicks: Math.max(1, Math.ceil((BALANCE.repair.ticks - U.oncall.ticksPerLevel * lv.oncall) * steer(repairer >= SC.autoRepair.fasterFrom, SC.autoRepair.faster))),
    payMult: (1 + U.sales.perLevel * lv.sales) * (1 + PK.investors.perLevel * pk.investors) * loc.payMult * study('negotiation', F.negotiation.payMult) * steer(course === 'reliability', C.reliability.pay) * steer(course === 'margin', C.margin.pay),
    satUnserved: Math.max(0, BALANCE.contracts.satUnserved - U.accounts.perLevel * lv.accounts) * (1 - PK.slaGrace.perLevel * pk.slaGrace) * steer(course === 'reliability', C.reliability.satLoss) * steer(course === 'margin', C.margin.satLoss),
    mainsW: t.mainsW + PK.grid.perLevel * pk.grid,
    slots: t.slots + PK.office.perLevel * pk.office,
    roomMaxCols: t.roomMaxCols,
    offerMax: t.offerMax,
    offerMult: steer(course === 'growth', C.growth.offers) * steer(course === 'efficiency', C.efficiency.offers),
    anchorCap: t.anchorCap,
    upgradePriceMult: 1 - PK.bulkDeals.perLevel * pk.bulkDeals,
    goalMult: 1 - PK.fastTrack.perLevel * pk.fastTrack,
    ddosMult: (1 - U.filtering.perLevel * lv.filtering) * (1 - PK.hardened.perLevel * pk.hardened) * loc.ddosMult,
    partPriceMult: 1 - PK.siliconPartners.perLevel * pk.siliconPartners,
    wearMult: steer(course === 'reliability', C.reliability.wear),
    feeMult: (1 - PK.insurance.perLevel * pk.insurance) * steer(course === 'efficiency', C.efficiency.fees),
    // Open-sourcing your scripts (a Founder's Call, DESIGN §28.5.2) makes every level cheaper for good.
    scriptPriceMult: (1 - PK.ventureFund.perLevel * pk.ventureFund) * steer(w.story.answers.openSource === '0', S.openSource.scriptPrices),
    // A new offer's rate: the era's market (compute gets cheaper from the Network era, decision B21) × a running Sales
    // Desk's negotiating. Renewals are capped by it too, and your friend's MMO pays the market rate (anchorPayPerTick).
    offerPayMult: t.pay * (1 + row(SC.salesDesk.negotiate, running('salesDesk'))),
    renewPayMult: 1 + row(SC.accountManager.negotiate, running('accountManager')),
    ambient: ambientOf(w),
    solarPeakW: U.solar.perLevel * lv.solar * loc.solarMult,
    fuse: era === 1,
    moveMult: study('investorRelations', F.investorRelations.moveMult),
    loanMult: study('creditRating', F.creditRating.loanMult),
  };
}
