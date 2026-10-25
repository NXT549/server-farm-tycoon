// §6.2 Heat and §6.3 failures.
import { BALANCE } from '../balance';
import { rngNext } from '../rng';
import { rackRole, type GameState } from '../state';
import { coolingOf, mods, placedStats, wearFailChance, wearRate, type Mods } from './modifiers';
import { addExp } from './progression';
import type { TickCtx } from './tick';

const H = BALANCE.heat;

export function heatwaveActive(s: GameState): boolean {
  return s.events.active.some((e) => e.kind === 'heatwave');
}

/** Heat produced on each floor tile by online servers (× heatwave), row-major. */
export function heatGrid(s: GameState, m: Mods = mods(s)): number[] {
  const grid = new Array<number>(s.roomCols * s.roomRows).fill(0);
  const mult = heatwaveActive(s) ? BALANCE.events.heatwave.mult : 1;
  for (const e of s.entities) {
    let heat = 0;
    for (const server of e.slots ?? []) if (server?.status === 'online') heat += placedStats(s, server.kind, e, m).heat;
    // Racks building a game run flat out (roles.dev.heatMult, DESIGN §23.4).
    if (heat > 0) grid[e.y * s.roomCols + e.x]! += heat * mult * BALANCE.roles[rackRole(e)].heatMult;
  }
  return grid;
}

/** Cooling reaching each floor tile; units stack (Chebyshev radius). */
export function coolingGrid(s: GameState, m: Mods = mods(s)): number[] {
  const grid = new Array<number>(s.roomCols * s.roomRows).fill(0);
  for (const e of s.entities) {
    const { radius } = BALANCE.entities[e.kind];
    const cooling = coolingOf(s, e.kind, m);
    if (!cooling) continue;
    for (let y = Math.max(0, e.y - radius); y <= Math.min(s.roomRows - 1, e.y + radius); y++) {
      for (let x = Math.max(0, e.x - radius); x <= Math.min(s.roomCols - 1, e.x + radius); x++) {
        grid[y * s.roomCols + x]! += cooling;
      }
    }
  }
  return grid;
}

export function hottestTile(s: GameState): { x: number; y: number; t: number } {
  let best = { x: 0, y: 0, t: -Infinity };
  s.temps.forEach((t, i) => {
    if (t > best.t) best = { x: i % s.roomCols, y: Math.floor(i / s.roomCols), t };
  });
  return best;
}

export function stepHeat(d: GameState, ctx: TickCtx): void {
  const cols = d.roomCols;
  const rows = d.roomRows;
  const heat = heatGrid(d, ctx.mods);
  const cool = coolingGrid(d, ctx.mods);
  // Move 15% toward the target temperature.
  const approached = d.temps.map((t, i) => {
    const target = ctx.mods.ambient + Math.max(0, heat[i]! - cool[i]!) * H.mult;
    return t + H.approach * (target - t);
  });
  // Diffuse from a copy so update order doesn't matter; walls are adiabatic (decision H2).
  d.temps = approached.map((t, i) => {
    const x = i % cols;
    const y = Math.floor(i / cols);
    let sum = 0;
    let n = 0;
    if (x > 0) (sum += approached[i - 1]!), n++;
    if (x < cols - 1) (sum += approached[i + 1]!), n++;
    if (y > 0) (sum += approached[i - cols]!), n++;
    if (y < rows - 1) (sum += approached[i + cols]!), n++;
    return n ? t + H.diffusion * (sum / n - t) : t;
  });

  // v2.0 experience (DESIGN §25.2): server-hours on hot tiles teach Fan Walls and CRACs.
  let hot = 0;
  for (const e of d.entities) if (e.slots && d.temps[e.y * cols + e.x]! > H.warn) for (const x of e.slots) if (x?.status === 'online') hot++;
  addExp(d, 'hotHours', hot);

  // Throttled overheating warning for any rack tile above critical.
  const hotRack = d.entities.some((e) => e.slots && d.temps[e.y * cols + e.x]! > H.crit);
  if (hotRack && d.tick - d.lastHeatToastTick >= H.toastEvery) {
    ctx.events.push({ type: 'toast', level: 'bad', text: 'A rack is overheating: servers may fail. Add cooling (F).' });
    d.lastHeatToastTick = d.tick;
  }
}

/** §6.3: each online server on a rack tile above critical has a 2% chance per tick to fail. */
export function stepFailures(d: GameState, ctx: TickCtx): void {
  for (const e of d.entities) {
    if (!e.slots || d.temps[e.y * d.roomCols + e.x]! <= H.crit) continue;
    for (const server of e.slots) {
      if (server?.status !== 'online') continue;
      if (rngNext(d.rng) < H.failChance) {
        server.status = 'failed';
        server.timer = 0;
        ctx.events.push({ type: 'serverFailed', rackId: e.id });
        ctx.events.push({ type: 'toast', level: 'bad', text: `A server overheated and failed at (${e.x}, ${e.y})` });
      }
    }
  }
  stepWear(d, ctx);
}

/**
 * v0.6 wear (DESIGN §18.1): online servers age, faster when hot or on heavy jobs. Worn servers
 * roll on the wear stream, so the main RNG sequence is the same as before wear existed.
 */
function stepWear(d: GameState, ctx: TickCtx): void {
  const W = BALANCE.wear;
  let worn = 0;
  for (const e of d.entities) {
    if (!e.slots) continue;
    const rate = wearRate(e, d.temps[e.y * d.roomCols + e.x]!);
    for (const server of e.slots) {
      if (server?.status !== 'online') continue;
      const before = server.wear;
      server.wear = Math.min(1, before + rate * (W.serverMult[server.kind] ?? 1)); // towers wear fast (DESIGN §25.4)
      if (before < W.failFrom && server.wear >= W.failFrom) {
        worn++;
        ctx.events.push({ type: 'serverWorn', rackId: e.id });
      }
      const chance = wearFailChance(server.wear);
      if (chance > 0 && rngNext(d.wear.rng) < chance) {
        server.status = 'failed';
        server.timer = 0;
        d.wear.failures += 1;
        ctx.events.push({ type: 'serverFailed', rackId: e.id });
        ctx.events.push({ type: 'toast', level: 'bad', text: `A worn-out server failed at (${e.x}, ${e.y}). Service racks before they wear out.` });
      }
    }
  }
  if (worn > 0 && d.tick - d.wear.lastToastTick >= W.toastEvery) {
    d.wear.lastToastTick = d.tick;
    const what = worn === 1 ? 'A server is' : `${worn} servers are`;
    ctx.events.push({ type: 'toast', level: 'warn', text: `${what} worn and may fail. Select the rack and Service it.` });
  }
}
