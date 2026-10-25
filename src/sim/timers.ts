// All countdowns tick here, after stats and before events (decision T1, DESIGN §4.0):
// a status or effect with timer N stays in force for exactly N ticks.
import { allServers, type GameState } from '../state';
import { stepDdosTimer } from './ddos';
import { stepSiteWear } from './sites';
import { stepAutomation } from './automation';
import { BALANCE } from '../balance';
import { placedStats, repairCostOf, serviceCostOf } from './modifiers';
import type { TickCtx } from './tick';

export function stepTimers(d: GameState, ctx: TickCtx): void {
  for (const ev of d.events.active) ev.ticksLeft -= 1;
  d.events.active = d.events.active.filter((ev) => ev.ticksLeft > 0);
  for (const c of d.contracts) if (c.spikeTicks > 0) c.spikeTicks -= 1;
  if (d.power.fuseTicks > 0) d.power.fuseTicks -= 1; // v2.0 the Basement's fuse (DESIGN §25.4)
  stepSiteWear(d); // v2.0 remote sites wear with their climate (DESIGN §25.5)
  stepDdosTimer(d, ctx);

  for (const { server, rack } of allServers(d)) {
    if (server.status === 'restarting') {
      server.timer -= 1;
      if (server.timer <= 0) {
        server.status = 'online';
        server.timer = 0;
      }
    } else if (server.status === 'repairing') {
      server.timer -= 1;
      if (server.timer <= 0) {
        // A repair replaces the worn parts (DESIGN §18.2).
        server.wear = 0;
        // Back online if the watts fit now; otherwise tripped and normal recovery takes over.
        const w = placedStats(d, server.kind, rack, ctx.mods).watts;
        server.timer = 0;
        if (d.power.draw + w <= d.power.capacity) {
          server.status = 'online';
          d.power.draw += w;
        } else {
          server.status = 'tripped';
        }
      }
    }
  }
  autoRepair(d, ctx);
  stepAutomation(d, ctx); // v2.0 autopilots, after the Maintenance Crew (DESIGN §25.6, decision TK1)
}

/**
 * Maintenance Crew (decision ST2): failed servers start repairing on their own, lowest id first,
 * while cash covers the repair (never below $0). After the countdown above, so a repair started
 * here lasts exactly its N ticks like one the player starts (T1).
 */
function autoRepair(d: GameState, ctx: TickCtx): void {
  if (!ctx.mods.autoRepair) return;
  const failed = allServers(d)
    .filter((p) => p.server.status === 'failed')
    .sort((a, b) => a.server.id - b.server.id);
  for (const { server } of failed) {
    const cost = repairCostOf(d, server.kind, ctx.mods);
    if (d.cash < cost) break;
    d.cash -= cost;
    server.status = 'repairing';
    server.timer = ctx.mods.repairTicks;
    d.exp.fixes += 1; // v2.0 experience (DESIGN §25.2)
  }
  // v0.6: the crew also services worn servers, most worn first, while cash covers it (DESIGN §18.2).
  const worn = allServers(d)
    .filter((p) => p.server.status !== 'failed' && p.server.status !== 'repairing' && p.server.wear >= BALANCE.wear.failFrom)
    .sort((a, b) => b.server.wear - a.server.wear || a.server.id - b.server.id);
  for (const { server } of worn) {
    const cost = serviceCostOf(d, server.kind, server.wear, ctx.mods);
    if (d.cash < cost) break;
    d.cash -= cost;
    server.wear = 0;
    d.meta.serviced += 1;
    d.exp.fixes += 1;
  }
}
