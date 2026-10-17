// All countdowns tick here, after stats and before events (decision T1, DESIGN §4.0):
// a status or effect with timer N stays in force for exactly N ticks.
import { allServers, type GameState } from '../state';
import type { TickCtx } from './tick';

export function stepTimers(d: GameState, _ctx: TickCtx): void {
  for (const { server } of allServers(d)) {
    if (server.status === 'restarting') {
      server.timer -= 1;
      if (server.timer <= 0) {
        server.status = 'online';
        server.timer = 0;
      }
    }
  }
}
