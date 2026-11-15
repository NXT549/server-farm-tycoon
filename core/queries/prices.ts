// What things cost now, after Bulk Purchasing, Silicon Partners, On-call Techs, Bulk Deals and the
// Maintenance Crew's later levels, and what selling gives back (decision: 50% of the current
// effective price, so a discount can't be bought low and sold high). Ported from src/sim/modifiers.ts,
// src/sim/network.ts and src/actions.ts. Shared by every command group.
import { BALANCE, PART_SLOTS, type EntityKind, type ItemKind, type PartSlot, type PerkId, type ServerBuild, type ServerKind, type UpgradeId } from '../../content/index';
import type { Mods } from '../derived/mods';
import { cableLength } from '../derived/topology';
import type { Cable, Entity, Game, World } from '../types/index';
import { partDef, rackBuild } from './stats';

function baseCost(item: ItemKind): number {
  return item in BALANCE.servers ? BALANCE.servers[item as ServerKind].cost : BALANCE.entities[item as EntityKind].cost;
}

/** Current price of an entity or server (Bulk Purchasing). */
export function priceOf(item: ItemKind, m: Mods): number {
  return Math.round(baseCost(item) * m.priceMult);
}

/** Half of the item's current price, rounded. */
export function refundOf(item: ItemKind, m: Mods): number {
  return Math.round(priceOf(item, m) * BALANCE.sellRefund);
}

/** spec §6.3 repair: a share of the server's base price. */
export function repairCostOf(kind: ServerKind, m: Mods): number {
  return Math.round(BALANCE.servers[kind].cost * BALANCE.repair.costFrac * m.repairCostMult);
}

/** Servicing one server: price × serviceFrac × wear, with the repair modifiers (decision W1). */
export function serviceCostOf(kind: ServerKind, wear: number, m: Mods): number {
  return Math.round(BALANCE.servers[kind].cost * BALANCE.wear.serviceFrac * wear * m.repairCostMult);
}

/** One part's price for a server of `kind`: a share of the chassis price. */
export function partPrice(kind: ServerKind, slot: PartSlot, id: string, m: Mods): number {
  return Math.round(BALANCE.servers[kind].cost * partDef(slot, id).costFrac * m.priceMult * m.partPriceMult);
}

/** All of a build's parts for one server of `kind`. */
export function buildPrice(kind: ServerKind, build: ServerBuild, m: Mods): number {
  let total = 0;
  for (const slot of PART_SLOTS) total += partPrice(kind, slot, build[slot], m);
  return total;
}

/** What a new `kind` server costs in this rack: chassis plus the rack's parts. */
export function serverPriceIn(kind: ServerKind, rack: Pick<Entity, 'build'>, m: Mods): number {
  return priceOf(kind, m) + buildPrice(kind, rackBuild(rack), m);
}

/** Refund for one server: half its chassis and half its rack's parts. */
export function serverRefund(kind: ServerKind, rack: Pick<Entity, 'build'>, m: Mods): number {
  return refundOf(kind, m) + Math.round(buildPrice(kind, rackBuild(rack), m) * BALANCE.sellRefund);
}

/** A rack size step's price now (Bulk Purchasing). */
export function rackStepPrice(cost: number, m: Mods): number {
  return Math.round(cost * m.priceMult);
}

/** What a cable of `length` tiles costs. */
export function cableCost(length: number, m: Mods): number {
  const N = BALANCE.network;
  return Math.round((N.cable.base + N.cable.perTile * length) * m.priceMult);
}

/** Half of what the cable would cost now; 0 if an end is gone. */
export function cableRefund(w: World, cable: Cable, m: Mods): number {
  const a = w.entities[cable.a];
  const b = w.entities[cable.b];
  if (!a || !b) return 0;
  return Math.round(cableCost(cableLength(a, b), m) * BALANCE.sellRefund);
}

/** The next level of an Improvement. */
export function upgradePrice(w: World, id: UpgradeId, m: Mods): number {
  const def = BALANCE.upgrades[id];
  return Math.round(def.base * def.growth ** w.progress.upgrades[id] * m.upgradePriceMult);
}

/** Founder Points for the next level of a skill. */
export function perkPrice(g: Game, id: PerkId): number {
  const def = BALANCE.perks[id];
  return Math.ceil(def.base * def.growth ** g.profile.perks[id]);
}
