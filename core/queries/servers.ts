// Servers and racks, read-only: what the server commands (core/commands/servers.ts) charge and touch,
// and what the Info panel shows before a click. Ported from src/actions.ts (fitsIn, fillRackPlan,
// nextRackSize, expandRackPrice, refitCost, failedServers, repairAllCost, serviceable,
// serviceRackCost, rackWear, wornRacks, serviceAllCost).
import { BALANCE, PART_SLOTS, type ServerBuild, type ServerKind } from '../../content/index';
import { clusterOf, derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import { safe } from '../ops/num';
import type { Entity, Game, Server, World } from '../types/index';
import { buildPrice, ownedOf, partPrice, rackStepPrice, repairCostOf, serviceCostOf, unitPrice } from './prices';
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

/** A holder: a rack or shelf, with its slots. */
export type Holder = Entity & { slots: (Server | null)[] };

/**
 * Which holders a bulk command works on (V24, DESIGN §31.3): one holder, every holder in one holder's cluster, or every
 * holder in the room.
 */
export type BulkScope = { rack: number } | { cluster: number } | 'all';

/** The holders in a scope, lowest id first; null when the holder it names is gone. */
export function scopeHolders(g: Game, scope: BulkScope): Holder[] | null {
  const w = g.world;
  const live = (ids: readonly number[]): Holder[] => ids.map((id) => holderOf(w, id)).filter((h): h is Holder => h !== undefined);
  if (scope === 'all') return live(derive(g).holders.map((e) => e.id));
  const id = 'rack' in scope ? scope.rack : scope.cluster;
  if (!holderOf(w, id)) return null;
  return 'rack' in scope ? live([id]) : live(clusterOf(derive(g), id)?.racks ?? [id]);
}

/** One slot a bulk buy fills, and what its server costs. */
export interface FillStep {
  rack: number;
  index: number;
  price: number;
}

/** What server.fill would do now. */
export interface FillPlan {
  /** The slots it fills, in order. */
  steps: FillStep[];
  /** What they cost together. */
  cost: number;
  /** Empty slots in the scope that take the kind: more than the steps when the count or the cash stops it. */
  empty: number;
}

/**
 * server.fill's plan (DESIGN §31.3): the empty slots of the scope's holders that take `kind`, holder by holder (lowest id
 * first) and slot by slot, each server at its own geometric price, until `count` servers, the cash, or the last slot.
 */
export function fillPlan(g: Game, scope: BulkScope, kind: ServerKind, count: number | 'max', m: Mods = derive(g).mods): FillPlan {
  const want = count === 'max' ? Infinity : count;
  const cash = Math.max(0, g.world.cash);
  const owned = ownedOf(g, kind);
  const steps: FillStep[] = [];
  let cost = 0;
  let empty = 0;
  let open = true;
  for (const holder of scopeHolders(g, scope) ?? []) {
    if (!fitsIn(holder, kind)) continue;
    const parts = buildPrice(kind, rackBuild(holder), m);
    holder.slots.forEach((slot, index) => {
      if (slot !== null) return;
      empty += 1;
      if (!open || steps.length >= want) return;
      const price = safe(unitPrice(kind, owned + steps.length, m) + parts);
      // The chassis only gets dearer, so the first server the cash can't cover ends the fill.
      if (cost + price > cash) {
        open = false;
        return;
      }
      steps.push({ rack: holder.id, index, price });
      cost += price;
    });
  }
  return { steps, cost: safe(cost), empty };
}

/** One server Upgrade all replaces, and what that costs once the old one's refund is in. */
export interface SwapStep {
  rack: number;
  index: number;
  /** The new server's price less the old one's refund (negative when the swap gives cash back). */
  net: number;
}

/** What server.swap would do now. */
export interface SwapPlan {
  steps: SwapStep[];
  /** What the swaps cost together, net of refunds. */
  cost: number;
  /** The `from` servers in the scope's holders that `to` fits: more than the steps when the cash stops it. */
  total: number;
}

/**
 * server.swap's plan (DESIGN §31.3, Upgrade all): every `from` server in the scope's holders that `to` fits, oldest
 * (lowest id) first, sold at the last unit's refund and replaced by a `to` at its next price, while the cash covers each
 * swap once its refund is in.
 */
export function swapPlan(g: Game, scope: BulkScope, from: ServerKind, to: ServerKind, m: Mods = derive(g).mods): SwapPlan {
  const olds: { rack: Holder; index: number; id: number }[] = [];
  for (const holder of scopeHolders(g, scope) ?? []) {
    if (!fitsIn(holder, to)) continue;
    holder.slots.forEach((server, index) => {
      if (server?.kind === from) olds.push({ rack: holder, index, id: server.id });
    });
  }
  olds.sort((a, b) => a.id - b.id);
  const ownedFrom = ownedOf(g, from);
  const ownedTo = ownedOf(g, to);
  let cash = g.world.cash;
  let cost = 0;
  const steps: SwapStep[] = [];
  for (const old of olds) {
    const i = steps.length;
    const build = rackBuild(old.rack);
    const refund = Math.round(unitPrice(from, Math.max(0, ownedFrom - 1 - i), m) * BALANCE.sellRefund) + Math.round(buildPrice(from, build, m) * BALANCE.sellRefund);
    const price = unitPrice(to, ownedTo + i, m) + buildPrice(to, build, m);
    const net = safe(price - refund);
    // The refund goes before the price: the swap needs only the difference in cash.
    if (net > cash) break;
    steps.push({ rack: old.rack.id, index: old.index, net });
    cash -= net;
    cost += net;
  }
  return { steps, cost: safe(cost), total: olds.length };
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
