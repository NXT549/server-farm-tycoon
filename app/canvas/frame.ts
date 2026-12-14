// The room's drawing context (M119, DESIGN §30.5, decision LK2): smooth vector shapes on one 2D canvas, drawn in
// world pixels (BALANCE.room.tilePx a tile) under one transform that maps them to device pixels at any zoom. What
// stays the same from frame to frame is cached in a form the zoom can't spoil: Path2D in world pixels (the floor,
// the walls), or images made at the zoom's scale bucket and remade when the zoom leaves it (the machines, the
// glows). Text is written in screen space, so a label is the same size at every zoom.
import { BALANCE } from '../../content/index';

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export type Surface = HTMLCanvasElement | OffscreenCanvas;
/** A picture made once and drawn many times: an ImageBitmap where the browser has one, else the canvas it was painted on. */
export type Sprite = Surface | ImageBitmap;

/** Freezes a painted surface into a sprite. An ImageBitmap is immutable, so the browser never has to copy it to draw it. */
export function freeze(s: Surface): Sprite {
  return 'transferToImageBitmap' in s ? s.transferToImageBitmap() : s;
}

/** World pixels per tile: the room is drawn this many CSS pixels a tile at 100%. */
export const T = BALANCE.room.tilePx;
export const HALF_T = T / 2;

/** The console's type (app/styles/tokens.css --font): no font files. */
export const UI_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

/** A canvas to paint on off screen. */
export function surface(w: number, h: number): Surface {
  const cw = Math.max(1, Math.ceil(w));
  const ch = Math.max(1, Math.ceil(h));
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(cw, ch);
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = ch;
  return c;
}

export function ctxOf(s: Surface): Ctx2D {
  const c = s.getContext('2d') as Ctx2D | null;
  if (!c) throw new Error('2D canvas unavailable');
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  return c;
}

/** The scales cached images are made at: quarter octaves, so a zoom remakes them only when it moves a fifth or so. */
const BUCKETS_PER_OCTAVE = 4;
const BUCKET_MIN = 0.25;
const BUCKET_MAX = 8;

/** The cache scale for `k` device pixels a world pixel: the next bucket up, so a cached image is only ever shrunk. */
export function scaleBucket(k: number): number {
  const b = 2 ** (Math.ceil(Math.log2(Math.max(k, BUCKET_MIN)) * BUCKETS_PER_OCTAVE - 1e-9) / BUCKETS_PER_OCTAVE);
  return Math.min(BUCKET_MAX, Math.max(BUCKET_MIN, b));
}

/** One frame's view: where the camera is, how big a world pixel is, and the two transforms. */
export class Frame {
  /** Device pixels per world pixel. */
  readonly k: number;
  /** World pixels per CSS pixel: a line `n * px` wide is n CSS pixels on screen at any zoom. */
  readonly px: number;
  /** The cache scale for this zoom (scaleBucket). */
  readonly q: number;

  constructor(
    readonly c: Ctx2D,
    readonly zoom: number,
    readonly dpr: number,
    readonly camX: number,
    readonly camY: number,
    /** The canvas's size in device pixels. */
    readonly cw: number,
    readonly ch: number,
  ) {
    this.k = zoom * dpr;
    this.px = 1 / zoom;
    this.q = scaleBucket(this.k);
  }

  /** Draw in world pixels. */
  world(): void {
    this.c.setTransform(this.k, 0, 0, this.k, -this.camX * this.k, -this.camY * this.k);
  }

  /** Draw in CSS pixels from the canvas's top-left (text, and what must not scale with the zoom). */
  screen(): void {
    this.c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  /** A world point in CSS pixels. */
  sx(x: number): number {
    return (x - this.camX) * this.zoom;
  }

  sy(y: number): number {
    return (y - this.camY) * this.zoom;
  }

  /** The part of the world on screen, in world pixels. */
  get view(): { x: number; y: number; w: number; h: number } {
    return { x: this.camX, y: this.camY, w: this.cw / this.k, h: this.ch / this.k };
  }
}

/** A rounded rectangle as a subpath (arcs, not roundRect, so every browser and OffscreenCanvas draws it). */
export function rrect(p: Ctx2D | Path2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  p.moveTo(x + rr, y);
  p.lineTo(x + w - rr, y);
  p.arc(x + w - rr, y + rr, rr, -Math.PI / 2, 0);
  p.lineTo(x + w, y + h - rr);
  p.arc(x + w - rr, y + h - rr, rr, 0, Math.PI / 2);
  p.lineTo(x + rr, y + h);
  p.arc(x + rr, y + h - rr, rr, Math.PI / 2, Math.PI);
  p.lineTo(x, y + rr);
  p.arc(x + rr, y + rr, rr, Math.PI, Math.PI * 1.5);
  p.closePath();
}

/** A circle as a subpath. */
export function disc(p: Ctx2D | Path2D, x: number, y: number, r: number): void {
  p.moveTo(x + r, y);
  p.arc(x, y, r, 0, Math.PI * 2);
  p.closePath();
}

const HEX = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i;

/** '#rrggbb' at an alpha, as rgba(). */
export function rgba(hex: string, a: number): string {
  const m = HEX.exec(hex);
  if (!m) return hex;
  return `rgba(${parseInt(m[1] ?? '0', 16)},${parseInt(m[2] ?? '0', 16)},${parseInt(m[3] ?? '0', 16)},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
}

/** Pixels a side of a glow's image: it is soft, so it can be small and drawn at any size. */
const GLOW_PX = 64;
const glows = new Map<string, Sprite>();

/**
 * A light's glow: a radial fade from its colour to nothing, made once per colour and drawn with additive blending
 * (DESIGN §30.5: "a cached radial sprite; there is no shadowBlur per frame").
 */
export function glowOf(colour: string): Sprite {
  let s = glows.get(colour);
  if (!s) {
    const paint = surface(GLOW_PX, GLOW_PX);
    const c = ctxOf(paint);
    const h = GLOW_PX / 2;
    const g = c.createRadialGradient(h, h, 0, h, h, h);
    g.addColorStop(0, rgba(colour, 1));
    g.addColorStop(0.25, rgba(colour, 0.45));
    g.addColorStop(0.6, rgba(colour, 0.12));
    g.addColorStop(1, rgba(colour, 0));
    c.fillStyle = g;
    c.fillRect(0, 0, GLOW_PX, GLOW_PX);
    s = freeze(paint);
    glows.set(colour, s);
  }
  return s;
}

export interface LabelStyle {
  /** CSS pixels. */
  size: number;
  colour: string;
  weight?: number;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  /** A dark edge round the letters, so they read over anything. */
  outline?: boolean;
  /** A rounded plate behind the text, in this colour. */
  plate?: string;
}

const PLATE_PAD_X = 4;
const PLATE_PAD_Y = 2;
const PLATE_R = 4;
const OUTLINE_W = 3;
const OUTLINE_INK = 'rgba(5,8,12,0.9)';

/** Text at a CSS-pixel point (the frame's screen transform must be set). Returns its width in CSS pixels. */
export function label(c: Ctx2D, text: string, x: number, y: number, s: LabelStyle): number {
  c.font = `${s.weight ?? 600} ${s.size}px ${UI_FONT}`;
  c.textAlign = s.align ?? 'center';
  c.textBaseline = s.baseline ?? 'middle';
  const w = c.measureText(text).width;
  if (s.plate) {
    const left = c.textAlign === 'center' ? x - w / 2 : c.textAlign === 'right' || c.textAlign === 'end' ? x - w : x;
    const top = c.textBaseline === 'middle' ? y - s.size / 2 : c.textBaseline === 'bottom' ? y - s.size : y;
    c.fillStyle = s.plate;
    c.beginPath();
    rrect(c, left - PLATE_PAD_X, top - PLATE_PAD_Y, w + 2 * PLATE_PAD_X, s.size + 2 * PLATE_PAD_Y, PLATE_R);
    c.fill();
  }
  if (s.outline) {
    c.lineJoin = 'round';
    c.lineWidth = OUTLINE_W;
    c.strokeStyle = OUTLINE_INK;
    c.strokeText(text, x, y);
  }
  c.fillStyle = s.colour;
  c.fillText(text, x, y);
  return w;
}
