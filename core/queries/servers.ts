// Servers and racks, read-only: what the server commands (core/commands/servers.ts) charge and touch,
// and what the Info panel shows before a click. Ported from src/actions.ts (fitsIn, fillRackPlan,
// nextRackSize, expandRackPrice, refitCost, failedServers, repairAllCost, serviceable,
// serviceRackCost, rackWear, wornRacks, serviceAllCost).
import { BALANCE, PART_SLOTS, type ServerBuild, type ServerKind } from '../../content/index';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import type { Entity, Game, Server, World } from '../types/index';
import { partPrice, priceOf, rackStepPrice, repairCostOf, serverPriceIn, serviceCostOf } from './prices';
import { rackBuild } from './stats';

export type RackSize = (typeof BALANCE.racks.sizes)[number];

/** A holder (rack or shelf) by id, or undefined for anything else (DESIGN §25.4). */
export function holderOf(w: World, id: number): (Entity & { slots: (Server | null)[] }) | undefined {
  const e = w.entities[id];
  return e?.slots ? (e as Entity & { slots: (Server | null)[] }) : undefined;
}

/** Towers go on wire shelves, rack servers in racks (DESIGN §25.4). */
export function fitsIn(holder: Pick<Entity, 'kind'>, kind: ServerKind): boolean {
  return BALANCE.holders[kind] === holder.kind;
}

/** Servers rack.fill would add now, and what they would cost. */
export function fillRackPlan(g: Game, rackId: number, kind: ServerKind, m: Mods = derive(g).mods): { count: number; cost: number } {
  const rack = g.world.entities[rackId];
  const empty = rack?.slots?.filter((x) => x === null).length ?? 0;
  const price = rack ? serverPriceIn(kind, rack, m) : priceOf(kind, m);
  const count = price > 0 ? Math.min(empty, Math.floor(Math.max(0, g.world.cash) / price)) : empty;
  return { count, cost: count * price };
}

/** The next size step for this rack, or null at the largest size (shelves don't grow). */
export function nextRackSize(w: World, rackId: number): RackSize | null {
  const rack = w.entities[rackId];
  const slots = rack?.slots;
  if (!slots || rack.kind !== 'rack') return null;
  return BALANCE.racks.sizes.find((step) => step.slots > slots.length) ?? null;
}

/** What growing the rack costs now, or null at the largest size. */
export function expandRackPrice(g: Game, rackId: number, m: Mods = derive(g).mods): number | null {
  const step = nextRackSize(g.world, rackId);
  return step ? rackStepPrice(step.cost, m) : null;
}

/**
 * What refitting this rack to `build` costs: for every server, each new part's price minus half of
 * the part it replaces. Negative when the refit sells parts back (DESIGN §17.1).
 */
export function refitCost(g: Game, rackId: number, build: ServerBuild, m: Mods = derive(g).mods): number {
  const rack = g.world.entities[rackId];
  if (!rack?.slots) return 0;
  const old = rackBuild(rack);
  let cost = 0;
  for (const server of rack.slots) {
    if (!server) continue;
    for (const slot of PART_SLOTS) {
      if (old[slot] === build[slot]) continue;
      cost += partPrice(server.kind, slot, build[slot], m) - Math.round(partPrice(server.kind, slot, old[slot], m) * BALANCE.sellRefund);
    }
  }
  return cost;
}

export interface FailedServer {
  rackId: number;
  slot: number;
  kind: ServerKind;
  id: number;
}

/** Every failed server, lowest id first, with its rack and slot (DESIGN §16.1). */
export function failedServers(g: Game): FailedServer[] {
  const out: FailedServer[] = [];
  for (const { server, rack, slot } of derive(g).servers) if (server.status === 'failed') out.push({ rackId: rack.id, slot, kind: server.kind, id: server.id });
  return out.sort((a, b) => a.id - b.id);
}

/** Total cost to repair every failed server. */
export function repairAllCost(g: Game, m: Mods = derive(g).mods): number {
  return failedServers(g).reduce((a, f) => a + repairCostOf(f.kind, m), 0);
}

/** Servers in the rack a service would touch: working (not failed or repairing) with some wear. */
export function serviceable(rack: Pick<Entity, 'slots'>): Server[] {
  return (rack.slots ?? []).filter((x): x is Server => x !== null && x.wear > 0 && x.status !== 'failed' && x.status !== 'repairing');
}

/** Cost to service every worn server in the rack. */
export function serviceRackCost(g: Game, rackId: number, m: Mods = derive(g).mods): number {
  const rack = g.world.entities[rackId];
  if (!rack) return 0;
  return serviceable(rack).reduce((a, x) => a + serviceCostOf(x.kind, x.wear, m), 0);
}

/** Highest wear in the rack among the servers a service would touch (0 if none). */
export function rackWear(rack: Pick<Entity, 'slots'>): number {
  return serviceable(rack).reduce((a, x) => Math.max(a, x.wear), 0);
}

/** Racks worth servicing (some server at or above the worn line), most worn first, then lowest id. */
export function wornRacks(g: Game): Entity[] {
  return derive(g)
    .entities.filter((e) => rackWear(e) >= BALANCE.wear.failFrom)
    .sort((a, b) => rackWear(b) - rackWear(a) || a.id - b.id);
}

/** Total cost to service every worn rack. */
export function serviceAllCost(g: Game, m: Mods = derive(g).mods): number {
  return wornRacks(g).reduce((a, e) => a + serviceRackCost(g, e.id, m), 0);
}
