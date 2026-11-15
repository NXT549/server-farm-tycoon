// Autopilots (decisions AU1, TK1; DESIGN §25.6): jobs the player has done by hand many times, which the
// company now does by itself each tick. They run in the timers step after the Maintenance Crew and act
// through the same commands the player uses (check, then run), so they follow every rule a player does.
// Ported from src/sim/automation.ts (stepAutomation and its four autopilots), in the same order and with
// the same reserve and "one new project a tick" rules. What a command reports (a launch, an event
// starting) is passed on in the tick's events.
import { BALANCE, type AutopilotId } from '../../content/index';
import { apply, check } from '../commands/registry';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import type { Cluster } from '../derived/topology';
import type { TickCtx } from '../pipeline';
import { automationFee, autopilotOn } from '../queries/automation';
import { holidayAt, nextHoliday } from '../queries/calendar';
import { contractNeed, onlineCompute } from '../queries/contracts';
import { rawClusterCompute } from '../queries/network';
import { repairCostOf } from '../queries/prices';
import { failedServers, serviceRackCost, wornRacks } from '../queries/servers';
import { moduleCost, siteServiceCost } from '../queries/sites';
import { campaignCost, eventCost, expectedBar, expectedQuality, gameCapacity, gameDemand, hypeAfter, progressOf } from '../queries/studio';
import { contentSpec } from '../queries/studioCosts';
import type { Command, Game, LiveGame } from '../types/index';

const AU = BALANCE.automation;
const DAY = BALANCE.time.ticksPerDay;

/** Runs `command` if it would be accepted, passing on its events. True when it was accepted. */
function adopt(g: Game, command: Command, ctx: TickCtx): boolean {
  const r = apply(g, command);
  if (!r.ok) return false;
  for (const e of r.events) ctx.events.push(e);
  return true;
}

/** Cash an autopilot leaves alone: a day of the company's running costs, never below the floor. */
function reserve(g: Game): number {
  return Math.max(AU.reserveFloor, AU.reserveHours * (g.world.energy.last.bill + automationFee(g.world)));
}

const spare = (g: Game): number => g.world.cash - reserve(g);

/**
 * Self-healing: repairs failed servers, services worn racks and worn sites, one at a time and only
 * while each fits in the spare cash: Repair all / Service all would spend straight through the reserve.
 */
function selfHealing(g: Game, ctx: TickCtx): void {
  const w = g.world;
  for (const f of failedServers(g)) if (spare(g) >= repairCostOf(f.kind, derive(g).mods)) adopt(g, { t: 'server.repair', rack: f.rackId, slot: f.slot }, ctx);
  for (const rack of wornRacks(g)) if (spare(g) >= serviceRackCost(g, rack.id)) adopt(g, { t: 'rack.service', rack: rack.id }, ctx);
  for (const site of [...w.sites]) {
    const service: Command = { t: 'site.service', site: site.id };
    if (site.health >= AU.siteServiceAt || check(g, service) || spare(g) < siteServiceCost(site)) continue;
    adopt(g, service, ctx);
  }
}

/** Compute a game is short of at its evening crowd, with a little headroom. */
function shortfall(g: Game, game: LiveGame, m: Mods): number {
  return gameDemand(game, BALANCE.studio.live.eveningFrom) * AU.headroom - gameCapacity(g, game, m);
}

/** Auto-scaling: points every site at the game most short of servers; on the Grow course, adds modules. */
function autoScaling(g: Game, m: Mods, ctx: TickCtx): void {
  const w = g.world;
  if (!w.sites.length) return;
  for (const site of [...w.sites]) {
    const games = w.studio.games;
    const short = new Map(games.map((x) => [x.id, shortfall(g, x, m)]));
    const gap = (x: LiveGame): number => short.get(x.id) ?? 0;
    // The legacy loop walks a snapshot of the sites: after it re-hosts a site, the hosted game below is still
    // the one it was read from, so the host is read once here to keep the same decision.
    const hostBefore = site.host;
    const current = games.find((x) => x.id === hostBefore);
    const want = [...games].sort((a, b) => gap(b) - gap(a))[0];
    if (want && (!current || gap(current) < 0) && gap(want) > 0 && hostBefore !== want.id) adopt(g, { t: 'site.host', site: site.id, game: want.id }, ctx);
    const hosted = w.studio.games.find((x) => x.id === hostBefore);
    const expand: Command = { t: 'site.expand', site: site.id };
    if (w.company.course === 'grow' && hosted && shortfall(g, hosted, m) > 0 && !check(g, expand) && spare(g) > AU.spendShare * moduleCost(site)) adopt(g, expand, ctx);
  }
}

/** The contract racks could give up this cluster and still cover every accepted contract's need. */
function freeForDev(g: Game, c: Cluster, m: Mods): boolean {
  const need = g.world.contracts.active.reduce((a, x) => a + contractNeed(x, g.world.tick), 0);
  return onlineCompute(g, m) - rawClusterCompute(g, c, m) >= need;
}

/** Release Pipeline: refreshes fading games with content on a free cluster; ships when polished. */
function releasePipeline(g: Game, m: Mods, ctx: TickCtx): void {
  const w = g.world;
  for (const game of [...w.studio.games]) {
    if (w.studio.projects.some((p) => p.gameId === game.id)) continue;
    const kind = game.freshness < AU.fadeAt && game.dlcs < AU.maxDlcs ? 'dlc' : game.sentiment < AU.patchBelow && game.updates < AU.maxUpdates ? 'update' : null;
    if (!kind) continue;
    const start: Command = { t: 'content.start', game: game.id, kind };
    if (check(g, start) || spare(g) < AU.spendShare * contentSpec(game, kind).cost) continue;
    if (adopt(g, start, ctx)) break; // one new project a tick
  }
  // A project with no cluster gets the biggest idle one the contracts can spare.
  const clustersNow = derive(g).clusters;
  const taskOf = (c: Cluster) => w.entities[c.id]?.task ?? null;
  for (const p of w.studio.projects) {
    if (clustersNow.some((c) => { const t = taskOf(c); return t?.kind === 'dev' && t.id === p.id; })) continue;
    const idle = clustersNow.filter((c) => taskOf(c) === null && freeForDev(g, c, m)).sort((a, b) => rawClusterCompute(g, b, m) - rawClusterCompute(g, a, m))[0];
    if (idle && adopt(g, { t: 'cluster.task', rack: idle.id, task: { kind: 'dev', id: p.id } }, ctx)) break;
  }
  for (const p of [...w.studio.projects]) if (progressOf(p) >= AU.releaseAt) adopt(g, { t: 'project.release', project: p.id }, ctx);
}

/** Live-ops Director: events on healthy games (holidays first), and a teaser close to a launch. */
function liveOpsDirector(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const holiday = holidayAt(w.tick) !== null || nextHoliday(w.tick).startsAt - w.tick <= BALANCE.calendar.warnDays * DAY;
  for (const game of [...w.studio.games]) {
    const start: Command = { t: 'event.start', game: game.id };
    if (game.served < 1 || game.sentiment < AU.eventMinRating || check(g, start)) continue;
    if (!holiday && game.freshness >= AU.eventFreshBelow) continue;
    if (spare(g) < AU.spendShare * eventCost(game)) continue;
    adopt(g, start, ctx);
  }
  for (const p of [...w.studio.projects]) {
    const teaser: Command = { t: 'project.market', project: p.id, campaign: 'teaser' };
    if (p.kind !== 'game' || progressOf(p) < AU.marketFrom || check(g, teaser)) continue;
    const q = expectedQuality(w, { ...p, work: Math.max(p.work, p.need) }, derive(g).mods);
    if (expectedBar(hypeAfter(p.hype, 'teaser')) > q - AU.hypeMargin || spare(g) < AU.spendShare * campaignCost(p.size, 'teaser')) continue;
    adopt(g, teaser, ctx);
  }
}

/** Timers step, after the Maintenance Crew: the fee, then each autopilot that runs. */
export function stepAutomation(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const fee = automationFee(w);
  if (fee <= 0) return;
  w.cash -= fee;
  if (w.status !== 'running') return;
  const on = (id: AutopilotId): boolean => autopilotOn(w, id);
  if (on('autoOps')) selfHealing(g, ctx);
  if (on('autoScale')) autoScaling(g, ctx.mods, ctx);
  if (on('autoStudio')) releasePipeline(g, ctx.mods, ctx);
  if (on('autoLiveOps')) liveOpsDirector(g, ctx);
}
