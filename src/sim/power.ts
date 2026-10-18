// §6.1 Power: draw vs capacity, newest-first tripping, lowest-id-first recovery with a restart delay.
import { BALANCE } from '../balance';
import { allServers, type GameState, type Server } from '../state';
import { entityWatts, mods, serverStats, type Mods } from './modifiers';
import type { TickCtx } from './tick';

export function serverWatts(s: GameState, server: Server, m: Mods = mods(s)): number {
  return serverStats(s, server.kind, m).watts;
}

/** Online and restarting servers draw power; restarting ones reserve their watts (decision P1). */
export function serverDraws(server: Server): boolean {
  return server.status === 'online' || server.status === 'restarting';
}

export function capacityOf(s: GameState, m: Mods = mods(s)): number {
  let capacity = m.mainsW;
  for (const e of s.entities) capacity += BALANCE.entities[e.kind].capacityW;
  return capacity;
}

export function drawOf(s: GameState, m: Mods = mods(s)): number {
  let draw = 0;
  for (const e of s.entities) draw += entityWatts(e.kind); // cooling and UPS; racks/PDUs are 0
  for (const { server } of allServers(s)) if (serverDraws(server)) draw += serverWatts(s, server, m);
  return draw;
}

/** Watts reaching servers (online and restarting). */
export function serverDrawOf(s: GameState, m: Mods = mods(s)): number {
  let draw = 0;
  for (const { server } of allServers(s)) if (serverDraws(server)) draw += serverWatts(s, server, m);
  return draw;
}

/**
 * Power Usage Effectiveness = total draw / server draw (DESIGN §16.2). 1 means every watt reaches a
 * server; cooling, Firewalls and the UPS push it up. Null when no server draws power.
 */
export function pue(s: GameState, m: Mods = mods(s)): number | null {
  const it = serverDrawOf(s, m);
  return it > 0 ? drawOf(s, m) / it : null;
}

/** Refreshes the displayed power numbers after an action, without tripping anything. */
export function syncPower(d: GameState): void {
  const m = mods(d);
  d.power.draw = drawOf(d, m);
  d.power.capacity = capacityOf(d, m);
  d.power.overloaded = d.power.draw > d.power.capacity;
}

export function stepPower(d: GameState, ctx: TickCtx): void {
  const m = ctx.mods;
  const capacity = capacityOf(d, m);
  let draw = drawOf(d, m);
  const overloaded = draw > capacity;

  if (overloaded) {
    // Trip servers newest first until draw fits. Cooling and UPS never trip (decision P2).
    const drawing = allServers(d)
      .filter((p) => serverDraws(p.server))
      .sort((a, b) => b.server.id - a.server.id);
    for (const { server } of drawing) {
      if (draw <= capacity) break;
      draw -= serverWatts(d, server, m);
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
    const w = serverWatts(d, server, m);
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
