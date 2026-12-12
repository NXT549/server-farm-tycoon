// Autopilots (decisions AU1, TK1; DESIGN §25.6): jobs the player has done by hand many times, which the
// company now does by itself each tick. They run in the timers step after the Maintenance Crew and act
// through the same commands the player uses (check, then run), so they follow every rule a player does.
// Ported from src/sim/automation.ts (stepAutomation). V22 keeps Self-healing alone until scripts replace it
// (M105, DESIGN §28.3); the studio's three autopilots retired with the studio.
import { BALANCE } from '../../content/index';
import { apply, check } from '../commands/registry';
import { derive } from '../derived/index';
import type { TickCtx } from '../pipeline';
import { automationFee, autopilotOn } from '../queries/automation';
import { repairCostOf } from '../queries/prices';
import { failedServers, serviceRackCost, wornRacks } from '../queries/servers';
import { siteServiceCost } from '../queries/sites';
import type { Command, Game } from '../types/index';

const AU = BALANCE.automation;

/** Runs `command` if it would be accepted, passing on its events. True when it was accepted. */
function adopt(g: Game, command: Command, ctx: TickCtx): boolean {
  const r = apply(g, command);
  if (!r.ok) return false;
  for (const e of r.events) ctx.events.push(e);
  return true;
}

/** Cash an autopilot leaves alone: a day of the company's running costs, never below the floor. */
function reserve(g: Game): number {
  return Math.max(AU.reserveFloor, AU.reserveHours * (g.world.energy.last.bill + automationFee(g)));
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

/** Timers step, after the Maintenance Crew: the fee, then each autopilot that runs. */
export function stepAutomation(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const fee = automationFee(g, ctx.mods);
  if (fee <= 0) return;
  w.cash -= fee;
  if (w.status !== 'running') return;
  if (autopilotOn(w, 'autoOps')) selfHealing(g, ctx);
}
