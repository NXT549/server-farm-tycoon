// What things cost now, after Bulk Purchasing, On-call Techs and the Maintenance Crew's later levels.
// Ported from src/sim/modifiers.ts; the remaining prices join it with the commands that charge them.
import { BALANCE, type EntityKind, type ItemKind, type ServerKind } from '../../content/index';
import type { Mods } from '../derived/mods';

function baseCost(item: ItemKind): number {
  return item in BALANCE.servers ? BALANCE.servers[item as ServerKind].cost : BALANCE.entities[item as EntityKind].cost;
}

/** Current price of an entity or server (Bulk Purchasing). */
export function priceOf(item: ItemKind, m: Mods): number {
  return Math.round(baseCost(item) * m.priceMult);
}

/** spec §6.3 repair: a share of the server's base price. */
export function repairCostOf(kind: ServerKind, m: Mods): number {
  return Math.round(BALANCE.servers[kind].cost * BALANCE.repair.costFrac * m.repairCostMult);
}

/** Servicing one server: price × serviceFrac × wear, with the repair modifiers (decision W1). */
export function serviceCostOf(kind: ServerKind, wear: number, m: Mods): number {
  return Math.round(BALANCE.servers[kind].cost * BALANCE.wear.serviceFrac * wear * m.repairCostMult);
}
