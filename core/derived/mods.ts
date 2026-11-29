// Every number that eras, upgrades, perks, the location and the Course change is computed here, so
// systems never read those tables themselves. Identity rule: a fresh game (Basement, no upgrades, no
// perks, Hometown) gives exactly the base numbers. Ported from src/sim/modifiers.ts (modsWith); the
// Derived cache (rebuild step 2.3) memoises it on world.rev.mods.
import { BALANCE, ERA_IDS, type EraId, type UpgradeId } from '../../content/index';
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
  heatMult: number;
  wattsMult: number;
  coolingMult: number;
  /** Entity and server prices (Bulk Purchasing). */
  priceMult: number;
  electricityMult: number;
  repairCostMult: number;
  repairTicks: number;
  /** Contract pay, applied at payout so active contracts benefit straight away. */
  payMult: number;
  /** Satisfaction lost per unserved tick. */
  satUnserved: number;
  mainsW: number;
  /** Active-contract slots. */
  slots: number;
  /** room.expand stops here; rooms already wider are kept. */
  roomMaxCols: number;
  /** Multiplies a generated offer's max compute. */
  offerScale: number;
  upgradePriceMult: number;
  /** Era goals are ceil(base × goalMult) (Fast Track). */
  goalMult: number;
  /** DDoS attack strength (Traffic Filtering, Hardened Network, location). */
  ddosMult: number;
  /** Game revenue (Venture Fund, the Course). */
  gamePayMult: number;
  /** Server part prices (Silicon Partners). */
  partPriceMult: number;
  /** Rating lost to lag and outages (PR Team; early eras forgive lag). */
  lagHitMult: number;
  /** Failed servers repair themselves when cash allows (Maintenance Crew). */
  autoRepair: boolean;
  ambient: number;
  /** Rooftop Solar output at noon, W, after the location. */
  solarPeakW: number;
  /** The Basement's house circuit: an overload blows the fuse. */
  fuse: boolean;
  /** The Course: audiences, quality at release, development speed, fan growth and decay, rating recovery, freshness fade. */
  audienceMult: number;
  qualityBonus: number;
  devMult: number;
  fanGainMult: number;
  fanDecayMult: number;
  recoverMult: number;
  fadeMult: number;
  /** The era moves' price (Investor Relations, a finance study). */
  moveMult: number;
  /** The bank's largest loan (Credit Rating, a finance study). */
  loanMult: number;
}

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
  // The Course only steers a company that runs itself.
  const course = era >= BALANCE.tech.directives.era ? w.company.course : null;
  // Finance studies (M94, DESIGN §27.8.2): each multiplier is 1 until research has taught it.
  const F = BALANCE.research.finance;
  const fin = w.research.finance;
  const study = (id: keyof typeof F, mult: number): number => (fin.includes(id) ? mult : 1);
  return {
    computeMult: 1 + U.overclock.perLevel * lv.overclock,
    heatMult: 1 + U.overclock.heatPerLevel * lv.overclock,
    wattsMult: 1 - U.psu.perLevel * lv.psu,
    coolingMult: (1 + U.aisles.perLevel * lv.aisles) * (1 + PK.coolingResearch.perLevel * pk.coolingResearch) * t.coolingMult,
    priceMult: (1 - U.bulk.perLevel * lv.bulk) * study('supplierTerms', F.supplierTerms.priceMult),
    electricityMult: (1 - U.energy.perLevel * lv.energy) * (1 - PK.greenEnergy.perLevel * pk.greenEnergy) * loc.electricityMult * (course === 'grow' ? C.grow.electricity : 1) * study('bookkeeping', F.bookkeeping.electricityMult),
    // The Maintenance Crew's first level is the crew itself; further levels cut repair prices.
    repairCostMult: (1 - U.oncall.perLevel * lv.oncall) * (1 - PK.autoMaint.perLevel * Math.max(0, pk.autoMaint - 1)),
    repairTicks: Math.max(1, BALANCE.repair.ticks - U.oncall.ticksPerLevel * lv.oncall),
    payMult: (1 + U.sales.perLevel * lv.sales) * (1 + PK.investors.perLevel * pk.investors) * loc.payMult * study('negotiation', F.negotiation.payMult),
    satUnserved: Math.max(0, BALANCE.contracts.satUnserved - U.accounts.perLevel * lv.accounts) * (1 - PK.slaGrace.perLevel * pk.slaGrace),
    mainsW: t.mainsW + PK.grid.perLevel * pk.grid,
    slots: t.slots + PK.office.perLevel * pk.office,
    roomMaxCols: t.roomMaxCols,
    offerScale: t.offerScale,
    upgradePriceMult: 1 - PK.bulkDeals.perLevel * pk.bulkDeals,
    goalMult: 1 - PK.fastTrack.perLevel * pk.fastTrack,
    ddosMult: (1 - U.filtering.perLevel * lv.filtering) * (1 - PK.hardened.perLevel * pk.hardened) * loc.ddosMult,
    gamePayMult: (1 + PK.ventureFund.perLevel * pk.ventureFund) * (course === 'community' ? C.community.pay : course === 'harvest' ? C.harvest.pay : 1),
    partPriceMult: 1 - PK.siliconPartners.perLevel * pk.siliconPartners,
    lagHitMult: (1 - PK.insurance.perLevel * pk.insurance) * t.lagHit,
    autoRepair: pk.autoMaint > 0,
    ambient: ambientOf(w),
    solarPeakW: U.solar.perLevel * lv.solar * loc.solarMult,
    fuse: era === 1,
    audienceMult: course === 'grow' ? C.grow.audience : 1,
    qualityBonus: course === 'craft' ? C.craft.quality : 0,
    devMult: course === 'craft' ? C.craft.dev : 1,
    fanGainMult: course === 'community' ? C.community.fans : 1,
    fanDecayMult: course === 'harvest' ? C.harvest.fanDecay : 1,
    recoverMult: course === 'community' ? C.community.recover : 1,
    fadeMult: course === 'harvest' ? C.harvest.fade : 1,
    moveMult: study('investorRelations', F.investorRelations.moveMult),
    loanMult: study('creditRating', F.creditRating.loanMult),
  };
}
