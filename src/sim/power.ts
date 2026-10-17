// §6.1 Power: draw vs capacity, newest-first tripping, lowest-id-first recovery with a restart delay.
import { BALANCE } from '../balance';
import { allServers, type GameState, type Server } from '../state';
import type { TickCtx } from './tick';

export function serverWatts(server: Server): number {
  return BALANCE.servers[server.kind].watts;
}

/** Online and restarting servers draw power; restarting ones reserve their watts (decision P1). */
export function serverDraws(server: Server): boolean {
  return server.status === 'online' || server.status === 'restarting';
}

export function capacityOf(s: GameState): number {
  let capacity = BALANCE.start.mainsW;
  for (const e of s.entities) capacity += BALANCE.entities[e.kind].capacityW;
  return capacity;
}

export function drawOf(s: GameState): number {
  let draw = 0;
  for (const e of s.entities) draw += BALANCE.entities[e.kind].watts; // cooling and UPS; racks/PDUs are 0
  for (const { server } of allServers(s)) if (serverDraws(server)) draw += serverWatts(server);
  return draw;
}

/** Refreshes the displayed power numbers after an action, without tripping anything. */
export function syncPower(d: GameState): void {
  d.power.draw = drawOf(d);
  d.power.capacity = capacityOf(d);
  d.power.overloaded = d.power.draw > d.power.capacity;
}

export function stepPower(d: GameState, ctx: TickCtx): void {
  const capacity = capacityOf(d);
  let draw = drawOf(d);
  const overloaded = draw > capacity;

  if (overloaded) {
    // Trip servers newest first until draw fits. Cooling and UPS never trip (decision P2).
    const drawing = allServers(d)
      .filter((p) => serverDraws(p.server))
      .sort((a, b) => b.server.id - a.server.id);
    for (const { server } of drawing) {
      if (draw <= capacity) break;
      draw -= serverWatts(server);
      server.status = 'tripped';
      server.timer = 0;
    }
  }

  // Recovery: tripped servers restart lowest id first when their watts fit; the restart
  // reserves power so several servers can't restart into an overload together.
  const tripped = allServers(d)
    .filter((p) => p.server.status === 'tripped')
    .sort((a, b) => a.server.id - b.server.id);
  for (const { server } of tripped) {
    const w = serverWatts(server);
    if (draw + w > capacity) continue;
    server.status = 'restarting';
    server.timer = BALANCE.power.restartDelay;
    draw += w;
  }

  d.power.draw = draw;
  d.power.capacity = capacity;
  d.power.overloaded = overloaded;
  if (overloaded && d.tick - d.power.lastOverloadToastTick >= BALANCE.power.overloadToastEvery) {
    ctx.events.push({ type: 'toast', level: 'bad', text: 'Power overload: servers tripped' });
    d.power.lastOverloadToastTick = d.tick;
  }
}
