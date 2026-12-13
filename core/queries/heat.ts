// Heat, read-only (spec §6.2): what each tile produces and how much cooling reaches it. Ported from
// src/sim/heat.ts. The arithmetic order is kept exactly: temperatures must match the legacy game to
// the last bit, tick after tick.
import { BALANCE, type EntityKind } from '../../content/index';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import type { Game, World } from '../types/index';
import { placedStats } from './stats';

export function heatwaveActive(w: World): boolean {
  return w.events.active.some((e) => e.kind === 'heatwave');
}

export function coolingOf(kind: EntityKind, m: Mods): number {
  return BALANCE.entities[kind].cooling * m.coolingMult;
}

/** Heat produced on each floor tile by online servers (× heatwave), row-major. */
export function heatGrid(g: Game, m: Mods = derive(g).mods): number[] {
  const { cols, rows } = g.world.room;
  const grid = new Array<number>(cols * rows).fill(0);
  const mult = heatwaveActive(g.world) ? BALANCE.events.heatwave.mult : 1;
  for (const e of derive(g).holders) {
    let heat = 0;
    for (const server of e.slots ?? []) if (server?.status === 'online') heat += placedStats(server.kind, e, m).heat;
    const i = e.y * cols + e.x;
    if (heat > 0) grid[i] = (grid[i] ?? 0) + heat * mult;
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

/**
 * How much more heat the tile an entity stands on can take before it settles at the critical line, where servers fail:
 * a tile settles at ambient + (heat − cooling) × heat.mult (decision H1), so this is the cooling reaching it, less the
 * heat made on it, plus what the air takes. The heat its neighbours pass on is left out. A running Provisioner adds a
 * server only where its heat fits (M108, decision B21): a rack's temperature now says nothing of the server about to go
 * in, and a full rack takes hours to warm up.
 */
export function heatHeadroom(g: Game, at: { x: number; y: number }, m: Mods = derive(g).mods): number {
  const mult = heatwaveActive(g.world) ? BALANCE.events.heatwave.mult : 1;
  let made = 0;
  let cooled = 0;
  for (const e of derive(g).entities) {
    if (e.x === at.x && e.y === at.y) for (const server of e.slots ?? []) if (server?.status === 'online') made += placedStats(server.kind, e, m).heat * mult;
    const cooling = coolingOf(e.kind, m);
    const { radius } = BALANCE.entities[e.kind];
    if (cooling && Math.abs(e.x - at.x) <= radius && Math.abs(e.y - at.y) <= radius) cooled += cooling;
  }
  return cooled - made + (BALANCE.heat.crit - m.ambient) / BALANCE.heat.mult;
}

export function hottestTile(w: World): { x: number; y: number; t: number } {
  let best = { x: 0, y: 0, t: -Infinity };
  w.room.temps.forEach((t, i) => {
    if (t > best.t) best = { x: i % w.room.cols, y: Math.floor(i / w.room.cols), t };
  });
  return best;
}
