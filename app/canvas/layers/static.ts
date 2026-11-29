// The static layer (rebuild step 9.1, docs/ARCHITECTURE.md §2.3, DESIGN §27.6): the floor, the walls, the wall
// decor and the ground outside, painted once at one canvas pixel per logical pixel and kept until the room's size,
// era look or location changes. The renderer scales it up with smoothing off, so zooming costs nothing and every
// pixel stays hard. It never reads the clock, so it can't change between two frames of the same room.
import type { LocationId } from '../../../content/index';
import { floorTile, groundTile, wallCorner, wallDecor, wallTile, type Look } from '../art/room';
import { ctxOf, LP, Painter, surface, type Surface } from '../px';

/** Ground painted around the walls, in tiles; past it the canvas is the ground's plain colour. */
export const MARGIN = 3;
const WALL = 1;
const SHADE_PX = 2; // the back wall's shadow on the first floor row
const SHADE = 'rgba(0,0,0,0.22)';

export interface RoomShape {
  cols: number;
  rows: number;
  look: Look;
  location: LocationId;
}

export interface StaticImage {
  surface: Surface;
  /** Where the floor's top-left corner is in the surface, in logical pixels. */
  ox: number;
  oy: number;
}

export const keyOf = (r: RoomShape): string => `${r.cols}x${r.rows}:${r.look}:${r.location}`;

/** Paints a room's static layer. */
export function paintStatic(r: RoomShape): StaticImage {
  const edge = MARGIN + WALL;
  const wTiles = r.cols + 2 * edge;
  const hTiles = r.rows + 2 * edge;
  const s = surface(wTiles * LP, hTiles * LP);
  const p = new Painter(ctxOf(s));
  for (let ty = 0; ty < hTiles; ty++) {
    for (let tx = 0; tx < wTiles; tx++) {
      const x = tx - edge;
      const y = ty - edge;
      p.at(tx * LP, ty * LP);
      const inX = x >= 0 && x < r.cols;
      const inY = y >= 0 && y < r.rows;
      if (inX && inY) floorTile(p, r.look, x, y);
      else if (y === -WALL && x >= -WALL && x <= r.cols) {
        // The back wall runs the full width, corners included: it is the one wall you see the face of.
        wallTile(p, r.look, 'top', x);
      } else if (x >= -WALL && x <= r.cols && y >= -WALL && y <= r.rows) {
        // The other walls are low: the ground shows beyond their tops.
        groundTile(p, r.location, x, y);
        if (y === r.rows && (x === -WALL || x === r.cols)) wallCorner(p, r.look, x === -WALL);
        else wallTile(p, r.look, y === r.rows ? 'bottom' : x === -WALL ? 'left' : 'right', x);
      } else groundTile(p, r.location, x, y);
    }
  }
  const ox = edge * LP;
  const oy = edge * LP;
  p.at(ox, oy);
  p.tint(0, 0, r.cols * LP, SHADE_PX, SHADE);
  wallDecor(p, r.look, r.cols);
  return { surface: s, ox, oy };
}

/** The ground outside the room as a tile of GROUND_TILES × GROUND_TILES, to repeat under the whole view. */
export const GROUND_TILES = 4;
const grounds = new Map<LocationId, Surface>();
export function groundSurface(loc: LocationId): Surface {
  let s = grounds.get(loc);
  if (!s) {
    s = surface(GROUND_TILES * LP, GROUND_TILES * LP);
    const p = new Painter(ctxOf(s));
    for (let y = 0; y < GROUND_TILES; y++) for (let x = 0; x < GROUND_TILES; x++) groundTile(p.at(x * LP, y * LP), loc, x, y);
    grounds.set(loc, s);
  }
  return s;
}

/** Keeps the last painted static layer and repaints only when the room's shape changes. */
export class StaticLayer {
  private key = '';
  private image: StaticImage | null = null;
  /** How many times it has painted (the perf readout, and a test that it doesn't repaint every frame). */
  paints = 0;

  get(r: RoomShape): StaticImage {
    const k = keyOf(r);
    if (!this.image || k !== this.key) {
      this.image = paintStatic(r);
      this.key = k;
      this.paints++;
    }
    return this.image;
  }
}
