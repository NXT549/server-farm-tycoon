// Command group 4.2 (docs/ARCHITECTURE.md Part 3, Phase 4): servers and racks: add, fill, swap, sell, repair, grow, refit,
// service.
// Ported from src/actions.ts: addServer, addServerError, fitsIn, holderError, fillRack, fillRackError, fillRackPlan, sellServer,
// expandRack, expandRackError, expandRackPrice, nextRackSize, setRackBuild, setRackBuildError, refitCost, repairServer,
// repairCost, repairAll, repairAllCost, failedServers, serviceRack, serviceRackError, serviceRackCost, serviceable, serviceAll,
// serviceAllCost, wornRacks, rackWear. The read-only helpers live in core/queries/servers.ts.
//
// Each check returns the reason the legacy xError function returned, in the same order, so the same
// reason wins. Prices come from the mods at the moment of the command (derive(game).mods).
//
// V24 (DESIGN §31.3): a server's chassis costs more for each of its kind owned; server.fill and server.swap are the bulk
// buys (×1, ×10, Max, Fill rack, Fill cluster, Upgrade all), and passing a kind's milestone is an event.
import { BALANCE, PART_SLOTS, type ServerBuild, type ServerKind } from '../../content/index';
import { derive } from '../derived/index';
import { effectiveEra } from '../derived/mods';
import { touchLayout } from '../ops/_rev';
import { addExp } from '../ops/exp';
import { syncPower } from '../ops/power';
import { availability, partOpen } from '../queries/availability';
import { capacityOf, drawOf } from '../queries/power';
import { milestonesReached, prevMilestone } from '../queries/milestones';
import { ownedOf, rackStepPrice, repairCostOf, serverPriceIn, serverRefund } from '../queries/prices';
import { failedServers, fillPlan, fitsIn, holderOf, nextRackSize, refitCost, scopeHolders, serviceRackCost, serviceable, swapPlan, wornRacks, type BulkScope, type Holder } from '../queries/servers';
import { partDef, placedStats, rackBuild } from '../queries/stats';
import type { Game, GameEvent, Reason } from '../types/index';
import type { CommandDefs } from './def';

/** This group's commands. Ids are entity ids (racks and shelves) and 0-based slot indexes. */
export type ServersCommand =
  /** One server of `kind` into `slot`, or the first empty slot. */
  | { t: 'server.add'; rack: number; kind: ServerKind; slot?: number }
  /** Sell one server back (half its chassis and half its rack's parts). */
  | { t: 'server.sell'; rack: number; slot: number }
  /** Start repairing one failed server. */
  | { t: 'server.repair'; rack: number; slot: number }
  /**
   * A bulk buy (DESIGN §31.3): `count` servers of `kind`, or as many as the cash allows ('max'), into the empty slots of
   * the scope's holders, lowest holder id first, then slot by slot. ×1, ×10, Max, Fill rack and Fill cluster.
   */
  | { t: 'server.fill'; scope: BulkScope; kind: ServerKind; count: number | 'max' }
  /**
   * Upgrade all (DESIGN §31.3): every `from` server in the scope sold at its refund and replaced by a `to` in its slot,
   * oldest first, while the cash covers each swap.
   */
  | { t: 'server.swap'; scope: BulkScope; from: ServerKind; to: ServerKind }
  /** Grow a rack to its next size step. */
  | { t: 'rack.expand'; rack: number }
  /** Give a rack a new build and refit its servers. */
  | { t: 'rack.build'; rack: number; build: ServerBuild }
  /** Reset the wear of every working server in the rack. */
  | { t: 'rack.service'; rack: number }
  /** Repair failed servers, lowest id first, while cash lasts. */
  | { t: 'repairAll' }
  /** Service worn racks, most worn first, while cash lasts. */
  | { t: 'serviceAll' }
  /**
   * A tune-up (M95, DESIGN §27.8.3): a service that also gives the holder a compute bonus for a while, bigger with
   * `score` (0–1, clamped: the share of bad sectors saved in the Tune-up program; 0 for a Quick tune). 'all'
   * quick-tunes every worn holder, most worn first, while cash lasts.
   */
  | { t: 'rack.tune'; rack: number | 'all'; score: number };

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type ServersReasonCode =
  /** "Select a rack first": the id is not a rack or shelf. */
  | 'noRack'
  /** "{label}: Reach {era}": `kind` comes with era `era`. */
  | 'serverEraLocked'
  /** "{label}: Not learned yet · {hint}": `kind` needs tech `tech`. */
  | 'serverNotLearned'
  /** "A {label} goes on a Wire Shelf" / "goes in a Server Rack": `kind` belongs in a `holder`. */
  | 'wrongHolder'
  /** "This {holder label} is full". */
  | 'holderFull'
  /** "Not enough cash ({need} needed)". */
  | 'noCash'
  /** "That slot is taken": the chosen slot is out of range or not empty. */
  | 'slotTaken'
  /** "That slot is empty". */
  | 'slotEmpty'
  /** "This rack is at its largest size" (shelves never grow). */
  | 'rackMaxSize'
  /** "Reach {era} for {slots}-slot racks". */
  | 'rackSizeLocked'
  /** "Parts fit rack servers only": a shelf. */
  | 'partsRackOnly'
  /** "The rack already has that build". */
  | 'sameBuild'
  /** "Reach {era} first": part `part` for `slot` opens in era `era`. */
  | 'partLocked'
  /** "Only failed servers can be repaired". */
  | 'notFailed'
  /** "No failed servers". */
  | 'noFailed'
  /** "Nothing to service: no worn servers". */
  | 'nothingToService'
  /** "No worn racks". */
  | 'noWornRacks'
  /** A bulk buy's count is not a whole number from 1 (or 'max'). */
  | 'badCount'
  /** Upgrade all from a kind to the same kind. */
  | 'sameKind'
  /** Upgrade all: no server of `kind` in the scope's holders that take the new one. */
  | 'nothingToSwap';

/** What this group's commands report (the legacy warning strings). */
export type ServersEvent =
  /** server.add: the new server's watts don't fit, so it waits tripped for capacity (decision N1). */
  | { t: 'server.waitingPower'; rack: number; server: number }
  /** server.fill, server.swap: `count` of the new servers wait tripped for capacity. */
  | { t: 'servers.waitingPower'; count: number }
  /**
   * A milestone passed (DESIGN §31.3): `count` servers of `kind` owned, so every one of them now runs at `mult`× its
   * compute. `rack` is the holder the last new server went into (the room's floater rises there).
   */
  | { t: 'milestone'; kind: ServerKind; count: number; mult: number; rack: number }
  /** rack.build: the new parts push draw over capacity, so servers will trip. */
  | { t: 'rack.refitOverload'; rack: number }
  /** repairAll: cash ran out after `repaired` of `failed`. */
  | { t: 'repairAll.partial'; repaired: number; failed: number }
  /** serviceAll: cash ran out after `serviced` of `racks`. */
  | { t: 'serviceAll.partial'; serviced: number; racks: number }
  /** rack.tune: `racks` holders tuned, each with `bonus` more compute for `ticks` hours. */
  | { t: 'rack.tuned'; racks: number; bonus: number; ticks: number };

/** addServerError and fillRackError: the same checks, in the same order. */
function placeError(g: Game, rackId: number, kind: ServerKind): Reason | null {
  const w = g.world;
  const rack = holderOf(w, rackId);
  if (!rack) return { code: 'noRack' };
  const avail = availability(w, kind);
  if (!avail.ok) return avail.reason === 'era' ? { code: 'serverEraLocked', kind, era: avail.era } : { code: 'serverNotLearned', kind, tech: avail.tech };
  if (!fitsIn(rack, kind)) return { code: 'wrongHolder', kind, holder: BALANCE.holders[kind] };
  if (!rack.slots.includes(null)) return { code: 'holderFull', holder: rack.kind };
  const cost = serverPriceIn(g, kind, rack);
  if (w.cash < cost) return { code: 'noCash', need: cost };
  return null;
}

/** server.fill's checks: the count, then placeError's order across the scope's holders. */
function fillError(g: Game, scope: BulkScope, kind: ServerKind, count: number | 'max'): Reason | null {
  if (count !== 'max' && !(Number.isInteger(count) && count >= 1)) return { code: 'badCount' };
  const holders = scopeHolders(g, scope);
  if (!holders) return { code: 'noRack' };
  const avail = availability(g.world, kind);
  if (!avail.ok) return avail.reason === 'era' ? { code: 'serverEraLocked', kind, era: avail.era } : { code: 'serverNotLearned', kind, tech: avail.tech };
  const fit = holders.filter((h) => fitsIn(h, kind));
  if (!fit.length) return { code: 'wrongHolder', kind, holder: BALANCE.holders[kind] };
  const open = fit.find((h) => h.slots.includes(null));
  if (!open) return { code: 'holderFull', holder: BALANCE.holders[kind] };
  if (!fillPlan(g, scope, kind, count).steps.length) return { code: 'noCash', need: serverPriceIn(g, kind, open) };
  return null;
}

/** server.swap's checks: the scope, the new kind's availability and holder, then a server to swap and the cash. */
function swapError(g: Game, scope: BulkScope, from: ServerKind, to: ServerKind): Reason | null {
  const holders = scopeHolders(g, scope);
  if (!holders) return { code: 'noRack' };
  const avail = availability(g.world, to);
  if (!avail.ok) return avail.reason === 'era' ? { code: 'serverEraLocked', kind: to, era: avail.era } : { code: 'serverNotLearned', kind: to, tech: avail.tech };
  if (BALANCE.holders[from] !== BALANCE.holders[to]) return { code: 'wrongHolder', kind: to, holder: BALANCE.holders[to] };
  if (from === to) return { code: 'sameKind' };
  const plan = swapPlan(g, scope, from, to);
  if (!plan.total) return { code: 'nothingToSwap', kind: from };
  if (!plan.steps.length) {
    const first = holders.find((h) => fitsIn(h, to) && h.slots.some((x) => x?.kind === from));
    return { code: 'noCash', need: first ? serverPriceIn(g, to, first) - serverRefund(g, from, first) : 0 };
  }
  return null;
}

/** A `milestone` event when `kind` has passed a threshold since `before` of it were owned; `rack` got the last one. */
function milestoneEvent(g: Game, kind: ServerKind, before: number, rack: number, out: GameEvent[]): void {
  const now = ownedOf(g, kind);
  if (milestonesReached(kind, now) <= milestonesReached(kind, before)) return;
  out.push({ t: 'milestone', kind, count: prevMilestone(kind, now), mult: derive(g).mods.kindMult[kind], rack });
}

/** The slot server.add fills: the one asked for, else the first empty one (-1 if none). */
function addSlot(rack: Holder, slot: number | undefined): number {
  return slot ?? rack.slots.indexOf(null);
}

/** A rack that check() proved exists. */
function mustHolder(g: Game, rackId: number): Holder {
  const rack = holderOf(g.world, rackId);
  if (!rack) throw new Error(`No rack ${rackId}: check() should have refused`);
  return rack;
}

/** A new server: online if its watts fit, otherwise tripped until capacity frees up (decision N1). */
function install(g: Game, rack: Holder, index: number, kind: ServerKind): { id: number; fits: boolean } {
  const w = g.world;
  const fits = drawOf(g) + placedStats(kind, rack, derive(g).mods).watts <= capacityOf(g);
  const id = w.nextId++;
  rack.slots[index] = { id, kind, status: fits ? 'online' : 'tripped', timer: 0, wear: 0 };
  touchLayout(w);
  addExp(w, 'serversAdded', 1); // a chore the Provisioner learns from (DESIGN §28.3)
  return { id, fits };
}

/** serviceRackError. */
function serviceError(g: Game, rackId: number): Reason | null {
  const rack = holderOf(g.world, rackId);
  if (!rack) return { code: 'noRack' };
  if (!serviceable(rack).length) return { code: 'nothingToService' };
  const cost = serviceRackCost(g, rackId);
  if (g.world.cash < cost) return { code: 'noCash', need: cost };
  return null;
}

/** serviceRack after its check: wear back to 0 on every working server; instant, no downtime. */
function service(g: Game, rackId: number): void {
  const w = g.world;
  const rack = mustHolder(g, rackId);
  w.cash -= serviceRackCost(g, rackId);
  for (const x of serviceable(rack)) {
    x.wear = 0;
    g.profile.serviced += 1;
  }
  addExp(w, 'services', 1); // a chore Auto-service learns from (DESIGN §28.3)
}

/** A tune-up's bonus for a score, the score clamped to 0–1 (anything not a number counts as 0). */
export function tuneBonus(score: number): number {
  const s = Number.isFinite(score) ? Math.min(1, Math.max(0, score)) : 0;
  return BALANCE.tune.base + s * BALANCE.tune.extra;
}

/** A service, then the bonus for its hours (a tune-up again replaces the one running). */
function tuneUp(g: Game, rackId: number, bonus: number): void {
  service(g, rackId);
  mustHolder(g, rackId).tuned = { ticks: BALANCE.tune.ticks, bonus };
}

export const SERVERS_COMMANDS: CommandDefs<ServersCommand> = {
  'server.add': {
    check(g, c): Reason | null {
      const err = placeError(g, c.rack, c.kind);
      if (err) return err;
      const rack = mustHolder(g, c.rack);
      const index = addSlot(rack, c.slot);
      if (index < 0 || index >= rack.slots.length || rack.slots[index] !== null) return { code: 'slotTaken' };
      return null;
    },
    run(g, c, out) {
      const rack = mustHolder(g, c.rack);
      const index = addSlot(rack, c.slot);
      const before = ownedOf(g, c.kind);
      g.world.cash -= serverPriceIn(g, c.kind, rack);
      const { id, fits } = install(g, rack, index, c.kind);
      syncPower(g);
      if (!fits) out.push({ t: 'server.waitingPower', rack: rack.id, server: id });
      milestoneEvent(g, c.kind, before, rack.id, out);
    },
  },

  'server.fill': {
    check: (g, c) => fillError(g, c.scope, c.kind, c.count),
    run(g, c, out) {
      const w = g.world;
      const before = ownedOf(g, c.kind);
      const steps = fillPlan(g, c.scope, c.kind, c.count).steps;
      let waiting = 0;
      for (const step of steps) {
        // Each new server sees the draw of the ones placed before it (install bumps the layout).
        const { fits } = install(g, mustHolder(g, step.rack), step.index, c.kind);
        w.cash -= step.price;
        if (!fits) waiting++;
      }
      syncPower(g);
      if (waiting) out.push({ t: 'servers.waitingPower', count: waiting });
      const last = steps[steps.length - 1];
      if (last) milestoneEvent(g, c.kind, before, last.rack, out);
    },
  },

  'server.swap': {
    check: (g, c) => swapError(g, c.scope, c.from, c.to),
    run(g, c, out) {
      const w = g.world;
      const before = ownedOf(g, c.to);
      const steps = swapPlan(g, c.scope, c.from, c.to).steps;
      let waiting = 0;
      for (const step of steps) {
        const rack = mustHolder(g, step.rack);
        // The old server goes first, so the new one sees the power it gave back.
        rack.slots[step.index] = null;
        touchLayout(w);
        const { fits } = install(g, rack, step.index, c.to);
        w.cash -= step.net;
        if (!fits) waiting++;
      }
      syncPower(g);
      if (waiting) out.push({ t: 'servers.waitingPower', count: waiting });
      const last = steps[steps.length - 1];
      if (last) milestoneEvent(g, c.to, before, last.rack, out);
    },
  },

  'server.sell': {
    check(g, c): Reason | null {
      const server = g.world.entities[c.rack]?.slots?.[c.slot];
      if (!server) return { code: 'slotEmpty' };
      return null;
    },
    run(g, c) {
      const rack = mustHolder(g, c.rack);
      const server = rack.slots[c.slot];
      if (!server) throw new Error(`No server in ${c.rack}/${c.slot}: check() should have refused`);
      const refund = serverRefund(g, server.kind, rack);
      rack.slots[c.slot] = null;
      g.world.cash += refund;
      touchLayout(g.world);
      syncPower(g);
    },
  },

  'rack.expand': {
    check(g, c): Reason | null {
      const w = g.world;
      if (!holderOf(w, c.rack)) return { code: 'noRack' };
      const step = nextRackSize(w, c.rack);
      if (!step) return { code: 'rackMaxSize' };
      if (effectiveEra(w) < step.tier) return { code: 'rackSizeLocked', era: step.tier, slots: step.slots };
      const price = rackStepPrice(step.cost, derive(g).mods);
      if (w.cash < price) return { code: 'noCash', need: price };
      return null;
    },
    run(g, c) {
      const w = g.world;
      const step = nextRackSize(w, c.rack);
      if (!step) throw new Error(`Rack ${c.rack} cannot grow: check() should have refused`);
      const rack = mustHolder(g, c.rack);
      w.cash -= rackStepPrice(step.cost, derive(g).mods);
      while (rack.slots.length < step.slots) rack.slots.push(null);
      touchLayout(w);
    },
  },

  'rack.build': {
    check(g, c): Reason | null {
      const w = g.world;
      const rack = holderOf(w, c.rack);
      if (!rack) return { code: 'noRack' };
      if (rack.kind !== 'rack') return { code: 'partsRackOnly' };
      const old = rackBuild(rack);
      if (PART_SLOTS.every((slot) => old[slot] === c.build[slot])) return { code: 'sameBuild' };
      for (const slot of PART_SLOTS) {
        if (old[slot] === c.build[slot]) continue;
        const def = partDef(slot, c.build[slot]);
        if (!partOpen(w, slot, c.build[slot])) return { code: 'partLocked', era: def.tier, slot, part: c.build[slot] };
      }
      const cost = refitCost(g, c.rack, c.build);
      if (cost > 0 && w.cash < cost) return { code: 'noCash', need: cost };
      return null;
    },
    run(g, c, out) {
      const w = g.world;
      const rack = mustHolder(g, c.rack);
      w.cash -= refitCost(g, c.rack, c.build);
      rack.build = { ...c.build };
      // Running servers reboot, like a job switch; an empty rack changes for free.
      for (const server of rack.slots) {
        if (server && (server.status === 'online' || server.status === 'restarting')) {
          server.status = 'restarting';
          server.timer = BALANCE.power.restartDelay;
        }
      }
      syncPower(g);
      if (w.power.overloaded) out.push({ t: 'rack.refitOverload', rack: rack.id });
    },
  },

  'server.repair': {
    check(g, c): Reason | null {
      const server = g.world.entities[c.rack]?.slots?.[c.slot];
      if (!server || server.status !== 'failed') return { code: 'notFailed' };
      const cost = repairCostOf(server.kind, derive(g).mods);
      if (g.world.cash < cost) return { code: 'noCash', need: cost };
      return null;
    },
    run(g, c) {
      const w = g.world;
      const m = derive(g).mods;
      const server = mustHolder(g, c.rack).slots[c.slot];
      if (!server) throw new Error(`No server in ${c.rack}/${c.slot}: check() should have refused`);
      w.cash -= repairCostOf(server.kind, m);
      server.status = 'repairing';
      server.timer = m.repairTicks;
      addExp(w, 'repairs', 1); // a chore Auto-repair learns from (DESIGN §28.3)
    },
  },

  repairAll: {
    check(g): Reason | null {
      const failed = failedServers(g);
      const first = failed[0];
      if (!first) return { code: 'noFailed' };
      // Cash only falls when a repair is paid for, so nothing is repaired exactly when none is affordable now.
      const m = derive(g).mods;
      if (!failed.some((f) => g.world.cash >= repairCostOf(f.kind, m))) return { code: 'noCash', need: repairCostOf(first.kind, m) };
      return null;
    },
    run(g, _c, out) {
      const w = g.world;
      const m = derive(g).mods;
      const failed = failedServers(g);
      let repaired = 0;
      for (const f of failed) {
        const cost = repairCostOf(f.kind, m);
        if (w.cash < cost) continue;
        const target = w.entities[f.rackId]?.slots?.[f.slot];
        if (!target) continue;
        w.cash -= cost;
        target.status = 'repairing';
        target.timer = m.repairTicks;
        repaired++;
      }
      addExp(w, 'repairs', repaired);
      if (repaired < failed.length) out.push({ t: 'repairAll.partial', repaired, failed: failed.length });
    },
  },

  'rack.service': {
    check: (g, c) => serviceError(g, c.rack),
    run: (g, c) => service(g, c.rack),
  },

  'rack.tune': {
    check(g, c): Reason | null {
      if (c.rack !== 'all') return serviceError(g, c.rack);
      const racks = wornRacks(g);
      const first = racks[0];
      if (!first) return { code: 'noWornRacks' };
      if (!racks.some((r) => serviceError(g, r.id) === null)) return { code: 'noCash', need: serviceRackCost(g, first.id) };
      return null;
    },
    run(g, c, out) {
      const bonus = tuneBonus(c.score);
      if (c.rack !== 'all') {
        tuneUp(g, c.rack, bonus);
        out.push({ t: 'rack.tuned', racks: 1, bonus, ticks: BALANCE.tune.ticks });
        return;
      }
      const racks = wornRacks(g);
      let done = 0;
      for (const rack of racks) {
        if (serviceError(g, rack.id)) continue;
        tuneUp(g, rack.id, bonus);
        done++;
      }
      out.push({ t: 'rack.tuned', racks: done, bonus, ticks: BALANCE.tune.ticks });
      if (done < racks.length) out.push({ t: 'serviceAll.partial', serviced: done, racks: racks.length });
    },
  },

  serviceAll: {
    check(g): Reason | null {
      const racks = wornRacks(g);
      const first = racks[0];
      if (!first) return { code: 'noWornRacks' };
      // Servicing one rack never changes another's wear or cost, and cash only falls, so nothing is
      // serviced exactly when no rack is affordable now.
      if (!racks.some((r) => serviceError(g, r.id) === null)) return { code: 'noCash', need: serviceRackCost(g, first.id) };
      return null;
    },
    run(g, _c, out) {
      const racks = wornRacks(g);
      let done = 0;
      for (const rack of racks) {
        if (serviceError(g, rack.id)) continue;
        service(g, rack.id);
        done++;
      }
      if (done < racks.length) out.push({ t: 'serviceAll.partial', serviced: done, racks: racks.length });
    },
  },
};
