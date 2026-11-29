// Pixel drawing (DESIGN §27.6, decision RB-L10): the room is painted at one canvas pixel per logical pixel (16 per
// tile) and scaled up with smoothing off, so every edge stays a hard pixel at every zoom. These helpers only fill
// whole-pixel rectangles in the icons' palette (app/icons/shade.ts: the 16 VGA colours and three Windows 98 greys and
// tints), and blit shaded sprites; no paths, gradients or anti-aliasing.
import { colourOf, FLAT, shade, type FlatKey } from '../icons/shade';

/** A palette letter, or any CSS colour (tints, the clusters' colours). */
export type Colour = FlatKey | string;
const css = (c: Colour): string => (c in FLAT ? FLAT[c as FlatKey] : c);

/** Logical pixels per tile edge. The room is drawn at this size and scaled to BALANCE.room.tilePx × zoom. */
export const LP = 16;

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Surface = HTMLCanvasElement | OffscreenCanvas;

/** A canvas to paint on off screen. */
export function surface(w: number, h: number): Surface {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function ctxOf(s: Surface): Ctx2D {
  const c = s.getContext('2d') as Ctx2D | null;
  if (!c) throw new Error('2D canvas unavailable');
  c.imageSmoothingEnabled = false;
  return c;
}

/** A stable small hash of two integers, for the speckle and the odd worn tile. */
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
}

/** Fills whole pixels in palette colours, offset by an origin so a sprite can be painted anywhere. */
export class Painter {
  constructor(
    readonly c: Ctx2D,
    public ox = 0,
    public oy = 0,
  ) {}

  at(ox: number, oy: number): this {
    this.ox = ox;
    this.oy = oy;
    return this;
  }

  rect(x: number, y: number, w: number, h: number, col: Colour): void {
    if (w <= 0 || h <= 0) return;
    this.c.fillStyle = css(col);
    this.c.fillRect(this.ox + x, this.oy + y, w, h);
  }

  px(x: number, y: number, col: Colour): void {
    this.rect(x, y, 1, 1, col);
  }

  h(x: number, y: number, w: number, col: Colour): void {
    this.rect(x, y, w, 1, col);
  }

  v(x: number, y: number, h: number, col: Colour): void {
    this.rect(x, y, 1, h, col);
  }

  /** A shaded sprite (spriteOf) with its top-left at (x, y). */
  blit(img: Surface, x: number, y: number): void {
    this.c.drawImage(img, this.ox + x, this.oy + y);
  }

  /** A box with a one-pixel lit top-left edge and a dark bottom-right edge: the Windows 98 bevel. */
  bevel(x: number, y: number, w: number, h: number, face: Colour, hi: Colour, lo: Colour): void {
    this.rect(x, y, w, h, face);
    this.h(x, y, w - 1, hi);
    this.v(x, y, h - 1, hi);
    this.h(x, y + h - 1, w, lo);
    this.v(x + w - 1, y, h, lo);
  }

  /** An outlined box: a black frame around a face. */
  box(x: number, y: number, w: number, h: number, face: Colour, frame: Colour = 'k'): void {
    this.rect(x, y, w, h, frame);
    this.rect(x + 1, y + 1, w - 2, h - 2, face);
  }

  /** A translucent fill (shadows, the heat map, night): the only non-palette pixels, still hard-edged. */
  tint(x: number, y: number, w: number, h: number, rgba: string): void {
    this.c.fillStyle = rgba;
    this.c.fillRect(this.ox + x, this.oy + y, w, h);
  }

  /** A one-pixel line between two points (Bresenham), for cables. */
  line(x0: number, y0: number, x1: number, y1: number, col: Colour): void {
    this.c.fillStyle = css(col);
    for (const [x, y] of linePoints(x0, y0, x1, y1)) this.c.fillRect(this.ox + x, this.oy + y, 1, 1);
  }
}

/** The points of a one-pixel line, for things that move along a cable. */
export function linePoints(x0: number, y0: number, x1: number, y1: number): [number, number][] {
  const out: [number, number][] = [];
  let x = Math.round(x0);
  let y = Math.round(y0);
  const tx = Math.round(x1);
  const ty = Math.round(y1);
  const dx = Math.abs(tx - x);
  const dy = -Math.abs(ty - y);
  const sx = x < tx ? 1 : -1;
  const sy = y < ty ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push([x, y]);
    if (x === tx && y === ty) return out;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

const sprites = new Map<string, Surface>();

/**
 * A drawing shaded the Windows 98 way (app/icons/shade.ts) as an image, made once per key. The key must change when
 * the drawing does (a rack's faceplate by kind and height, a tower by its case colour).
 */
export function spriteOf(key: string, rows: readonly string[]): Surface {
  let img = sprites.get(key);
  if (!img) {
    const out = shade(rows);
    const w = Math.max(1, ...out.map((r) => r.length));
    img = surface(w, Math.max(1, out.length));
    const c = ctxOf(img);
    out.forEach((row, y) => {
      let x = 0;
      while (x < row.length) {
        const ch = row[x] ?? '.';
        let end = x + 1;
        while (end < row.length && row[end] === ch) end++;
        const fill = colourOf(ch);
        if (fill) {
          c.fillStyle = fill;
          c.fillRect(x, y, end - x, 1);
        }
        x = end;
      }
    });
    sprites.set(key, img);
  }
  return img;
}
