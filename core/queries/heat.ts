// Heat, read-only (spec §6.2): what each tile produces and how much cooling reaches it. Ported from
// src/sim/heat.ts. The arithmetic order is kept exactly: temperatures must match the legacy game to
// the last bit, tick after tick.
import { BALANCE, type EntityKind } from '../../content/index';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import type { Game, World } from '../types/index';
import { placedStats, rackRole } from './stats';

export function heatwaveActive(w: World): boolean {
  return w.events.active.some((e) => e.kind === 'heatwave');
}

export function coolingOf(kind: EntityKind, m: Mods): number {
  return BALANCE.entities[kind].cooling * m.coolingMult;
}

/** Heat produced on each floor tile by online servers (× heatwave, × the rack's role), row-major. */
export function heatGrid(g: Game, m: Mods = derive(g).mods): number[] {
  const { cols, rows } = g.world.room;
  const grid = new Array<number>(cols * rows).fill(0);
  const mult = heatwaveActive(g.world) ? BALANCE.events.heatwave.mult : 1;
  for (const e of derive(g).holders) {
    let heat = 0;
    for (const server of e.slots ?? []) if (server?.status === 'online') heat += placedStats(server.kind, e, m).heat;
    // Racks building a game run flat out (roles.dev.heatMult).
    const i = e.y * cols + e.x;
    if (heat > 0) grid[i] = (grid[i] ?? 0) + heat * mult * BALANCE.roles[rackRole(e)].heatMult;
  }
  return grid;
}

/** Cooling reaching each floor tile; units stack (Chebyshev radius). */
export function coolingGrid(g: Game, m: Mods = derive(g).mods): number[] {
  const { cols, rows } = g.world.room;
  const grid = new Array<number>(cols * rows).fill(0);
  for (const e of derive(g).entities) {
    const { radius } = BALANCE.entities[e.kind];
    const cooling = coolingOf(e.kind, m);
    if (!cooling) continue;
    for (let y = Math.max(0, e.y - radius); y <= Math.min(rows - 1, e.y + radius); y++) {
      for (let x = Math.max(0, e.x - radius); x <= Math.min(cols - 1, e.x + radius); x++) {
        const i = y * cols + x;
        grid[i] = (grid[i] ?? 0) + cooling;
      }
    }
  }
  return grid;
}

/** The temperature of the tile an entity stands on. */
export function tempAt(w: World, e: { x: number; y: number }): number {
  return w.room.temps[e.y * w.room.cols + e.x] ?? BALANCE.heat.ambient;
}

export function hottestTile(w: World): { x: number; y: number; t: number } {
  let best = { x: 0, y: 0, t: -Infinity };
  w.room.temps.forEach((t, i) => {
    if (t > best.t) best = { x: i % w.room.cols, y: Math.floor(i / w.room.cols), t };
  });
  return best;
}
