// Tick step 7, timers (decision T1): every countdown ticks here, after stats and before events, so a
// status or effect with timer N is in force for exactly N ticks. In order: random events and traffic
// spikes, the fuse, Research's all-nighter, a project on the globe, tune-ups, site wear, the DDoS attack, restarting and repairing servers, then the
// Maintenance Crew (ST2), then the autopilots (TK1). Ported from src/sim/timers.ts and
// src/sim/sites.ts (stepSiteWear).
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import { addExp } from '../ops/exp';
import type { System, TickCtx } from '../pipeline';
import { stepAutomation } from './automation';
import { repairCostOf, serviceCostOf } from '../queries/prices';
import { siteWearMult } from '../queries/sites';
import { placedStats } from '../queries/stats';
import type { Game } from '../types/index';
import { stepDdosTimer } from './ddos';

const SI = BALANCE.sites;

/** Sites wear with their climate; a game that is gone frees its site. */
function stepSiteWear(g: Game): void {
  const w = g.world;
  for (const site of w.sites) {
    site.health = Math.max(0, site.health - SI.wearPerTick * siteWearMult(site.location));
    if (site.host !== null && !w.studio.games.some((x) => x.id === site.host)) site.host = null;
  }
}

/**
 * The Maintenance Crew: failed servers start repairing on their own, lowest id first, while cash
 * covers it (never below $0); then worn servers are serviced, most worn first. After the countdowns,
 * so a repair started here lasts exactly its N ticks like one the player starts.
 */
function maintenanceCrew(g: Game, ctx: TickCtx): void {
  if (!ctx.mods.autoRepair) return;
  const w = g.world;
  const servers = derive(g).servers;
  const failed = servers.filter((p) => p.server.status === 'failed').sort((a, b) => a.server.id - b.server.id);
  for (const { server } of failed) {
    const cost = repairCostOf(server.kind, ctx.mods);
    if (w.cash < cost) break;
    w.cash -= cost;
    server.status = 'repairing';
    server.timer = ctx.mods.repairTicks;
    addExp(w, 'fixes', 1);
  }
  const worn = servers
    .filter((p) => p.server.status !== 'failed' && p.server.status !== 'repairing' && p.server.wear >= BALANCE.wear.failFrom)
    .sort((a, b) => b.server.wear - a.server.wear || a.server.id - b.server.id);
  for (const { server } of worn) {
    const cost = serviceCostOf(server.kind, server.wear, ctx.mods);
    if (w.cash < cost) break;
    w.cash -= cost;
    server.wear = 0;
    g.profile.serviced += 1;
    addExp(w, 'fixes', 1);
  }
}

export const timers: System = {
  name: 'timers',
  step(g, ctx) {
    const w = g.world;
    for (const ev of w.events.active) ev.ticksLeft -= 1;
    w.events.active = w.events.active.filter((ev) => ev.ticksLeft > 0);
    for (const c of w.contracts.active) if (c.spikeTicks > 0) c.spikeTicks -= 1;
    if (w.power.fuseTicks > 0) w.power.fuseTicks -= 1;
    if (w.research.boostTicks > 0) w.research.boostTicks -= 1; // the all-nighter (M94, TK2)
    // A project on the globe builds (M96): when its hours are done it is built, and its reach counts.
    const project = w.infra.building;
    if (project) {
      project.ticksLeft -= 1;
      if (project.ticksLeft <= 0) {
        w.infra.built.push(project.id);
        w.infra.building = null;
        ctx.events.push({ t: 'infra.done', id: project.id });
      }
    }
    // Tune-ups wear off (M95): a holder's compute bonus lasts its hours.
    for (const e of derive(g).holders) {
      if (!e.tuned) continue;
      e.tuned.ticks -= 1;
      if (e.tuned.ticks <= 0) delete e.tuned;
    }
    stepSiteWear(g);
    stepDdosTimer(g, ctx);

    for (const { server, rack } of derive(g).servers) {
      if (server.status === 'restarting') {
        server.timer -= 1;
        if (server.timer <= 0) {
          server.status = 'online';
          server.timer = 0;
        }
      } else if (server.status === 'repairing') {
        server.timer -= 1;
        if (server.timer <= 0) {
          // A repair replaces the worn parts; back online if its watts fit now, otherwise tripped
          // and normal recovery takes over.
          server.wear = 0;
          const watts = placedStats(server.kind, rack, ctx.mods).watts;
          server.timer = 0;
          if (w.power.draw + watts <= w.power.capacity) {
            server.status = 'online';
            w.power.draw += watts;
          } else {
            server.status = 'tripped';
          }
        }
      }
    }
    maintenanceCrew(g, ctx);
    stepAutomation(g, ctx);
  },
};
