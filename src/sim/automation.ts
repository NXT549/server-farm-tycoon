// v2.0 autopilots (DESIGN §25.6): jobs the player has done by hand many times, which the company now
// does by itself each tick. They run in the timers step after the Maintenance Crew (decision TK1)
// and act through the same pure actions the player uses, so they follow every rule a player does.
import { contentSpec, expandSite, expandSiteError, failedServers, marketProject, marketProjectError, releaseProject, repairCost, repairServer, serviceRack, serviceRackCost, serviceSite, serviceSiteError, setClusterTask, setSiteHost, startContent, startContentError, startEvent, startEventError, wornRacks, type ActionResult } from '../actions';
import { BALANCE } from '../balance';
import { AUTOPILOT_IDS, type AutopilotId, type GameState, type LiveGame } from '../state';
import { holidayAt, nextHoliday } from './calendar';
import { effectiveTier, type Mods } from './modifiers';
import { contractNeed, onlineCompute } from './contracts';
import { clusterTask, clusters, rawClusterCompute, type Cluster } from './network';
import { techReady } from './progression';
import { moduleCost, siteServiceCost } from './sites';
import { campaignCost, eventCost, expectedBar, expectedQuality, gameCapacity, gameDemand, hypeAfter, progressOf } from './studio';
import type { TickCtx } from './tick';

const AU = BALANCE.automation;

/** An autopilot runs once learned and switched on (in Autonomy they are always on, DESIGN §25.6). */
export function autopilotOn(s: GameState, id: AutopilotId): boolean {
  return techReady(s, id) && (s.company.autopilots[id] || effectiveTier(s) >= AU.alwaysOnEra);
}

export function autopilotsOn(s: GameState): number {
  return AUTOPILOT_IDS.filter((id) => autopilotOn(s, id)).length;
}

/** $ an hour for every autopilot that runs: the people and software behind it. */
export function automationFee(s: GameState): number {
  return autopilotsOn(s) * AU.feePerTick;
}

/**
 * Takes an action's result into the draft (actions never mutate; the draft is ours to replace), and
 * passes on what the action would have told the player: a launch, an event starting.
 */
function adopt(d: GameState, r: ActionResult, ctx: TickCtx): boolean {
  if (!r.ok) return false;
  Object.assign(d, r.state);
  if (r.notice) ctx.events.push({ type: 'toast', level: 'info', text: r.notice });
  if (r.warning) ctx.events.push({ type: 'toast', level: 'warn', text: r.warning });
  return true;
}

/** Cash an autopilot leaves alone: a day of the company's running costs, never below the floor. */
function reserve(d: GameState): number {
  return Math.max(AU.reserveFloor, AU.reserveHours * (d.energy.lastBill + automationFee(d)));
}

const spare = (d: GameState) => d.cash - reserve(d);

/**
 * 🩺 Self-healing: repairs failed servers, services worn racks and worn sites, one at a time and only
 * while each fits in the spare cash: Repair all / Service all would spend straight through the reserve.
 */
function selfHealing(d: GameState, ctx: TickCtx): void {
  for (const f of failedServers(d)) if (spare(d) >= repairCost(d, f.kind)) adopt(d, repairServer(d, f.rackId, f.slot), ctx);
  for (const rack of wornRacks(d)) if (spare(d) >= serviceRackCost(d, rack.id)) adopt(d, serviceRack(d, rack.id), ctx);
  for (const site of [...d.sites]) {
    if (site.health >= AU.siteServiceAt || serviceSiteError(d, site.id) || spare(d) < siteServiceCost(site)) continue;
    adopt(d, serviceSite(d, site.id), ctx);
  }
}

/** Compute a game is short of at its evening crowd, with a little headroom. */
function shortfall(d: GameState, g: LiveGame, m: Mods, all: Cluster[]): number {
  return gameDemand(g, BALANCE.studio.live.eveningFrom) * AU.headroom - gameCapacity(d, g, m, all);
}

/** 📈 Auto-scaling: points every site at the game most short of servers; on the Grow course, adds modules. */
function autoScaling(d: GameState, m: Mods, ctx: TickCtx): void {
  if (!d.sites.length) return;
  // Sites never change HQ's clusters, so one walk of the cable graph serves the whole pass.
  const all = clusters(d);
  for (const site of [...d.sites]) {
    const short = new Map(d.studio.games.map((g) => [g.id, shortfall(d, g, m, all)]));
    const gap = (g: LiveGame) => short.get(g.id) ?? 0;
    const current = d.studio.games.find((g) => g.id === site.host);
    const want = [...d.studio.games].sort((a, b) => gap(b) - gap(a))[0];
    if (want && (!current || gap(current) < 0) && gap(want) > 0 && site.host !== want.id) adopt(d, setSiteHost(d, site.id, want.id), ctx);
    const hosted = d.studio.games.find((g) => g.id === site.host);
    if (d.company.course === 'grow' && hosted && shortfall(d, hosted, m, all) > 0 && !expandSiteError(d, site.id) && spare(d) > AU.spendShare * moduleCost(site)) adopt(d, expandSite(d, site.id), ctx);
  }
}

/** The contract racks could give up this cluster and still cover every accepted contract's need. */
function freeForDev(d: GameState, c: Cluster, m: Mods): boolean {
  const need = d.contracts.reduce((a, x) => a + contractNeed(x, d.tick), 0);
  return onlineCompute(d, m) - rawClusterCompute(d, c, m) >= need;
}

/** 🚚 Release Pipeline: refreshes fading games with content on a free cluster; ships when polished. */
function releasePipeline(d: GameState, m: Mods, ctx: TickCtx): void {
  for (const g of [...d.studio.games]) {
    if (d.studio.projects.some((p) => p.gameId === g.id)) continue;
    const kind = g.freshness < AU.fadeAt && g.dlcs < AU.maxDlcs ? 'dlc' : g.sentiment < AU.patchBelow && g.updates < AU.maxUpdates ? 'update' : null;
    if (!kind || startContentError(d, g.id, kind) || spare(d) < AU.spendShare * contentSpec(g, kind).cost) continue;
    if (adopt(d, startContent(d, g.id, kind), ctx)) break; // one new project a tick
  }
  // A project with no cluster gets the biggest idle one the contracts can spare.
  const all = clusters(d);
  for (const p of d.studio.projects) {
    if (all.some((c) => { const t = clusterTask(d, c); return t?.kind === 'dev' && t.id === p.id; })) continue;
    const idle = all.filter((c) => clusterTask(d, c) === null && freeForDev(d, c, m)).sort((a, b) => rawClusterCompute(d, b, m) - rawClusterCompute(d, a, m))[0];
    if (idle && adopt(d, setClusterTask(d, idle.id, { kind: 'dev', id: p.id }), ctx)) break;
  }
  for (const p of [...d.studio.projects]) if (progressOf(p) >= AU.releaseAt) adopt(d, releaseProject(d, p.id), ctx);
}

/** 🎉 Live-ops Director: events on healthy games (holidays first), and a teaser close to a launch. */
function liveOpsDirector(d: GameState, ctx: TickCtx): void {
  const holiday = holidayAt(d.tick) !== null || nextHoliday(d.tick).startsAt - d.tick <= BALANCE.calendar.warnDays * BALANCE.time.ticksPerDay;
  for (const g of [...d.studio.games]) {
    if (g.served < 1 || g.sentiment < AU.eventMinRating || startEventError(d, g.id)) continue;
    if (!holiday && g.freshness >= AU.eventFreshBelow) continue;
    if (spare(d) < AU.spendShare * eventCost(g)) continue;
    adopt(d, startEvent(d, g.id), ctx);
  }
  for (const p of [...d.studio.projects]) {
    if (p.kind !== 'game' || progressOf(p) < AU.marketFrom || marketProjectError(d, p.id, 'teaser')) continue;
    const q = expectedQuality(d, { ...p, work: Math.max(p.work, p.need) });
    if (expectedBar(hypeAfter(p.hype, 'teaser')) > q - AU.hypeMargin || spare(d) < AU.spendShare * campaignCost(p.size, 'teaser')) continue;
    adopt(d, marketProject(d, p.id, 'teaser'), ctx);
  }
}

/** Timers step, after the Maintenance Crew: the fee, then each autopilot that runs. */
export function stepAutomation(d: GameState, ctx: TickCtx): void {
  const fee = automationFee(d);
  if (fee <= 0) return;
  d.cash -= fee;
  if (d.flags.gameOver || d.flags.betweenRuns) return;
  if (autopilotOn(d, 'autoOps')) selfHealing(d, ctx);
  if (autopilotOn(d, 'autoScale')) autoScaling(d, ctx.mods, ctx);
  if (autopilotOn(d, 'autoStudio')) releasePipeline(d, ctx.mods, ctx);
  if (autopilotOn(d, 'autoLiveOps')) liveOpsDirector(d, ctx);
}
