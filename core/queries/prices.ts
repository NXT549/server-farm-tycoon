// What things cost now, after Bulk Purchasing, Silicon Partners, On-call Techs, Bulk Deals and the
// Maintenance Crew's later levels, and what selling gives back. Ported from src/sim/modifiers.ts,
// src/sim/network.ts and src/actions.ts. Shared by every command group.
//
// V24 (DESIGN §31.3): machines and servers are priced geometrically. The next one of a kind costs
// cost × growth^owned, where owned counts what the company has of that kind now; a purchase of n sums its units at
// their own prices. Selling pays sellRefund of the last unit's price, what buying it back would cost, so a buy and
// a sell always lose money. Repairs, services, parts, cables, rack sizes and upgrades keep their own prices.
import { BALANCE, PART_SLOTS, type EntityKind, type ItemKind, type PartSlot, type PerkId, type ServerBuild, type ServerKind, type UpgradeId } from '../../content/index';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import { cableLength } from '../derived/topology';
import { safe } from '../ops/num';
import type { Cable, Entity, Game, World } from '../types/index';
import { partDef, rackBuild } from './stats';

const isServer = (item: ItemKind): item is ServerKind => item in BALANCE.servers;

function baseCost(item: ItemKind): number {
  return isServer(item) ? BALANCE.servers[item].cost : BALANCE.entities[item as EntityKind].cost;
}

function growthOf(item: ItemKind): number {
  return isServer(item) ? BALANCE.servers[item].growth : BALANCE.entities[item as EntityKind].growth;
}

/** How many of `item` the company has now: servers of that kind, failed ones too, or machines of that kind in the room. */
export function ownedOf(g: Game, item: ItemKind): number {
  return derive(g).owned[item] ?? 0;
}

/** One `item` when `owned` are already owned: cost × growth^owned, after Bulk Purchasing. */
export function unitPrice(item: ItemKind, owned: number, m: Mods): number {
  return safe(Math.round(baseCost(item) * growthOf(item) ** owned * m.priceMult));
}

/** What the next `item` costs now. */
export function priceOf(g: Game, item: ItemKind, m: Mods = derive(g).mods): number {
  return unitPrice(item, ownedOf(g, item), m);
}

/** What the next `n` of `item` cost together, each unit at its own price. */
export function priceOfN(g: Game, item: ItemKind, n: number, m: Mods = derive(g).mods): number {
  const owned = ownedOf(g, item);
  let total = 0;
  for (let i = 0; i < n; i++) total += unitPrice(item, owned + i, m);
  return safe(total);
}

/** Selling `n` of `item`: sellRefund of each of the last `n` units' prices. */
export function refundOfN(g: Game, item: ItemKind, n: number, m: Mods = derive(g).mods): number {
  const owned = ownedOf(g, item);
  let total = 0;
  for (let i = 1; i <= n; i++) total += Math.round(unitPrice(item, Math.max(0, owned - i), m) * BALANCE.sellRefund);
  return safe(total);
}

/** Selling one `item`: sellRefund of the last unit's price. */
export function refundOf(g: Game, item: ItemKind, m: Mods = derive(g).mods): number {
  return refundOfN(g, item, 1, m);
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

/** What the next `kind` server costs in this rack: the chassis at its geometric price, plus the rack's parts. */
export function serverPriceIn(g: Game, kind: ServerKind, rack: Pick<Entity, 'build'>, m: Mods = derive(g).mods): number {
  return safe(priceOf(g, kind, m) + buildPrice(kind, rackBuild(rack), m));
}

/** Selling one `kind` server from this rack: the last unit's refund, and half its parts. */
export function serverRefund(g: Game, kind: ServerKind, rack: Pick<Entity, 'build'>, m: Mods = derive(g).mods): number {
  return safe(refundOf(g, kind, m) + Math.round(buildPrice(kind, rackBuild(rack), m) * BALANCE.sellRefund));
}

/** Selling every server in a holder: each kind's last units, and half of each server's parts. */
export function serversRefund(g: Game, holder: Entity, m: Mods = derive(g).mods): number {
  const count: Partial<Record<ServerKind, number>> = {};
  for (const server of holder.slots ?? []) if (server) count[server.kind] = (count[server.kind] ?? 0) + 1;
  let total = 0;
  for (const [kind, n] of Object.entries(count) as [ServerKind, number][]) {
    total += refundOfN(g, kind, n, m) + n * Math.round(buildPrice(kind, rackBuild(holder), m) * BALANCE.sellRefund);
  }
  return safe(total);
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
