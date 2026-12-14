// Scripts (V22, DESIGN §28.3; decisions SC1, TK3): each switched-on script whose hour has come does its chore, up to
// its level's jobs, through the player's own commands (check, then apply: a script follows every rule a player does),
// and spends only what the reserve leaves. They run in the timers step after the countdowns, where the Maintenance
// Crew and the autopilots ran (TK1), after their fees. Learning, the day's tally for Hands-off and lights out are in
// the stats step (stepScriptProgress), with the tech discoveries.
import { BALANCE, CHORE_IDS, SCRIPT_IDS, SERVER_KINDS, type ScriptId, type ServerKind } from '../../content/index';
import { apply } from '../commands/registry';
import { derive } from '../derived/index';
import { effectiveEra } from '../derived/mods';
import { touchMods } from '../ops/_rev';
import type { TickCtx } from '../pipeline';
import {
  automationFee, choresDone, everyOf, jobsOf, levelRow, lightsOut, scriptLearnable, scriptOn, scriptRatio, spare,
} from '../queries/automation';
import { availability } from '../queries/availability';
import {
  allPlaces, allocate, anchorOf, bestPlace, busiestNeed, contractNeed, hostIdOf, placeFits, placeOf, placeOverhead, renewals, servingOrder, spareOf,
  type Place,
} from '../queries/contracts';
import { heatHeadroom } from '../queries/heat';
import { capacityOf, drawOf } from '../queries/power';
import { repairCostOf, serverPriceIn } from '../queries/prices';
import { failedServers, fitsIn, rackWear, serviceRackCost } from '../queries/servers';
import { moduleCost, siteServiceCost } from '../queries/sites';
import { placedStats } from '../queries/stats';
import type { Command, Contract, Entity, Game, GameEvent, Offer } from '../types/index';

const AU = BALANCE.automation;
const SC = BALANCE.scripts;
const DAY = BALANCE.time.ticksPerDay;

/** A tile of the room. */
interface Tile {
  x: number;
  y: number;
}

/** What a script's chore works with: where the tick's events go, and the tiles its commands worked on (M112). */
interface Run {
  events: GameEvent[];
  at: Tile[];
}

/**
 * The holder in the room a command worked on: the rack it named (repaired, tuned, filled), or where it placed a client
 * (an offer taken, a client moved). A remote site is not in the room.
 */
function workedOn(g: Game, command: Command, events: readonly GameEvent[]): Entity | undefined {
  if ('rack' in command && typeof command.rack === 'number') return g.world.entities[command.rack];
  for (const e of events) if (e.t === 'client.placed' && e.host !== null) return g.world.entities[e.host];
  return undefined;
}

/** Runs `command` if it would be accepted, passing its events on and noting the tile it worked on. True when it was. */
function adopt(g: Game, command: Command, ctx: Run): boolean {
  const r = apply(g, command);
  if (!r.ok) return false;
  for (const e of r.events) ctx.events.push(e);
  const on = workedOn(g, command, r.events);
  if (on && !ctx.at.some((t) => t.x === on.x && t.y === on.y)) ctx.at.push({ x: on.x, y: on.y });
  return true;
}

/** One run of a script's chore: up to `jobs` of them at `level`. Returns how many it did. */
type Job = (g: Game, ctx: Run, jobs: number, level: number) => number;

/** Auto-repair: failed servers, lowest id first, each while the spare cash covers it. */
const autoRepair: Job = (g, ctx, jobs) => {
  let done = 0;
  for (const f of failedServers(g)) {
    if (done >= jobs) break;
    if (spare(g) < repairCostOf(f.kind, derive(g).mods)) continue;
    if (adopt(g, { t: 'server.repair', rack: f.rackId, slot: f.slot }, ctx)) done += 1;
  }
  return done;
};

/** Auto-service: a Quick tune of each holder worn past its level's line, most worn first, while the spare cash covers it. */
const autoService: Job = (g, ctx, jobs, level) => {
  const at = levelRow(SC.autoService.serviceAt, level);
  const worn = derive(g)
    .entities.filter((e) => rackWear(e) >= at)
    .sort((a, b) => rackWear(b) - rackWear(a) || a.id - b.id);
  let done = 0;
  for (const rack of worn) {
    if (done >= jobs) break;
    if (spare(g) < serviceRackCost(g, rack.id)) continue;
    if (adopt(g, { t: 'rack.tune', rack: rack.id, score: 0 }, ctx)) done += 1;
  }
  return done;
};

/** Each place's room at its clients' busiest hours: its capacity less what each client it hosts takes then, with overhead. */
function peakRoom(g: Game): Record<number, number> {
  const room: Record<number, number> = {};
  for (const [key, use] of Object.entries(allocate(g).places)) room[Number(key)] = use.capacity;
  for (const c of g.world.contracts.active) {
    const p = placeOf(g, c.host);
    if (p && placeFits(g, c.type, p)) room[p.key] = (room[p.key] ?? 0) - busiestNeed(g.world, c) / (1 - placeOverhead(c.type, p));
  }
  return room;
}

/**
 * Whether the place accepting would put the client has room for its busiest hour beside the busiest hours of the
 * clients already there: a renewal goes back to its old place if it can run there (offer.accept), any other offer to
 * the place with the most spare compute now. Spare compute now alone let the night take on what the evening can't hold.
 */
function fitsWhereItGoes(g: Game, o: Offer): boolean {
  const old = o.renewal ? placeOf(g, o.renewal.host) : null;
  const place = old && placeFits(g, o.type, old) ? old : bestPlace(g, o.type, spareOf(allocate(g)));
  return place !== null && (peakRoom(g)[place.key] ?? 0) >= busiestNeed(g.world, o) / (1 - placeOverhead(o.type, place));
}

/** Sales Desk: offers that fit somewhere at their busiest hour, best pay per compute first. Renewals are the Account Manager's. */
const salesDesk: Job = (g, ctx, jobs, level) => {
  const D = SC.salesDesk;
  const board = g.world.contracts.offers.filter((o) => !o.renewal);
  if (!board.length) return 0;
  const rate = (o: Offer): number => o.payPerTick / o.compute;
  const mean = board.reduce((a, o) => a + rate(o), 0) / board.length;
  const picks = board.filter((o) => level < D.pickyFrom || rate(o) >= D.poorBelow * mean).sort((a, b) => rate(b) - rate(a) || a.id - b.id);
  let done = 0;
  for (const o of picks) {
    if (done >= jobs) break;
    if (fitsWhereItGoes(g, o) && adopt(g, { t: 'offer.accept', offer: o.id }, ctx)) done += 1;
  }
  return done;
};

/** Account Manager: renewals that fit where they go back to, in the order they were posted. */
const accountManager: Job = (g, ctx, jobs) => {
  let done = 0;
  for (const o of renewals(g.world)) {
    if (done >= jobs) break;
    if (fitsWhereItGoes(g, o) && adopt(g, { t: 'offer.accept', offer: o.id }, ctx)) done += 1;
  }
  return done;
};

/** The raw compute `c` takes at `place`, as the Scheduler counts it: hop overhead from latencyFrom, the busiest hour from peakFrom. */
function needAt(g: Game, c: Contract, place: Place, level: number): number {
  const S = SC.scheduler;
  const need = level >= S.peakFrom ? busiestNeed(g.world, c) : contractNeed(g.world, c);
  return level >= S.latencyFrom ? need / (1 - placeOverhead(c.type, place)) : need;
}

/** Each place's room as the Scheduler counts it: spare compute now, or from peakFrom what its clients leave at their busiest hours. */
function roomOf(g: Game, level: number): Record<number, number> {
  return level < SC.scheduler.peakFrom ? spareOf(allocate(g)) : peakRoom(g);
}

/**
 * Where the Scheduler would put `c`: of the places it may use (sites from sitesFrom) that can run it, the one with the
 * most room left after it. `whole`: only a place that holds all of it.
 */
function targetFor(g: Game, c: Contract, room: Record<number, number>, level: number, from: number | null, whole: boolean): Place | null {
  let best: Place | null = null;
  let most = -Infinity;
  for (const p of allPlaces(g)) {
    if (p.key === from || (p.kind === 'site' && level < SC.scheduler.sitesFrom) || !placeFits(g, c.type, p)) continue;
    const left = (room[p.key] ?? 0) - needAt(g, c, p, level);
    if ((whole && left < 0) || left <= most) continue;
    most = left;
    best = p;
  }
  return best;
}

/**
 * Scheduler: clients with nowhere to run get the place with the most room (anywhere beats nothing); then each place
 * that can't hold its clients sends its newest (serving is oldest first, so the newest go short) to a place that can.
 */
const scheduler: Job = (g, ctx, jobs, level) => {
  const w = g.world;
  let done = 0;
  for (const c of servingOrder(w.contracts.active)) {
    if (done >= jobs) return done;
    const at = placeOf(g, c.host);
    if (at && placeFits(g, c.type, at)) continue;
    const to = targetFor(g, c, roomOf(g, level), level, null, false);
    if (to && adopt(g, { t: 'client.host', contract: c.id, host: hostIdOf(to) }, ctx)) done += 1;
  }
  const alloc = allocate(g);
  const room = roomOf(g, level);
  for (const p of allPlaces(g)) {
    if (done >= jobs) return done;
    const hosted = alloc.places[p.key]?.clients ?? [];
    const short = level >= SC.scheduler.peakFrom ? (room[p.key] ?? 0) < 0 : hosted.some((id) => (alloc.fraction[id] ?? 1) < 1);
    if (!short) continue;
    for (const id of [...hosted].reverse()) {
      const c = w.contracts.active.find((x) => x.id === id);
      const to = c ? targetFor(g, c, room, level, p.key, true) : null;
      if (!c || !to || !adopt(g, { t: 'client.host', contract: c.id, host: hostIdOf(to) }, ctx)) continue;
      room[p.key] = (room[p.key] ?? 0) + needAt(g, c, p, level);
      room[to.key] = (room[to.key] ?? 0) - needAt(g, c, to, level);
      done += 1;
      break;
    }
  }
  return done;
};

/** The server the Provisioner buys for a holder: one it already runs, else the cheapest learned that fits; from bestFrom the most compute. */
function kindFor(g: Game, holder: Entity, best: boolean): ServerKind | null {
  const m = derive(g).mods;
  const kinds = SERVER_KINDS.filter((k) => fitsIn(holder, k) && availability(g.world, k).ok);
  // Below bestFrom: more of what the holder already runs, the cheapest in an empty one (M108, decision B21: the cheapest
  // everywhere filled the Network era's racks with Rack Servers, three times a Blade's heat for each compute).
  if (!best) {
    const count = (k: ServerKind): number => (holder.slots ?? []).filter((s) => s?.kind === k).length;
    const own = kinds.filter((k) => count(k) > 0).sort((a, b) => count(b) - count(a) || SERVER_KINDS.indexOf(a) - SERVER_KINDS.indexOf(b))[0];
    if (own) return own;
  }
  const key = (k: ServerKind): number => (best ? -placedStats(k, holder, m).compute : serverPriceIn(g, k, holder, m));
  return [...kinds].sort((a, b) => key(a) - key(b))[0] ?? null;
}

/**
 * Provisioner: servers into the empty slots of HQ clusters near capacity, fullest first, until each is no longer near,
 * within the power feed (a server it adds always comes online) and the spare cash.
 */
const provisioner: Job = (g, ctx, jobs, level) => {
  const P = SC.provisioner;
  const w = g.world;
  const alloc = allocate(g);
  const cap: Record<number, number> = {};
  for (const [key, use] of Object.entries(alloc.places)) cap[Number(key)] = use.capacity;
  const load = (key: number): number => {
    const use = alloc.places[key];
    if (!use?.clients.length) return 0;
    const c = cap[key] ?? 0;
    return c > 0 ? use.used / c : Infinity;
  };
  const near = allPlaces(g)
    .filter((p) => p.kind === 'cluster' && load(p.key) >= P.nearShare)
    .sort((a, b) => load(b.key) - load(a.key) || a.key - b.key);
  let done = 0;
  for (const p of near) {
    if (p.kind !== 'cluster') continue;
    for (const id of p.cluster.racks) {
      const holder = w.entities[id];
      while (holder?.slots?.includes(null) && load(p.key) >= P.nearShare) {
        if (done >= jobs) return done;
        const kind = kindFor(g, holder, level >= P.bestFrom);
        if (!kind) break;
        const m = derive(g).mods;
        const stats = placedStats(kind, holder, m);
        // From coolFrom only where the server's heat fits: the tile still settles under the critical line (M108, B21).
        if (level >= P.coolFrom && heatHeadroom(g, holder, m) < stats.heat) break;
        if (spare(g) < AU.spendShare * serverPriceIn(g, kind, holder, m) || drawOf(g) + stats.watts > capacityOf(g)) return done;
        if (!adopt(g, { t: 'server.add', rack: holder.id, kind }, ctx)) break;
        cap[p.key] = (cap[p.key] ?? 0) + stats.compute;
        done += 1;
      }
    }
  }
  return done;
};

/**
 * Site Ops: worn sites serviced (the most worn first), a module for each site its clients fill, then clients short at
 * HQ hosted on the site with the most room for their busiest hour.
 */
const siteOps: Job = (g, ctx, jobs) => {
  const O = SC.siteOps;
  const w = g.world;
  let done = 0;
  for (const site of [...w.sites].sort((a, b) => a.health - b.health || a.id - b.id)) {
    if (done >= jobs) return done;
    if (site.health >= O.serviceAt || spare(g) < siteServiceCost(site)) continue;
    if (adopt(g, { t: 'site.service', site: site.id }, ctx)) done += 1;
  }
  const full = allocate(g);
  for (const site of w.sites) {
    if (done >= jobs) return done;
    const use = full.places[site.id];
    if (!use?.clients.length || (use.capacity > 0 && use.used / use.capacity < O.nearShare)) continue;
    if (spare(g) >= AU.spendShare * moduleCost(site) && adopt(g, { t: 'site.expand', site: site.id }, ctx)) done += 1;
  }
  const alloc = allocate(g);
  const room = spareOf(alloc);
  for (const c of [...servingOrder(w.contracts.active)].reverse()) {
    if (done >= jobs) return done;
    if ((alloc.fraction[c.id] ?? 1) >= 1 || placeOf(g, c.host)?.kind === 'site') continue;
    const need = busiestNeed(w, c);
    const to = w.sites
      .filter((s) => (room[s.id] ?? 0) >= need && placeFits(g, c.type, { kind: 'site', key: s.id, site: s }))
      .sort((a, b) => (room[b.id] ?? 0) - (room[a.id] ?? 0) || a.id - b.id)[0];
    if (!to || !adopt(g, { t: 'client.host', contract: c.id, host: to.id }, ctx)) continue;
    room[to.id] = (room[to.id] ?? 0) - need;
    done += 1;
  }
  return done;
};

/** Each script's chore. The Orchestrator has none of its own: it cuts the others' fees and makes them run each hour. */
const JOBS: Record<ScriptId, Job> = { autoRepair, autoService, salesDesk, scheduler, accountManager, provisioner, siteOps, orchestrator: () => 0 };

/** Timers step, after the countdowns: every running script's fee, then each one whose hour has come, in table order. */
export function stepAutomation(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const fee = automationFee(g, ctx.mods);
  if (fee > 0) w.cash -= fee;
  if (w.status !== 'running') return;
  for (const id of SCRIPT_IDS) {
    const s = w.automation.scripts[id];
    if (!scriptOn(w, id) || w.tick < s.nextAt) continue;
    s.nextAt = w.tick + everyOf(w, id);
    const before = choresDone(w);
    const run: Run = { events: ctx.events, at: [] };
    const jobs = JOBS[id](g, run, jobsOf(w, id), s.level);
    w.automation.day.byScript[id] += choresDone(w) - before;
    if (jobs <= 0) continue;
    s.jobs += jobs;
    ctx.events.push({ t: 'script.ran', script: id, jobs, at: run.at });
  }
}

/**
 * Stats step, after the tech discoveries (TK3): scripts learned from doing and research together, like tech (in
 * Autonomy a script runs the moment it is learned); at the day's last hour, yesterday's tally for Hands-off; and the
 * lights going out, once.
 */
export function stepScriptProgress(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const a = w.automation;
  let learned = false;
  for (const id of SCRIPT_IDS) {
    if (!scriptLearnable(w, id) || scriptRatio(w, id) < 1) continue;
    a.scripts[id] = { level: 1, on: effectiveEra(w) >= AU.alwaysOnEra, nextAt: w.tick, jobs: 0 };
    learned = true;
    ctx.events.push({ t: 'script.learned', script: id });
  }
  // A script that runs changes the mods (its rules), so learning one in Autonomy does too.
  if (learned) touchMods(w);
  if (w.tick % DAY === DAY - 1) {
    let start = 0;
    for (const id of CHORE_IDS) start += a.day.start[id];
    let byScripts = 0;
    for (const id of SCRIPT_IDS) byScripts += a.day.byScript[id];
    const chores = choresDone(w) - start;
    a.last = { chores, byScripts: Math.min(chores, byScripts) };
    for (const id of CHORE_IDS) a.day.start[id] = w.progress.exp[id];
    for (const id of SCRIPT_IDS) a.day.byScript[id] = 0;
  }
  if (a.lightsOutAt === null && lightsOut(w)) {
    a.lightsOutAt = w.tick;
    ctx.events.push({ t: 'lights.out', won: w.win.reached, firstPlayer: w.company.firstPlayer, mmo: anchorOf(w)?.client ?? null, places: w.sites.length + 1 });
  }
}
