// A drawing grid for the art generators (tools/art/*.ts, the V21 art pass): simple shapes rasterised into rows of
// palette letters (app/icons/shade.ts), which the game shades the Windows 98 way. Every shape samples pixel centres,
// so the same call always gives the same pixels. Dev tool only: the game never runs it.
import { writeFileSync } from 'node:fs';

export type Pt = readonly [number, number];

export class Grid {
  readonly c: string[][];

  constructor(
    readonly W: number,
    readonly H: number,
  ) {
    this.c = Array.from({ length: H }, () => new Array<string>(W).fill('.'));
  }

  px(x: number, y: number, c: string): void {
    const xi = Math.trunc(x);
    const yi = Math.trunc(y);
    if (xi >= 0 && xi < this.W && yi >= 0 && yi < this.H) (this.c[yi] as string[])[xi] = c;
  }

  get(x: number, y: number): string | null {
    return x >= 0 && x < this.W && y >= 0 && y < this.H ? ((this.c[y] as string[])[x] ?? null) : null;
  }

  rect(x: number, y: number, w: number, h: number, c: string): void {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.px(xx, yy, c);
  }

  h(x: number, y: number, w: number, c: string): void {
    this.rect(x, y, w, 1, c);
  }

  v(x: number, y: number, h: number, c: string): void {
    this.rect(x, y, 1, h, c);
  }

  /** Every pixel whose centre is within r of (cx, cy). */
  disc(cx: number, cy: number, r: number, c: string): void {
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= r * r) this.px(x, y, c);
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, c: string): void {
    for (let y = 0; y < this.H; y++) for (let x = 0; x < this.W; x++) if (((x + 0.5 - cx) / rx) ** 2 + ((y + 0.5 - cy) / ry) ** 2 <= 1) this.px(x, y, c);
  }

  /** Every pixel whose centre is between r − t and r from (cx, cy). */
  ring(cx: number, cy: number, r: number, c: string, t = 1): void {
    for (let y = 0; y < this.H; y++) {
      for (let x = 0; x < this.W; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        if (r - t <= d && d <= r) this.px(x, y, c);
      }
    }
  }

  /** A filled polygon: every pixel whose centre is inside it (even-odd, scanline by scanline). */
  poly(pts: readonly Pt[], c: string): void {
    const ys = pts.map((p) => p[1]);
    for (let y = Math.trunc(Math.min(...ys)); y <= Math.ceil(Math.max(...ys)); y++) {
      const yc = y + 0.5;
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i] as Pt;
        const [x1, y1] = pts[(i + 1) % pts.length] as Pt;
        if ((y0 <= yc && yc < y1) || (y1 <= yc && yc < y0)) xs.push(x0 + ((yc - y0) * (x1 - x0)) / (y1 - y0));
      }
      xs.sort((a, b) => a - b);
      for (let i = 0; i + 1 < xs.length; i += 2) {
        for (let x = Math.ceil((xs[i] as number) - 0.5); x <= Math.floor((xs[i + 1] as number) - 0.5); x++) this.px(x, y, c);
      }
    }
  }

  /** A one-pixel line (Bresenham). */
  line(ax: number, ay: number, bx: number, by: number, c: string): void {
    let x0 = Math.trunc(ax);
    let y0 = Math.trunc(ay);
    const x1 = Math.trunc(bx);
    const y1 = Math.trunc(by);
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      this.px(x0, y0, c);
      if (x0 === x1 && y0 === y1) return;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  /** A line t pixels thick (the line repeated across a t × t square). */
  thick(x0: number, y0: number, x1: number, y1: number, c: string, t = 2): void {
    for (let i = 0; i < t; i++) for (let j = 0; j < t; j++) this.line(x0 + i, y0 + j, x1 + i, y1 + j, c);
  }

  /** A '#'-drawn glyph, each mark `scale` pixels square. */
  glyph(x: number, y: number, rows: readonly string[], c: string, scale = 1): void {
    rows.forEach((r, j) => {
      [...r].forEach((ch, i) => {
        if (ch === '#') this.rect(x + i * scale, y + j * scale, scale, scale, c);
      });
    });
  }

  /** A checkerboard of one colour over a box: the odd squares, or the even ones. */
  dither(x: number, y: number, w: number, h: number, c: string, odd = true): void {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (((xx + yy) % 2 === 1) === odd) this.px(xx, yy, c);
  }

  replace(a: string, b: string, x = 0, y = 0, w = this.W, h = this.H): void {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) if (this.get(xx, yy) === a) this.px(xx, yy, b);
  }

  rows(): string[] {
    return this.c.map((r) => r.join(''));
  }
}

/** Writes a generated data file, after checking every drawing has its size. */
export function writeArt(path: string, lines: readonly string[]): void {
  writeFileSync(path, `${lines.join('\n')}\n`);
}

/** The rows of a drawing as TypeScript array lines (indented by `pad`). */
export function rowsTs(name: string | number, rows: readonly string[], pad = '  '): string[] {
  return [`${pad}${name}: [`, ...rows.map((r) => `${pad}  '${r}',`), `${pad}],`];
}

/** Draws on a fresh grid and checks the result is the size it should be. */
export function draw(w: number, h: number, name: string, f: (g: Grid) => void): string[] {
  const g = new Grid(w, h);
  f(g);
  const rows = g.rows();
  if (rows.length !== h || rows.some((r) => r.length !== w)) throw new Error(`${name}: not ${w}×${h}`);
  return rows;
}
