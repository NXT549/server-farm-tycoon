// Every number that tiers, upgrades and perks change is computed here, so the systems never read
// the tier, upgrade or perk tables themselves (DESIGN §13.7). Perks arrive in M12.
// Identity rule: a fresh state (Tier 1, no upgrades, no perks) gives exactly the v0.1 numbers.
import { BALANCE } from '../balance';
import { PART_SLOTS, rackBuild, rackRole, type Contract, type Entity, type EntityKind, type GameState, type ItemKind, type Role, type PartSlot, type PerkId, type ServerBuild, type ServerKind, type Tier, type UpgradeId } from '../state';

type TierDef = (typeof BALANCE.progression.eras)[number];

export const MAX_TIER = BALANCE.progression.eras.length as Tier;

export function tierDef(tier: Tier): TierDef {
  const def = BALANCE.progression.eras[tier - 1];
  if (!def) throw new Error(`No era ${tier}`);
  return def;
}

/** The tier whose rewards apply: debug "Unlock all" grants the top tier's (DESIGN §13.2). */
export function effectiveTier(s: GameState): Tier {
  return s.flags.unlockAll ? MAX_TIER : s.tier;
}

export interface Mods {
  computeMult: number;
  heatMult: number;
  wattsMult: number;
  coolingMult: number;
  /** Entity and server prices (Bulk Purchasing). Licences ignore it. */
  priceMult: number;
  electricityMult: number;
  repairCostMult: number;
  repairTicks: number;
  /** Contract pay, applied at payout so active contracts benefit straight away. */
  payMult: number;
  /** Satisfaction lost per unserved tick. */
  satUnserved: number;
  mainsW: number;
  /** Active-contract slots (U2). */
  slots: number;
  /** expandRoom stops here; rooms already wider are kept. */
  roomMaxCols: number;
  /** Multiplies a generated offer's max compute. */
  offerScale: number;
  upgradePriceMult: number;
  /** Tier goals are ceil(base × goalMult) (Fast Track perk, M12). */
  goalMult: number;
  /** DDoS attack strength (Traffic Filtering, DESIGN §15.2; Hardened Network, §17.2). */
  ddosMult: number;
  /** Game revenue (Venture Fund, DESIGN §17.2; rack-job income before v0.9). */
  gamePayMult: number;
  /** Server part prices (Silicon Partners). */
  partPriceMult: number;
  /** Rating lost to lag and outages (PR Team, the `insurance` skill; police-raid fines before v0.9). */
  lagHitMult: number;
  /** Failed servers repair themselves when cash allows (Maintenance Crew, decision ST2). */
  autoRepair: boolean;
  /** v0.7: the room's outside temperature at this location (DESIGN §19.1). */
  ambient: number;
  /** v0.8 Rooftop Solar output at noon, W, after the location (DESIGN §22.4). */
  solarPeakW: number;
  /** v2.0 the Basement's house circuit: an overload blows the fuse (DESIGN §25.4). */
  fuse: boolean;
  /** v2.0 the Course (DESIGN §25.6): audiences, quality at release, development speed, fan growth and decay, rating recovery, freshness fade. */
  audienceMult: number;
  qualityBonus: number;
  devMult: number;
  fanGainMult: number;
  fanDecayMult: number;
  recoverMult: number;
  fadeMult: number;
}

/** The room's ambient °C: heat.ambient shifted by the location. */
export function ambientOf(s: Pick<GameState, 'location'>): number {
  return BALANCE.heat.ambient + BALANCE.locations[s.location].ambientDelta;
}

/** Mods as they'd be with these upgrade levels (the Upgrades tab previews the next level with it). */
export function modsWith(s: GameState, upgrades: Record<UpgradeId, number>): Mods {
  const t = tierDef(effectiveTier(s));
  const U = BALANCE.upgrades;
  const lv = upgrades;
  const PK = BALANCE.perks;
  const pk = s.meta.perks;
  const loc = BALANCE.locations[s.location];
  const C = BALANCE.course;
  // The Course only steers a company that runs itself (DESIGN §25.6).
  const course = effectiveTier(s) >= BALANCE.tech.directives.era ? s.company.course : null;
  return {
    computeMult: 1 + U.overclock.perLevel * lv.overclock,
    heatMult: 1 + U.overclock.heatPerLevel * lv.overclock,
    wattsMult: 1 - U.psu.perLevel * lv.psu,
    coolingMult: (1 + U.aisles.perLevel * lv.aisles) * (1 + PK.coolingResearch.perLevel * pk.coolingResearch) * t.coolingMult, // v2.0: the Data Hall's raised floor
    priceMult: 1 - U.bulk.perLevel * lv.bulk,
    electricityMult: (1 - U.energy.perLevel * lv.energy) * (1 - PK.greenEnergy.perLevel * pk.greenEnergy) * loc.electricityMult * (course === 'grow' ? C.grow.electricity : 1),
    repairCostMult: (1 - U.oncall.perLevel * lv.oncall) * (1 - PK.autoMaint.perLevel * Math.max(0, pk.autoMaint - 1)),
    repairTicks: Math.max(1, BALANCE.repair.ticks - U.oncall.ticksPerLevel * lv.oncall),
    payMult: (1 + U.sales.perLevel * lv.sales) * (1 + PK.investors.perLevel * pk.investors) * loc.payMult,
    satUnserved: Math.max(0, BALANCE.contracts.satUnserved - U.accounts.perLevel * lv.accounts) * (1 - PK.slaGrace.perLevel * pk.slaGrace),
    mainsW: t.mainsW + PK.grid.perLevel * pk.grid, // v2.0: each era's building has its own feed (DESIGN §25.1)
    slots: t.slots + PK.office.perLevel * pk.office,
    roomMaxCols: t.roomMaxCols,
    offerScale: t.offerScale,
    upgradePriceMult: 1 - PK.bulkDeals.perLevel * pk.bulkDeals,
    goalMult: 1 - PK.fastTrack.perLevel * pk.fastTrack,
    ddosMult: (1 - U.filtering.perLevel * lv.filtering) * (1 - PK.hardened.perLevel * pk.hardened) * loc.ddosMult,
    gamePayMult: (1 + PK.ventureFund.perLevel * pk.ventureFund) * (course === 'community' ? C.community.pay : course === 'harvest' ? C.harvest.pay : 1),
    partPriceMult: 1 - PK.siliconPartners.perLevel * pk.siliconPartners,
    lagHitMult: (1 - PK.insurance.perLevel * pk.insurance) * t.lagHit, // v2.0: early players forgive lag (DESIGN §25.4)
    autoRepair: pk.autoMaint > 0,
    ambient: ambientOf(s),
    solarPeakW: U.solar.perLevel * lv.solar * loc.solarMult,
    fuse: effectiveTier(s) === 1,
    audienceMult: course === 'grow' ? C.grow.audience : 1,
    qualityBonus: course === 'craft' ? C.craft.quality : 0,
    devMult: course === 'craft' ? C.craft.dev : 1,
    fanGainMult: course === 'community' ? C.community.fans : 1,
    fanDecayMult: course === 'harvest' ? C.harvest.fanDecay : 1,
    recoverMult: course === 'community' ? C.community.recover : 1,
    fadeMult: course === 'harvest' ? C.harvest.fade : 1,
  };
}

export function mods(s: GameState): Mods {
  return modsWith(s, s.upgrades);
}

// ---- Effective stats. Each takes an optional precomputed Mods so hot loops build it once. ----

export interface ServerStats {
  /** Whole watts (DESIGN §13.4). */
  watts: number;
  /** Fractional; displays round it. */
  compute: number;
  heat: number;
}

export function serverStats(s: GameState, kind: ServerKind, m: Mods = mods(s)): ServerStats {
  const def = BALANCE.servers[kind];
  return { watts: Math.round(def.watts * m.wattsMult), compute: def.compute * m.computeMult, heat: def.heat * m.heatMult };
}

// ---- Server builds (DESIGN §17.1, decision SB1) ----

export interface PartDef {
  tier: number;
  costFrac: number;
  watts: number;
  heat: number;
  /** Compute multiplier by rack role; a missing role means ×1. */
  compute: Partial<Record<Role, number>>;
}

export function partDef(slot: PartSlot, id: string): PartDef {
  const def = (BALANCE.parts[slot] as Record<string, PartDef>)[id];
  if (!def) throw new Error(`No part ${slot}/${id}`);
  return def;
}

/** The part ids a slot offers, cheapest first (the order in balance.ts). */
export function partIds<S extends PartSlot>(slot: S): ServerBuild[S][] {
  return Object.keys(BALANCE.parts[slot]) as ServerBuild[S][];
}

/** One part's price for a server of `kind`: a share of the chassis price (Bulk Purchasing applies). */
export function partPrice(s: GameState, kind: ServerKind, slot: PartSlot, id: string, m: Mods = mods(s)): number {
  return Math.round(BALANCE.servers[kind].cost * partDef(slot, id).costFrac * m.priceMult * m.partPriceMult);
}

/** All of a build's parts for one server of `kind`. */
export function buildPrice(s: GameState, kind: ServerKind, build: ServerBuild, m: Mods = mods(s)): number {
  let total = 0;
  for (const slot of PART_SLOTS) total += partPrice(s, kind, slot, build[slot], m);
  return total;
}

/** What a new `kind` server costs in this rack: chassis plus the rack's parts. */
export function serverPriceIn(s: GameState, kind: ServerKind, rack: Pick<Entity, 'build'>, m: Mods = mods(s)): number {
  return priceOf(s, kind, m) + buildPrice(s, kind, rackBuild(rack), m);
}

/**
 * A server's stats where it sits: chassis × upgrades × the rack's parts, with compute for the rack's
 * role. The default build gives exactly serverStats (identity rule).
 */
export function placedStats(s: GameState, kind: ServerKind, rack: Pick<Entity, 'task' | 'build'>, m: Mods = mods(s)): ServerStats {
  const base = serverStats(s, kind, m);
  const build = rackBuild(rack);
  const role = rackRole(rack);
  let watts = 1;
  let heat = 1;
  let compute = 1;
  for (const slot of PART_SLOTS) {
    const def = partDef(slot, build[slot]);
    watts *= def.watts;
    heat *= def.heat;
    compute *= def.compute[role] ?? 1;
  }
  return { watts: watts === 1 ? base.watts : Math.round(base.watts * watts), compute: base.compute * compute, heat: base.heat * heat };
}

/** Watts an entity draws (cooling and UPS). Cooling isn't a server, so Efficient PSUs don't touch it. */
export function entityWatts(kind: EntityKind): number {
  return BALANCE.entities[kind].watts;
}

export function coolingOf(s: GameState, kind: EntityKind, m: Mods = mods(s)): number {
  return BALANCE.entities[kind].cooling * m.coolingMult;
}

function baseCost(item: ItemKind): number {
  return item in BALANCE.servers ? BALANCE.servers[item as ServerKind].cost : BALANCE.entities[item as EntityKind].cost;
}

/** Current price of an entity or server (Bulk Purchasing). */
export function priceOf(s: GameState, item: ItemKind, m: Mods = mods(s)): number {
  return Math.round(baseCost(item) * m.priceMult);
}

/** §6.3 repair: 25% of the server's base price (On-call Techs lower it). */
export function repairCostOf(s: GameState, kind: ServerKind, m: Mods = mods(s)): number {
  return Math.round(BALANCE.servers[kind].cost * BALANCE.repair.costFrac * m.repairCostMult);
}

/** Servicing one server: price × serviceFrac × wear, with the repair modifiers (DESIGN §18.2). */
export function serviceCostOf(s: GameState, kind: ServerKind, wear: number, m: Mods = mods(s)): number {
  return Math.round(BALANCE.servers[kind].cost * BALANCE.wear.serviceFrac * wear * m.repairCostMult);
}

/** Wear gained per online tick on a rack at temperature `temp` (DESIGN §18.1). */
export function wearRate(rack: Entity, temp: number): number {
  const W = BALANCE.wear;
  const heat = temp > BALANCE.heat.crit ? W.critMult : temp > BALANCE.heat.warn ? W.hotMult : 1;
  return W.perTick * heat * (W.roleMult[rackRole(rack)] ?? 1);
}

/** Chance per tick that a server with this wear fails (0 below failFrom). */
export function wearFailChance(wear: number): number {
  const W = BALANCE.wear;
  if (wear < W.failFrom) return 0;
  const t = Math.min(1, (wear - W.failFrom) / (1 - W.failFrom));
  return W.failMax * t * t;
}

export function effectivePay(s: GameState, c: Pick<Contract, 'payPerTick'>, m: Mods = mods(s)): number {
  return c.payPerTick * m.payMult;
}

/** Founder Points for the next level of a perk (DESIGN §13.5). */
export function perkPrice(s: GameState, id: PerkId): number {
  const def = BALANCE.perks[id];
  return Math.ceil(def.base * def.growth ** s.meta.perks[id]);
}

export function upgradePrice(s: GameState, id: UpgradeId, m: Mods = mods(s)): number {
  const def = BALANCE.upgrades[id];
  return Math.round(def.base * def.growth ** s.upgrades[id] * m.upgradePriceMult);
}
