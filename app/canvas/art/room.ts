// The room's fixed art in vector (M119, DESIGN §30.5 and §30.5.1, decision LK2): each era's floor, walls and the
// little that marks the place (the Garage's roller door, the Data Hall's exit, the campus's glass), and the ground
// outside by location as a faint dot grid. Everything here is Path2D in world pixels, built once per room shape, era
// and location (./../layers/static.ts keeps it) and filled each frame under the zoom's transform, so it is sharp at
// every zoom and costs a handful of fills. What changes while you play (the Basement's bulb and fuse, the vents by
// cooling units, the daylight) is drawn each frame by the renderer.
import type { EraId, LocationId } from '../../../content/index';
import { mix } from '../../icons/pictures';
import { ERA_ACCENT } from '../../view/palette';
import { disc, rrect, T } from '../frame';
import { hash2 } from '../noise';

/** Each era's room (DESIGN §30.5.1): floor, tile, seams, walls and the air outside, with the era's accent. */
export interface EraLook {
  floor: string;
  /** Raised-floor panels are a shade off the floor they sit in; null for a plain slab. */
  tile: string | null;
  seam: string;
  wall: string;
  wallEdge: string;
  accent: string;
  /** The view behind the room. */
  outside: string;
}

const SLATE = '#0b0f14';

function look(era: EraId, floor: string, tile: string | null, seam: string, wall: string): EraLook {
  const accent = ERA_ACCENT[era];
  return { floor, tile, seam, wall, wallEdge: mix(wall, '#ffffff', 0.14), accent, outside: mix(SLATE, accent, 0.035) };
}

export const ERA_LOOK: Readonly<Record<EraId, EraLook>> = {
  1: look(1, '#1a1714', null, 'rgba(255,236,214,0.05)', '#3a2a22'),
  2: look(2, '#17191c', null, 'rgba(255,255,255,0.05)', '#2b3038'),
  3: look(3, '#111821', '#16202b', 'rgba(150,200,255,0.06)', '#2a3542'),
  4: look(4, '#0f151d', '#131b25', 'rgba(170,160,255,0.07)', '#263445'),
  5: look(5, '#0e1419', '#121a20', 'rgba(140,255,230,0.05)', '#24313b'),
  6: look(6, '#0a0d12', null, 'rgba(255,190,225,0.045)', '#1e2633'),
};

/** The walls' thickness and the rounding of their outer corners, in world pixels. */
export const WALL = 14;
const WALL_R = 18;

/** One thing to paint: a path filled or stroked. `width` is in world pixels, `hair` in CSS pixels (seams). */
export interface PaintOp {
  path: Path2D;
  fill?: string;
  stroke?: string;
  width?: number;
  hair?: number;
  rule?: CanvasFillRule;
  dash?: readonly number[];
}

export interface RoomArt {
  /** The room's shadow on the ground, under everything. */
  under: PaintOp[];
  /** The floor and what is laid on it. */
  floor: PaintOp[];
  /** The floor's outline, along which the accent glows inside the walls. */
  edge: Path2D;
  walls: PaintOp[];
}

export interface RoomShape {
  cols: number;
  rows: number;
  era: EraId;
  location: LocationId;
}

/** Scatter `n` dots of radius `r` over each tile, placed by the hash. */
function speckle(p: Path2D, cols: number, rows: number, n: number, r: number, salt: number): void {
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      for (let i = 0; i < n; i++) {
        const h = hash2(hash2(x, y) ^ salt, i);
        disc(p, x * T + 4 + (h % (T - 8)), y * T + 4 + ((h >>> 8) % (T - 8)), r);
      }
    }
  }
}

/** The seams between tiles: a line at every tile edge inside the floor, every `everyX`/`everyY` tiles. */
function seams(cols: number, rows: number, everyX = 1, everyY = 1): Path2D {
  const p = new Path2D();
  for (let x = everyX; x < cols; x += everyX) {
    p.moveTo(x * T, 0);
    p.lineTo(x * T, rows * T);
  }
  for (let y = everyY; y < rows; y += everyY) {
    p.moveTo(0, y * T);
    p.lineTo(cols * T, y * T);
  }
  return p;
}

/** Raised-floor panels: each tile a rounded panel inset in the floor, the floor's colour showing between them. */
function panels(cols: number, rows: number, inset: number, r: number): Path2D {
  const p = new Path2D();
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) rrect(p, x * T + inset, y * T + inset, T - 2 * inset, T - 2 * inset, r);
  return p;
}

const CRACK_EVERY = 23;
const STAIN_EVERY = 17;
const JOINT_COLS = 4;
const JOINT_ROWS = 3;

function floorOps(s: RoomShape, l: EraLook): PaintOp[] {
  const { cols, rows } = s;
  const base = new Path2D();
  base.rect(0, 0, cols * T, rows * T);
  const ops: PaintOp[] = [{ path: base, fill: l.floor }];
  if (s.era === 1) {
    // Warm concrete, flecked, the odd hairline crack: it's a basement.
    const fleck = new Path2D();
    speckle(fleck, cols, rows, 3, 0.9, 1);
    ops.push({ path: fleck, fill: 'rgba(255,230,200,0.07)' });
    const cracks = new Path2D();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const h = hash2(x, y);
        if (h % CRACK_EVERY !== 0) continue;
        let cx = x * T + 12 + (hash2(h, 9) % 24);
        cracks.moveTo(cx, y * T + 8);
        for (let k = 1; k <= 5; k++) {
          cx += ((hash2(h, k) % 3) - 1) * 4;
          cracks.lineTo(cx, y * T + 8 + k * 6.4);
        }
      }
    }
    ops.push({ path: cracks, stroke: 'rgba(0,0,0,0.45)', width: 1.2 });
    ops.push({ path: seams(cols, rows), stroke: l.seam, hair: 1 });
  } else if (s.era === 2) {
    // A concrete slab with expansion joints every few tiles, and the odd oil stain.
    const stains = new Path2D();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const h = hash2(x, y);
        if (h % STAIN_EVERY !== 0) continue;
        const cx = x * T + 16 + (hash2(h, 3) % 16);
        const cy = y * T + 16 + (hash2(h, 4) % 16);
        stains.moveTo(cx + 9, cy);
        stains.ellipse(cx, cy, 9, 6, 0.3, 0, Math.PI * 2);
        stains.moveTo(cx + 13, cy + 5);
        stains.ellipse(cx + 8, cy + 5, 5, 3.5, -0.2, 0, Math.PI * 2);
      }
    }
    ops.push({ path: stains, fill: 'rgba(0,0,0,0.28)' });
    const fleck = new Path2D();
    speckle(fleck, cols, rows, 2, 0.8, 2);
    ops.push({ path: fleck, fill: 'rgba(255,255,255,0.05)' });
    ops.push({ path: seams(cols, rows), stroke: l.seam, hair: 1 });
    ops.push({ path: seams(cols, rows, JOINT_COLS, JOINT_ROWS), stroke: 'rgba(0,0,0,0.5)', width: 2.5 });
  } else if (s.era === 6) {
    // Black glass: barely a seam, and the lights do the rest.
    ops.push({ path: seams(cols, rows), stroke: l.seam, hair: 1 });
  } else {
    // Raised-floor panels (the Data Hall's, then the campus's darker ones), with a pin in each corner.
    ops.push({ path: panels(cols, rows, 1.5, 3), fill: l.tile ?? l.floor });
    const pins = new Path2D();
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) for (const [px, py] of [[6, 6], [T - 6, 6], [6, T - 6], [T - 6, T - 6]] as const) disc(pins, x * T + px, y * T + py, 1);
    }
    ops.push({ path: pins, fill: 'rgba(255,255,255,0.06)' });
    ops.push({ path: seams(cols, rows), stroke: l.seam, hair: 1 });
  }
  return ops;
}

/** The roller door (the Garage), the exit (the Data Hall) or the glass's mullions (the campus) in the back wall. */
function wallDetail(s: RoomShape, l: EraLook, ops: PaintOp[]): void {
  const W = s.cols * T;
  const H = s.rows * T;
  const top = -WALL;
  if (s.era === 2) {
    const dw = Math.min(4, s.cols - 2) * T;
    const dx = (W - dw) / 2;
    const door = new Path2D();
    door.rect(dx, top, dw, WALL);
    ops.push({ path: door, fill: '#3a414c' });
    const ribs = new Path2D();
    for (let x = dx + 4; x < dx + dw; x += 4) {
      ribs.moveTo(x, top + 1);
      ribs.lineTo(x, -3);
    }
    ops.push({ path: ribs, stroke: 'rgba(0,0,0,0.35)', width: 1 });
    const hazard = new Path2D();
    for (let x = dx; x < dx + dw; x += 12) hazard.rect(x, -3, 6, 3);
    ops.push({ path: hazard, fill: '#e3b341' });
  } else if (s.era === 3) {
    const ex = W - T * 1.5;
    const door = new Path2D();
    door.rect(ex, top + 2, T * 0.75, WALL - 2);
    ops.push({ path: door, fill: '#1b2531' });
    const sign = new Path2D();
    rrect(sign, ex + 6, top + 3, 14, 5, 1.5);
    ops.push({ path: sign, fill: '#3fb950' });
  } else if (s.era >= 4) {
    const glass = new Path2D();
    glass.rect(0, top + 3, W, WALL - 6);
    ops.push({ path: glass, fill: 'rgba(160,200,255,0.06)' });
    const mullions = new Path2D();
    for (let x = T; x < W; x += 2 * T) {
      mullions.moveTo(x, top);
      mullions.lineTo(x, 0);
    }
    for (let y = T; y < H; y += 2 * T) {
      mullions.moveTo(-WALL, y);
      mullions.lineTo(0, y);
      mullions.moveTo(W, y);
      mullions.lineTo(W + WALL, y);
    }
    ops.push({ path: mullions, stroke: l.wallEdge, width: 1.5 });
  }
}

/** Builds a room's fixed art. */
export function roomArt(s: RoomShape): RoomArt {
  const l = ERA_LOOK[s.era];
  const W = s.cols * T;
  const H = s.rows * T;
  const edge = new Path2D();
  edge.rect(0, 0, W, H);
  const band = new Path2D();
  rrect(band, -WALL, -WALL, W + 2 * WALL, H + 2 * WALL, WALL_R);
  band.rect(0, 0, W, H);
  const outer = new Path2D();
  rrect(outer, -WALL, -WALL, W + 2 * WALL, H + 2 * WALL, WALL_R);
  const shadow = new Path2D();
  rrect(shadow, -WALL - 6, -WALL - 2, W + 2 * WALL + 12, H + 2 * WALL + 14, WALL_R + 8);
  const walls: PaintOp[] = [{ path: band, fill: l.wall, rule: 'evenodd' }];
  wallDetail(s, l, walls);
  walls.push({ path: outer, stroke: l.wallEdge, width: 1.5 }, { path: edge, stroke: 'rgba(0,0,0,0.55)', width: 2 });
  return { under: [{ path: shadow, fill: 'rgba(0,0,0,0.4)' }], floor: floorOps(s, l), edge, walls };
}

// ---- Outside: the ground at the location, as a faint dot grid at the tiles' corners ----

/** The dots' tint by location (v0.7): a lawn, snow, sand, the city's lights. */
export const GROUND_DOT: Readonly<Record<LocationId, string>> = {
  hometown: 'rgba(120,200,120,0.10)',
  nordic: 'rgba(200,225,255,0.12)',
  desert: 'rgba(230,190,120,0.11)',
  metro: 'rgba(255,200,120,0.10)',
};

// ---- What the renderer draws each frame ----

/** Where the Basement's bulb hangs, and its fuse box on the back wall, in world pixels from the floor's corner. */
export function bulbAt(cols: number): { x: number; y: number } {
  return { x: (cols * T) / 2, y: T * 0.45 };
}
export const FUSE = { x: 14, y: -WALL + 2, w: 16, h: WALL - 4 } as const;

/** A perforated vent panel by a cooling unit (from the Data Hall on): a grid of holes, added to `p` at tile (x, y). */
export function ventHoles(p: Path2D, x: number, y: number): void {
  for (let j = 0; j < 5; j++) for (let i = 0; i < 5; i++) disc(p, x * T + 12 + i * 6, y * T + 12 + j * 6, 1.3);
}
