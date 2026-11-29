// The room's fixed art (rebuild step 9.1, DESIGN §27.6, the V21 art pass): each era's floor, walls and wall decor,
// and the ground outside by location, in the icons' palette (app/icons/shade.ts: the 16 VGA colours and the Windows
// 98 greys). Floors and walls are painted tile by tile into the static layer, which keeps the result until the
// room's size, era or location changes; the decor that has a shape of its own (the fuse box, the window, the plants,
// the exit sign) is a sprite through the same shader as the machines. What changes while you play (the bulb, the
// fuse light, vents by cooling units, the daylight) is drawn each frame elsewhere.
import type { LocationId } from '../../../content/index';
import type { FlatKey } from '../../icons/shade';
import { hash2, LP, spriteOf, type Painter } from '../px';
import { DECOR, type DecorKind } from './sprites';

/** v2.0 each era's room looks different (DESIGN §25.1): a basement, a garage, a data hall, a campus HQ. */
export type Look = 'basement' | 'garage' | 'hall' | 'campus';

const HALL_ERA = 3;
export function lookOf(era: number): Look {
  return era <= 1 ? 'basement' : era === 2 ? 'garage' : era === HALL_ERA ? 'hall' : 'campus';
}

const WORN_EVERY = 9; // about one tile in nine is scuffed
const CRACKED_EVERY = 23; // the Basement's cracks are rarer: they draw the eye
const STAINED_EVERY = 17; // the Garage's oil stains are rarer: they are dark
const JOINT_COLS = 4; // the Garage slab's expansion joints, in tiles
const JOINT_ROWS = 3;

/** Scatter `n` single pixels of a colour over a tile, from a seed. */
function speckle(p: Painter, seed: number, n: number, col: FlatKey, inset = 0): void {
  const span = LP - 2 * inset;
  for (let i = 0; i < n; i++) {
    const h = hash2(seed, i);
    p.px(inset + (h % span), inset + ((h >>> 8) % span), col);
  }
}

/** A dotted line: every other pixel, so a grid reads without shouting. */
function dotsH(p: Painter, x: number, y: number, w: number, col: FlatKey): void {
  for (let i = 0; i < w; i += 2) p.px(x + i, y, col);
}
function dotsV(p: Painter, x: number, y: number, h: number, col: FlatKey): void {
  for (let i = 0; i < h; i += 2) p.px(x, y + i, col);
}

/** A dot where four tiles meet: enough to aim at a tile without ruling the floor like graph paper. */
function corner(p: Painter, col: FlatKey): void {
  p.px(0, 0, col);
}

function basementFloor(p: Painter, _x: number, _y: number, seed: number): void {
  // A painted slab in grey, worn a little lighter and darker here and there.
  p.rect(0, 0, LP, LP, 'g');
  speckle(p, seed, 5, 's', 1);
  corner(p, 'k');
  if (seed % CRACKED_EVERY === 0) {
    // A hairline crack: it's a basement.
    let cx = 3 + (hash2(seed, 9) % 9);
    for (let cy = 2; cy < LP - 2; cy++) {
      p.px(cx, cy, 'k');
      const d = hash2(seed, cy) % 3;
      cx = Math.max(1, Math.min(LP - 2, cx + (d === 0 ? -1 : d === 1 ? 1 : 0)));
    }
  }
}

function garageFloor(p: Painter, x: number, y: number, seed: number): void {
  // Concrete: silver with a little grit, and an expansion joint every few tiles.
  p.rect(0, 0, LP, LP, 's');
  speckle(p, seed, 4, 'g', 1);
  speckle(p, seed + 1, 3, 'l', 1);
  corner(p, 'g');
  if (y % JOINT_ROWS === 0) p.h(0, 0, LP, 'g');
  if (x % JOINT_COLS === 0) p.v(0, 0, LP, 'g');
  if (seed % STAINED_EVERY === 0) {
    // The odd oil stain: a dark blot, darkest where it pooled.
    p.rect(5, 6, 6, 4, 'g');
    p.rect(4, 7, 8, 2, 'g');
    p.rect(7, 5, 3, 1, 'g');
    p.px(11, 9, 'g');
    for (const [sx, sy] of [[6, 7], [8, 7], [7, 8], [9, 8], [8, 6]] as const) p.px(sx, sy, 'k');
  }
}

function hallFloor(p: Painter, x: number, y: number, seed: number): void {
  // Raised-floor panels, each a Windows 98 button: lit top and left, shadowed bottom and right, pins in the corners.
  p.rect(0, 0, LP, LP, (x + y) % 2 ? 's' : 'l');
  p.h(0, 0, LP - 1, 'w');
  p.v(0, 0, LP - 1, 'w');
  p.h(0, LP - 1, LP, 'g');
  p.v(LP - 1, 0, LP, 'g');
  for (const [px, py] of [[2, 2], [LP - 3, 2], [2, LP - 3], [LP - 3, LP - 3]] as const) p.px(px, py, 'g');
  if (seed % WORN_EVERY === 0) p.h(5, 9, 5, 'g');
}

function campusFloor(p: Painter, _x: number, _y: number, seed: number): void {
  // A navy office carpet with a grey fleck woven through it, laid in squares, the odd one turned (its weave offset).
  p.rect(0, 0, LP, LP, 'n');
  const turned = seed % 2 ? 2 : 0;
  for (let y = 1; y < LP; y += 2) for (let x = ((y >> 1) % 2 ? 2 : 0) + turned; x < LP; x += 4) p.px((x + 1) % LP, y, 'g');
  speckle(p, seed, 2, 'b', 1);
  dotsH(p, 1, 0, LP, 'k');
  dotsV(p, 0, 1, LP, 'k');
}

const FLOORS: Record<Look, (p: Painter, x: number, y: number, seed: number) => void> = {
  basement: basementFloor,
  garage: garageFloor,
  hall: hallFloor,
  campus: campusFloor,
};

/** One floor tile at the painter's origin. */
export function floorTile(p: Painter, look: Look, x: number, y: number): void {
  FLOORS[look](p, x, y, hash2(x, y));
}

/** A perforated vent panel by a cooling unit (from the Data Hall on): a grid of holes, drawn each frame. */
export function ventTile(p: Painter): void {
  for (let y = 4; y < LP - 3; y += 2) for (let x = 4; x < LP - 3; x += 2) p.px(x, y, 'g');
  p.px(LP - 4, LP - 4, 'c');
}

// ---- Walls ----

const WALL_FACE = 13; // the back wall's face, in pixels; the rest of its tile is the skirting

/** The back wall's material, one tile at the painter's origin (rows 0 to WALL_FACE). */
function wallFace(p: Painter, look: Look, x: number): void {
  if (look === 'basement') {
    // Breeze blocks, 8×4 with mortar, every other course offset by half a block.
    p.rect(0, 0, LP, WALL_FACE, 'g');
    for (let row = 0; row * 4 < WALL_FACE; row++) {
      const off = row % 2 ? 4 : 0;
      for (let bx = -off; bx < LP; bx += 8) {
        const x0 = Math.max(0, bx);
        const w = Math.min(LP, bx + 7) - x0;
        p.rect(x0, row * 4, w, 3, 's');
        p.h(x0, row * 4, w, 'w');
        p.h(x0, row * 4 + 2, w, 'l');
      }
    }
  } else if (look === 'garage') {
    // Corrugated steel.
    const STRIPE: readonly FlatKey[] = ['w', 'l', 's', 'g'];
    for (let i = 0; i < LP; i++) p.v(i, 0, WALL_FACE, STRIPE[(i + x * LP) % STRIPE.length] ?? 's');
  } else if (look === 'hall') {
    // Painted panels with a seam per tile and a cable tray along the top.
    p.rect(0, 0, LP, WALL_FACE, 'l');
    p.v(0, 0, WALL_FACE, 'w');
    p.v(LP - 1, 0, WALL_FACE, 's');
    p.rect(0, 2, LP, 2, 'g');
    p.h(0, 2, LP, 'k');
    for (let i = 1; i < LP; i += 3) p.px(i, 3, 's');
  } else {
    // Glass partitions in a silver frame.
    p.rect(0, 0, LP, WALL_FACE, 's');
    p.rect(1, 1, LP - 2, WALL_FACE - 2, 'i');
    p.v(0, 0, WALL_FACE, 'w');
    const s = x % 3;
    for (let i = 0; i < 4; i++) p.px(3 + s * 3 + i, 8 - i * 2, 'w');
    for (let i = 0; i < 3; i++) p.px(5 + s * 3 + i, 9 - i * 2, 'w');
    p.h(1, WALL_FACE - 2, LP - 2, 'b');
  }
}

const CAP: Record<Look, { cap: FlatKey; inner: FlatKey; outer: FlatKey }> = {
  basement: { cap: 'g', inner: 'k', outer: 's' },
  garage: { cap: 's', inner: 'g', outer: 'w' },
  hall: { cap: 'l', inner: 'g', outer: 'w' },
  campus: { cap: 's', inner: 'g', outer: 'w' },
};

export type WallSide = 'top' | 'bottom' | 'left' | 'right' | 'corner';

/** One wall tile at the painter's origin. The back (top) wall shows its face; the others show their top. */
export function wallTile(p: Painter, look: Look, side: WallSide, x: number): void {
  const { cap, inner, outer } = CAP[look];
  if (side === 'top') {
    wallFace(p, look, x);
    p.rect(0, WALL_FACE, LP, LP - WALL_FACE, 'g'); // skirting
    p.h(0, WALL_FACE, LP, 'k');
    return;
  }
  // The walls' tops, a third of a tile thick against the floor, with the ground beyond (painted under them first):
  // a lit outer edge and a dark inner edge, so they read as a low frame round the room.
  const t = CAP_PX;
  if (side === 'left') {
    p.rect(LP - t, 0, t, LP, cap);
    p.v(LP - t, 0, LP, outer);
    p.v(LP - 1, 0, LP, inner);
  } else if (side === 'right') {
    p.rect(0, 0, t, LP, cap);
    p.v(t - 1, 0, LP, outer);
    p.v(0, 0, LP, inner);
  } else if (side === 'bottom') {
    p.rect(0, 0, LP, t, cap);
    p.h(0, t - 1, LP, outer);
    p.h(0, 0, LP, inner);
  } else {
    // A corner: the two caps meet in the quarter nearest the floor (which quarter, the static layer knows).
    p.rect(0, 0, LP, LP, cap);
  }
}

/** How thick the side and front walls' tops are, in pixels. */
export const CAP_PX = 6;

/** A front corner: where a side wall's top meets the front wall's, at the corner of the tile nearest the floor. */
export function wallCorner(p: Painter, look: Look, left: boolean): void {
  const { cap, outer } = CAP[look];
  const x = left ? LP - CAP_PX : 0;
  p.rect(x, 0, CAP_PX, CAP_PX, cap);
  p.h(x, CAP_PX - 1, CAP_PX, outer);
  p.v(left ? x : x + CAP_PX - 1, 0, CAP_PX, outer);
}

// ---- Decor on the walls (static: what changes while you play is drawn per frame) ----

/** Where the Basement's bulb hangs, in pixels from the room's top-left floor corner. */
export function bulbAt(cols: number): { x: number; y: number } {
  return { x: Math.floor((cols * LP) / 2), y: -4 };
}

/** Where the Basement's fuse box sits, and its light (drawn per frame), in pixels from the floor's top-left. */
export const FUSE = { x: 6, y: -14, w: 9, h: 10, light: { x: 4, y: 8 } } as const;

/** One piece of wall decor (./sprites.ts DECOR) with its top-left at (x, y). */
function deco(p: Painter, kind: DecorKind, x: number, y: number): void {
  p.blit(spriteOf(`decor:${kind}`, DECOR[kind]), x, y);
}

/** The details that make each place itself (DESIGN §25.1). `p` is at the room's top-left floor corner. */
export function wallDecor(p: Painter, look: Look, cols: number): void {
  const W = cols * LP;
  const at = (share: number, w: number): number => Math.round(W * share - w / 2);
  if (look === 'basement') {
    // A pipe run along the back wall, with brackets; the fuse box, a poster, a cork board, a small high window.
    p.h(0, -LP + 2, W, 'k');
    p.h(0, -LP + 3, W, 'w');
    p.h(0, -LP + 4, W, 's');
    p.h(0, -LP + 5, W, 'g');
    p.h(0, -LP + 6, W, 'k');
    for (let x = 8; x < W; x += 3 * LP) {
      p.rect(x, -LP + 1, 2, 7, 'k'); // a bracket
      p.px(x, -LP + 3, 'g');
    }
    deco(p, 'fuse', FUSE.x, FUSE.y);
    deco(p, 'poster', at(0.3, 10), -LP + 2);
    deco(p, 'cork', at(0.64, 12), -LP + 3);
    deco(p, 'window', W - 2 * LP - 4, -LP + 6);
  } else if (look === 'garage') {
    // The roller door in the back wall with a hazard edge, a pegboard of tools, a clock and an extinguisher.
    const dw = Math.min(4, cols - 2) * LP;
    const dx = Math.floor((W - dw) / 2);
    p.rect(dx, -LP + 1, dw, WALL_FACE - 1, 's');
    for (let y = -LP + 2; y < -LP + WALL_FACE - 2; y += 2) p.h(dx, y, dw, 'g');
    for (let x = 0; x < dw; x += 4) {
      p.rect(dx + x, -LP + WALL_FACE - 2, 2, 1, 'y');
      p.rect(dx + x + 2, -LP + WALL_FACE - 2, 2, 1, 'k');
    }
    p.rect(dx + 4, -LP, dw - 8, 1, 'w'); // a strip light over the door
    deco(p, 'pegboard', 5, -LP + 2);
    deco(p, 'clock', W - 44, -LP + 3);
    deco(p, 'extinguisher', W - 24, -LP + 2);
  } else if (look === 'hall') {
    // An air vent, a status screen, an extinguisher, and a door with an exit sign at the right.
    const ex = W - 2 * LP + 2;
    deco(p, 'vent', 8, -LP + 4);
    deco(p, 'board', at(0.42, 16), -LP + 2);
    deco(p, 'extinguisher', ex - 10, -LP + 2);
    p.rect(ex, -LP + 5, 12, WALL_FACE - 5, 'g');
    p.v(ex, -LP + 5, WALL_FACE - 5, 's');
    p.px(ex + 9, -LP + 9, 'y');
    deco(p, 'exit', ex + 1, -LP);
  } else {
    // The company's mark on the glass, a dashboard on the wall, a clock, and a plant in each back corner.
    deco(p, 'board', at(0.25, 16), -LP + 2);
    deco(p, 'logo', at(0.5, 12), -LP + 2);
    deco(p, 'clock', at(0.74, 8), -LP + 3);
    deco(p, 'plant', 1, -11);
    deco(p, 'plant', W - 9, -11);
  }
}

// ---- Outside the walls: the ground at the location (v0.7) ----

/**
 * The ground by location, dithered the 16-colour way: a dark base with every fourth pixel of a second colour on every
 * other row, staggered (an eighth of the pixels), and a few flecks. Dark and quiet, so the room is what you look at.
 */
const GROUND: Record<LocationId, { base: FlatKey; dither: FlatKey; fleck: FlatKey }> = {
  hometown: { base: 'k', dither: 'd', fleck: 'o' }, // a lawn at dusk
  nordic: { base: 'n', dither: 'g', fleck: 'w' }, // snow under a night sky
  desert: { base: 'k', dither: 'o', fleck: 'y' }, // sand
  metro: { base: 'k', dither: 'g', fleck: 'y' }, // a roof with the city's lights
};

/** The ground's own colour (behind everything). */
export function groundColour(loc: LocationId): FlatKey {
  return GROUND[loc].base;
}

/** One tile of ground outside the room. */
export function groundTile(p: Painter, loc: LocationId, x: number, y: number): void {
  const g = GROUND[loc];
  p.rect(0, 0, LP, LP, g.base);
  for (let yy = 0; yy < LP; yy += 2) for (let xx = (yy >> 1) % 2 ? 2 : 0; xx < LP; xx += 4) p.px(xx, yy, g.dither);
  speckle(p, hash2(x + 1000, y + 1000), 3, g.fleck);
}
