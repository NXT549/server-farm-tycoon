// The room renderer (rebuild step 9.1, docs/ARCHITECTURE.md §2.3, DESIGN §27.6): draws one frame of the Server
// Room into the stage canvas. Everything is painted in logical pixels (LP per tile) under one transform that maps
// them to device pixels, with smoothing off, so the art stays hard-edged at every zoom step. The static layer
// (floor, walls, decor) is a cached image; what changes while you play is drawn on top each frame. It reads the
// game and the view and never changes either (CLAUDE.md rule 4).
import { BALANCE } from '../../content/index';
import { effectiveEra, type Game } from '../../core/index';
import { daylight, hourOf } from '../../core/queries/energy';
import type { Camera, Overlay, Tool, Viewport } from '../view/state';
import { bulbAt, FUSE, lookOf, ventTile, type Look } from './art/room';
import { drawEntities, type EntityArtCtx } from './layers/entities';
import type { Fx } from './layers/fx';
import { drawOverlay } from './layers/overlay';
import { groundSurface, StaticLayer } from './layers/static';
import { ctxOf, LP, Painter } from './px';

const T = BALANCE.room.tilePx;
/** World pixels per logical pixel (BALANCE.room.tilePx / LP: 3 at the 48 px tile). */
const WORLD_PER_LP = T / LP;
const NIGHT = 'rgba(8,16,40,'; // the dark tint's colour; its strength follows the hour
const NIGHT_MAX = 0.3;
const NOON = 'rgba(255,224,160,';
const NOON_MAX = 0.06;
const HALF = 0.5;
const FUSE_BLINK_MS = 220;
/** Perforated floor vents are a raised-floor thing: the Data Hall's (the campus is carpeted). */
const VENT_LOOKS: ReadonlySet<Look> = new Set<Look>(['hall']);

/** Floor tiles next to a cooling unit get perforated vent panels (the cold aisle), from the Data Hall on. */
function ventMask(g: Game): Uint8Array {
  const w = g.world;
  const { cols, rows } = w.room;
  const grid = new Uint8Array(cols * rows);
  for (const e of Object.values(w.entities)) {
    if (!BALANCE.entities[e.kind].cooling) continue;
    for (let y = Math.max(0, e.y - 1); y <= Math.min(rows - 1, e.y + 1); y++) {
      for (let x = Math.max(0, e.x - 1); x <= Math.min(cols - 1, e.x + 1); x++) grid[y * cols + x] = 1;
    }
  }
  return grid;
}

/**
 * What a frame shows: the camera and the canvas size, and what the player is doing (the overlay, the selection, the
 * tool in hand, the tile under the pointer). The Server Room passes the view's; the HQ window's Room view passes a
 * camera that fits the room and nothing in hand.
 */
export interface Scene {
  camera: Camera;
  viewport: Viewport;
  overlay: Overlay;
  selection: number | null;
  tool: Tool;
  hover: { x: number; y: number } | null;
  /** Reduced motion (Settings): selection boxes stand still. */
  still?: boolean;
  /** DEV (the debug window): each tile's temperature written on it. */
  temps?: boolean;
  /** The effects play (M112): off under Reduced motion and while the frame clock is frozen. */
  effects?: boolean;
}

/** The frame's timing and the per-frame state the art animates with (fan angles live in the entity layer). */
export interface FrameInfo {
  now: number;
  dtMs: number;
}

export class RoomRenderer {
  private readonly layer = new StaticLayer();
  private ventKey = '';
  private vents: Uint8Array = new Uint8Array(0);
  /** Milliseconds the last frame took to draw, for the perf readout and the frame-budget check. */
  lastDrawMs = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly clock: () => number,
    /** The effects layer (./layers/fx.ts), fed by the tick: the Server Room's canvas has one, the HQ window's none. */
    private readonly fx: Fx | null = null,
  ) {}

  /** How many times the static layer has been painted. */
  get staticPaints(): number {
    return this.layer.paints;
  }

  draw(g: Game, view: Scene, f: FrameInfo): void {
    const t0 = this.clock();
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(view.viewport.w * dpr));
    const ch = Math.max(1, Math.round(view.viewport.h * dpr));
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
    }
    const c = ctxOf(this.canvas);
    const w = g.world;
    const look = lookOf(effectiveEra(w));
    // One transform for the whole room: logical pixels → device pixels, the origin on whole device pixels.
    const cam = view.camera;
    const s = WORLD_PER_LP * cam.zoom * dpr;
    const ox = Math.round(-cam.x * cam.zoom * dpr);
    const oy = Math.round(-cam.y * cam.zoom * dpr);
    c.setTransform(s, 0, 0, s, ox, oy);
    // The ground outside, repeated under the whole view (a pattern scales with the transform, smoothing off).
    const ground = c.createPattern(groundSurface(w.location), 'repeat');
    if (ground) {
      c.fillStyle = ground;
      c.fillRect(-ox / s, -oy / s, cw / s, ch / s);
    }
    const img = this.layer.get({ cols: w.room.cols, rows: w.room.rows, look, location: w.location });
    c.drawImage(img.surface, -img.ox, -img.oy);

    const p = new Painter(c);
    if (VENT_LOOKS.has(look)) this.drawVents(g, p);
    if (look === 'basement') this.drawBasement(g, p, f.now);
    const art: EntityArtCtx = { now: f.now, dtMs: f.dtMs, look };
    const fx = this.fx;
    if (fx) {
      fx.on = view.effects === true;
      fx.update(g, f.dtMs);
    }
    drawOverlay(p, g, view, f.now, 'under');
    drawEntities(p, g, art);
    // Smoke, mist, shimmer and sparks are in the room, so the night darkens them; floaters and markers stay readable.
    fx?.draw(p, 'room', f.now);
    this.drawDaylight(g, p, { x: -ox / s, y: -oy / s, w: cw / s, h: ch / s });
    drawOverlay(p, g, view, f.now, 'over');
    fx?.draw(p, 'top', f.now);
    this.lastDrawMs = this.clock() - t0;
  }

  private drawVents(g: Game, p: Painter): void {
    const w = g.world;
    const key = `${w.room.cols}x${w.room.rows}:${Object.values(w.entities).map((e) => (BALANCE.entities[e.kind].cooling ? `${e.x},${e.y}` : '')).join(';')}`;
    if (key !== this.ventKey) {
      this.vents = ventMask(g);
      this.ventKey = key;
    }
    const cols = w.room.cols;
    for (let i = 0; i < this.vents.length; i++) {
      if (!this.vents[i]) continue;
      p.at((i % cols) * LP, Math.floor(i / cols) * LP);
      ventTile(p);
    }
    p.at(0, 0);
  }

  /** The bulb on its cord (it goes out with the fuse) and the fuse box's light, which flashes while it's blown. */
  private drawBasement(g: Game, p: Painter, now: number): void {
    const w = g.world;
    const out = w.power.fuseTicks > 0;
    const b = bulbAt(w.room.cols);
    p.at(0, 0);
    p.v(b.x, -LP + 6, b.y + LP - 8, 'k');
    p.rect(b.x - 1, b.y - 2, 3, 1, 'g');
    p.rect(b.x - 1, b.y - 1, 3, 3, out ? 'g' : 'y');
    if (!out) p.px(b.x, b.y, 'w');
    const blink = out && Math.floor(now / FUSE_BLINK_MS) % 2 === 0;
    p.px(FUSE.x + FUSE.light.x, FUSE.y + FUSE.light.y, blink ? 'r' : out ? 'm' : 'e');
  }

  /** v0.8 (DESIGN §22.5): the room darkens at night and warms a little at midday, so the clock shows. */
  /** The whole view darkens at night and warms a little at midday (the ground too, so the room stays in its light). */
  private drawDaylight(g: Game, p: Painter, r: { x: number; y: number; w: number; h: number }): void {
    const sun = daylight(hourOf(g.world.tick));
    const a = sun > HALF ? (sun - HALF) * 2 * NOON_MAX : (1 - sun * 2) * NIGHT_MAX;
    if (a <= 0) return;
    p.at(0, 0);
    p.tint(r.x, r.y, r.w, r.h, `${sun > HALF ? NOON : NIGHT}${a.toFixed(3)})`);
  }
}
