// Command group 4.2 (docs/ARCHITECTURE.md Part 3, Phase 4): servers and racks: add, fill, sell, repair, grow, refit, service.
// Ported from src/actions.ts: addServer, addServerError, fitsIn, holderError, fillRack, fillRackError, fillRackPlan, sellServer,
// expandRack, expandRackError, expandRackPrice, nextRackSize, setRackBuild, setRackBuildError, refitCost, repairServer,
// repairCost, repairAll, repairAllCost, failedServers, serviceRack, serviceRackError, serviceRackCost, serviceable, serviceAll,
// serviceAllCost, wornRacks, rackWear. The read-only helpers live in core/queries/servers.ts.
//
// Each check returns the reason the legacy xError function returned, in the same order, so the same
// reason wins. Prices come from the mods at the moment of the command (derive(game).mods).
import { BALANCE, PART_SLOTS, type ServerBuild, type ServerKind } from '../../content/index';
import { derive } from '../derived/index';
import { effectiveEra } from '../derived/mods';
import { touchLayout } from '../ops/_rev';
import { addExp } from '../ops/exp';
import { syncPower } from '../ops/power';
import { availability, partOpen } from '../queries/availability';
import { capacityOf, drawOf } from '../queries/power';
import { rackStepPrice, repairCostOf, serverPriceIn, serverRefund } from '../queries/prices';
import { failedServers, fitsIn, holderOf, nextRackSize, refitCost, serviceRackCost, serviceable, wornRacks } from '../queries/servers';
import { partDef, placedStats, rackBuild } from '../queries/stats';
import type { Entity, Game, Reason, Server } from '../types/index';
import type { CommandDefs } from './def';

/** This group's commands. Ids are entity ids (racks and shelves) and 0-based slot indexes. */
export type ServersCommand =
  /** One server of `kind` into `slot`, or the first empty slot. */
  | { t: 'server.add'; rack: number; kind: ServerKind; slot?: number }
  /** Sell one server back (half its chassis and half its rack's parts). */
  | { t: 'server.sell'; rack: number; slot: number }
  /** Start repairing one failed server. */
  | { t: 'server.repair'; rack: number; slot: number }
  /** Fill the empty slots left to right with `kind` while cash lasts. */
  | { t: 'rack.fill'; rack: number; kind: ServerKind }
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
  | 'noWornRacks';

/** What this group's commands report (the legacy warning strings). */
export type ServersEvent =
  /** server.add: the new server's watts don't fit, so it waits tripped for capacity (decision N1). */
  | { t: 'server.waitingPower'; rack: number; server: number }
  /** rack.fill: `count` of the new servers wait tripped for capacity. */
  | { t: 'rack.waitingPower'; rack: number; count: number }
  /** rack.build: the new parts push draw over capacity, so servers will trip. */
  | { t: 'rack.refitOverload'; rack: number }
  /** repairAll: cash ran out after `repaired` of `failed`. */
  | { t: 'repairAll.partial'; repaired: number; failed: number }
  /** serviceAll: cash ran out after `serviced` of `racks`. */
  | { t: 'serviceAll.partial'; serviced: number; racks: number }
  /** rack.tune: `racks` holders tuned, each with `bonus` more compute for `ticks` hours. */
  | { t: 'rack.tuned'; racks: number; bonus: number; ticks: number };

type Holder = Entity & { slots: (Server | null)[] };

/** addServerError and fillRackError: the same checks, in the same order. */
function placeError(g: Game, rackId: number, kind: ServerKind): Reason | null {
  const w = g.world;
  const rack = holderOf(w, rackId);
  if (!rack) return { code: 'noRack' };
  const avail = availability(w, kind);
  if (!avail.ok) return avail.reason === 'era' ? { code: 'serverEraLocked', kind, era: avail.era } : { code: 'serverNotLearned', kind, tech: avail.tech };
  if (!fitsIn(rack, kind)) return { code: 'wrongHolder', kind, holder: BALANCE.holders[kind] };
  if (!rack.slots.includes(null)) return { code: 'holderFull', holder: rack.kind };
  const cost = serverPriceIn(kind, rack, derive(g).mods);
  if (w.cash < cost) return { code: 'noCash', need: cost };
  return null;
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
      g.world.cash -= serverPriceIn(c.kind, rack, derive(g).mods);
      const { id, fits } = install(g, rack, index, c.kind);
      syncPower(g);
      if (!fits) out.push({ t: 'server.waitingPower', rack: rack.id, server: id });
    },
  },

  'rack.fill': {
    check: (g, c) => placeError(g, c.rack, c.kind),
    run(g, c, out) {
      const w = g.world;
      const rack = mustHolder(g, c.rack);
      const price = serverPriceIn(c.kind, rack, derive(g).mods);
      let waiting = 0;
      for (let i = 0; i < rack.slots.length && w.cash >= price; i++) {
        if (rack.slots[i] !== null) continue;
        // Each new server sees the draw of the ones placed before it (install bumps the layout).
        const { fits } = install(g, rack, i, c.kind);
        w.cash -= price;
        if (!fits) waiting++;
      }
      syncPower(g);
      if (waiting) out.push({ t: 'rack.waitingPower', rack: rack.id, count: waiting });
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
      const refund = serverRefund(server.kind, rack, derive(g).mods);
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
      addExp(w, 'repairs', 1); // teaches Self-healing (DESIGN §25.6) and Auto-repair (§28.3)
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
