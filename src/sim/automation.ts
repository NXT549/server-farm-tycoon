// v2.0 autopilots (DESIGN §25.6): jobs the player has done by hand many times, which the company now
// does by itself each tick. They run in the timers step after the Maintenance Crew (decision TK1)
// and act through the same pure actions the player uses, so they follow every rule a player does.
import { expandSite, expandSiteError, marketProject, marketProjectError, releaseProject, repairAll, serviceAll, serviceSite, serviceSiteError, setClusterTask, setSiteHost, startContent, startContentError, startEvent, startEventError, type ActionResult } from '../actions';
import { BALANCE } from '../balance';
import { AUTOPILOT_IDS, type AutopilotId, type GameState, type LiveGame } from '../state';
import { holidayAt, nextHoliday } from './calendar';
import { effectiveTier, type Mods } from './modifiers';
import { clusterTask, clusters, rawClusterCompute } from './network';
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

/** Takes an action's result into the draft (actions never mutate; the draft is ours to replace). */
function adopt(d: GameState, r: ActionResult): boolean {
  if (!r.ok) return false;
  Object.assign(d, r.state);
  return true;
}

/** Cash an autopilot leaves alone: a day of the company's running costs, never below the floor. */
function reserve(d: GameState): number {
  return Math.max(AU.reserveFloor, AU.reserveHours * (d.energy.lastBill + automationFee(d)));
}

const spare = (d: GameState) => d.cash - reserve(d);

/** 🩺 Self-healing: repairs failed servers, services worn racks and worn sites. */
function selfHealing(d: GameState): void {
  if (spare(d) > 0) adopt(d, repairAll(d));
  if (spare(d) > 0) adopt(d, serviceAll(d));
  for (const site of [...d.sites]) {
    if (site.health >= AU.siteServiceAt || serviceSiteError(d, site.id) || spare(d) < siteServiceCost(site)) continue;
    adopt(d, serviceSite(d, site.id));
  }
}

/** Compute a game is short of at its evening crowd, with a little headroom. */
function shortfall(d: GameState, g: LiveGame, m: Mods): number {
  return gameDemand(g, BALANCE.studio.live.eveningFrom) * AU.headroom - gameCapacity(d, g, m);
}

/** 📈 Auto-scaling: points every site at the game most short of servers; on the Grow course, adds modules. */
function autoScaling(d: GameState, m: Mods): void {
  for (const site of [...d.sites]) {
    const current = d.studio.games.find((g) => g.id === site.host);
    const want = [...d.studio.games].sort((a, b) => shortfall(d, b, m) - shortfall(d, a, m))[0];
    if (want && (!current || shortfall(d, current, m) < 0) && shortfall(d, want, m) > 0 && site.host !== want.id) adopt(d, setSiteHost(d, site.id, want.id));
    const hosted = d.studio.games.find((g) => g.id === site.host);
    if (d.company.course === 'grow' && hosted && shortfall(d, hosted, m) > 0 && !expandSiteError(d, site.id) && spare(d) > AU.spendShare * moduleCost(site)) adopt(d, expandSite(d, site.id));
  }
}

/** 🚚 Release Pipeline: refreshes fading games with content on a free cluster; ships when polished. */
function releasePipeline(d: GameState): void {
  for (const g of [...d.studio.games]) {
    if (d.studio.projects.some((p) => p.gameId === g.id)) continue;
    const kind = g.freshness < AU.fadeAt && g.dlcs < AU.maxDlcs ? 'dlc' : g.sentiment < AU.patchBelow && g.updates < AU.maxUpdates ? 'update' : null;
    if (!kind || startContentError(d, g.id, kind)) continue;
    if (adopt(d, startContent(d, g.id, kind))) break; // one new project a tick
  }
  // A project with no cluster gets the biggest idle one.
  const all = clusters(d);
  for (const p of d.studio.projects) {
    if (all.some((c) => { const t = clusterTask(d, c); return t?.kind === 'dev' && t.id === p.id; })) continue;
    const idle = all.filter((c) => clusterTask(d, c) === null).sort((a, b) => rawClusterCompute(d, b) - rawClusterCompute(d, a))[0];
    if (idle && adopt(d, setClusterTask(d, idle.id, { kind: 'dev', id: p.id }))) break;
  }
  for (const p of [...d.studio.projects]) if (progressOf(p) >= AU.releaseAt) adopt(d, releaseProject(d, p.id));
}

/** 🎉 Live-ops Director: events on healthy games (holidays first), and a teaser close to a launch. */
function liveOpsDirector(d: GameState): void {
  const holiday = holidayAt(d.tick) !== null || nextHoliday(d.tick).startsAt - d.tick <= BALANCE.calendar.warnDays * BALANCE.time.ticksPerDay;
  for (const g of [...d.studio.games]) {
    if (g.served < 1 || g.sentiment < AU.eventMinRating || startEventError(d, g.id)) continue;
    if (!holiday && g.freshness >= AU.eventFreshBelow) continue;
    if (spare(d) < AU.spendShare * eventCost(g)) continue;
    adopt(d, startEvent(d, g.id));
  }
  for (const p of [...d.studio.projects]) {
    if (p.kind !== 'game' || progressOf(p) < AU.marketFrom || marketProjectError(d, p.id, 'teaser')) continue;
    const q = expectedQuality(d, { ...p, work: Math.max(p.work, p.need) });
    if (expectedBar(hypeAfter(p.hype, 'teaser')) > q - AU.hypeMargin || spare(d) < AU.spendShare * campaignCost(p.size, 'teaser')) continue;
    adopt(d, marketProject(d, p.id, 'teaser'));
  }
}

/** Timers step, after the Maintenance Crew: the fee, then each autopilot that runs. */
export function stepAutomation(d: GameState, ctx: TickCtx): void {
  const fee = automationFee(d);
  if (fee <= 0) return;
  d.cash -= fee;
  if (d.flags.gameOver || d.flags.betweenRuns) return;
  if (autopilotOn(d, 'autoOps')) selfHealing(d);
  if (autopilotOn(d, 'autoScale')) autoScaling(d, ctx.mods);
  if (autopilotOn(d, 'autoStudio')) releasePipeline(d);
  if (autopilotOn(d, 'autoLiveOps')) liveOpsDirector(d);
}
