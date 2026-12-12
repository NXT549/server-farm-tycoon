// Power, read-only (spec §6.1): what the room draws and what it can take. Ported from src/sim/power.ts.
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import type { Entity, Game, Server } from '../types/index';
import { entityWatts, placedStats } from './stats';

/** A server's watts in its rack (the rack's parts apply). */
export function serverWatts(server: Server, rack: Pick<Entity, 'build' | 'tuned'>, m: Mods): number {
  return placedStats(server.kind, rack, m).watts;
}

/** Online and restarting servers draw power; restarting ones reserve their watts (decision P1). */
export function serverDraws(server: Server): boolean {
  return server.status === 'online' || server.status === 'restarting';
}

/** The era's mains feed plus perks, PDUs and Substations. */
export function capacityOf(g: Game, m: Mods = derive(g).mods): number {
  let capacity = m.mainsW;
  for (const e of derive(g).entities) capacity += BALANCE.entities[e.kind].capacityW;
  return capacity;
}

/** Watts reaching servers (online and restarting). */
export function serverDrawOf(g: Game, m: Mods = derive(g).mods): number {
  let draw = 0;
  for (const { server, rack } of derive(g).servers) if (serverDraws(server)) draw += serverWatts(server, rack, m);
  return draw;
}

/** Everything drawing: cooling, UPS and firewalls, then servers. */
export function drawOf(g: Game, m: Mods = derive(g).mods): number {
  let draw = 0;
  for (const e of derive(g).entities) draw += entityWatts(e.kind);
  return draw + serverDrawOf(g, m);
}

/**
 * Power Usage Effectiveness = total draw / server draw. 1 means every watt reaches a server; cooling,
 * Firewalls and the UPS push it up. Null when no server draws power.
 */
export function pue(g: Game, m: Mods = derive(g).mods): number | null {
  const it = serverDrawOf(g, m);
  return it > 0 ? drawOf(g, m) / it : null;
}
