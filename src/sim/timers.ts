// All countdowns tick here, after stats and before events (decision T1, DESIGN §4.0):
// a status or effect with timer N stays in force for exactly N ticks.
import { allServers, type GameState } from '../state';
import { stepDdosTimer } from './ddos';
import { placedStats } from './modifiers';
import type { TickCtx } from './tick';

export function stepTimers(d: GameState, ctx: TickCtx): void {
  for (const ev of d.events.active) ev.ticksLeft -= 1;
  d.events.active = d.events.active.filter((ev) => ev.ticksLeft > 0);
  for (const c of d.contracts) if (c.spikeTicks > 0) c.spikeTicks -= 1;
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
}
