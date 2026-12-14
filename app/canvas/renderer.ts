// The room renderer (rebuild step 9.1; vector since M119, DESIGN §30.5, decision LK2): draws one frame of the Server
// Room into the stage canvas. Everything is drawn in world pixels (BALANCE.room.tilePx a tile) under one transform
// for the camera's zoom, with smoothing on, so the room is sharp at any zoom. In order: the ground outside, the room
// (its shadow, floor, the accent's glow along the walls, the walls), the vents and the Basement's bulb, the cables and
// the heat map, the machines, the air (smoke, mist, shimmer, sparks), the night, the status lights' glows (after the
// night, so they are what you see at 3 a.m.), the overlays and the floaters. It reads the game and the view and
// never changes either (CLAUDE.md rule 4).
import { BALANCE, type EraId, type LocationId } from '../../content/index';
import { effectiveEra, type Game } from '../../core/index';
import { daylight, hourOf } from '../../core/queries/energy';
import type { Camera, Overlay, Tool, Viewport } from '../view/state';
import { bulbAt, ERA_LOOK, FUSE, GROUND_DOT, ventHoles } from './art/room';
import { LED, type Light } from './art/entities';
import { ctxOf, disc, Frame, glowOf, rgba, rrect, surface, T, type Ctx2D, type Surface } from './frame';
import { drawEntities } from './layers/entities';
import type { Fx } from './layers/fx';
import { drawOverlay } from './layers/overlay';
import { paintOps, StaticLayer } from './layers/static';

const NIGHT = '3,6,16';
const NIGHT_MAX = 0.42;
const NOON = '255,224,170';
const NOON_MAX = 0.05;
const HALF = 0.5;
const FUSE_BLINK_MS = 220;
/** Raised floors (the Data Hall and the campus) get perforated vent panels by cooling units: the cold aisle. */
const VENT_ERAS: ReadonlySet<EraId> = new Set<EraId>([3, 4, 5]);
/** A light's glow is drawn only where it would be at least this many CSS pixels across. */
const GLOW_MIN_PX = 3;
/** Glows smaller than this (CSS pixels, radius) merge with their machine's others of the same colour. */
const MERGE_GLOW_PX = 10;
/** A merged glow reaches at most this many tiles from its middle. */
const MERGED_MAX_TILES = 0.6;
/** How bright the glows are by day, and how much the night adds. */
const GLOW_DAY = 0.4;
const GLOW_NIGHT = 0.6;

/** Floor tiles next to a cooling unit get perforated vent panels (the cold aisle), from the Data Hall on. */
function ventTiles(g: Game): { x: number; y: number }[] {
  const w = g.world;
  const { cols, rows } = w.room;
  const grid = new Uint8Array(cols * rows);
  for (const e of Object.values(w.entities)) {
    if (!BALANCE.entities[e.kind].cooling) continue;
    for (let y = Math.max(0, e.y - 1); y <= Math.min(rows - 1, e.y + 1); y++) {
      for (let x = Math.max(0, e.x - 1); x <= Math.min(cols - 1, e.x + 1); x++) grid[y * cols + x] = 1;
    }
  }
  const out: { x: number; y: number }[] = [];
  grid.forEach((v, i) => {
    if (v) out.push({ x: i % cols, y: Math.floor(i / cols) });
  });
  return out;
}

/**
 * What a frame shows: the camera and the canvas size, and what the player is doing (the overlay, the selection, the
 * tool in hand, the tile under the pointer).
 */
export interface Scene {
  camera: Camera;
  viewport: Viewport;
  overlay: Overlay;
  selection: number | null;
  tool: Tool;
  hover: { x: number; y: number } | null;
  /** Reduced motion (Settings): the traffic and the selection's pulse stand still. */
  still?: boolean;
  /** DEV (the debug window): each tile's temperature written on it. */
  temps?: boolean;
  /** The effects play (M112): off under Reduced motion and while the frame clock is frozen. */
  effects?: boolean;
}

/** The frame's timing (fan angles live in the entity layer). */
export interface FrameInfo {
  now: number;
  dtMs: number;
}

export class RoomRenderer {
  private readonly layer = new StaticLayer();
  private ventKey = '';
  private vents: { tiles: Path2D; holes: Path2D } | null = null;
  private ctx: Ctx2D | null = null;
  private ground: { key: string; tile: Surface; pattern: CanvasPattern | null } | null = null;
  /** Milliseconds the last frame took to draw, for the perf readout and the frame-budget check. */
  lastDrawMs = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly clock: () => number,
    /** The effects layer (./layers/fx.ts), fed by the tick. */
    private readonly fx: Fx | null = null,
  ) {}

  /** How many times the static layer has been built. */
  get staticPaints(): number {
    return this.layer.paints;
  }

  draw(g: Game, view: Scene, info: FrameInfo): void {
    const t0 = this.clock();
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(view.viewport.w * dpr));
    const ch = Math.max(1, Math.round(view.viewport.h * dpr));
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw;
      this.canvas.height = ch;
      this.ctx = null;
    }
    this.ctx ??= ctxOf(this.canvas);
    const c = this.ctx;
    const w = g.world;
    const era = effectiveEra(w);
    const look = ERA_LOOK[era];
    const cam = view.camera;
    const f = new Frame(c, cam.zoom, dpr, cam.x, cam.y, cw, ch);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = look.outside;
    c.fillRect(0, 0, cw, ch);
    f.world();
    this.drawGround(f, w.location);

    const art = this.layer.get({ cols: w.room.cols, rows: w.room.rows, era, location: w.location });
    paintOps(c, art.under, f.px);
    paintOps(c, art.floor, f.px);
    this.drawEdgeGlow(f, art.edge, look.accent);
    paintOps(c, art.walls, f.px);
    if (VENT_ERAS.has(era)) this.drawVents(g, f);
    const fuseOut = era === 1 && w.power.fuseTicks > 0;
    if (era === 1) this.drawBasement(g, f, info.now, fuseOut);

    const fx = this.fx;
    if (fx) {
      fx.on = view.effects === true;
      fx.update(g, info.dtMs);
    }
    drawOverlay(f, g, view, info.now, 'under');
    const lights = drawEntities(f, g, info.now, info.dtMs);
    // Smoke, mist, shimmer and sparks are in the room, so the night darkens them; floaters and markers stay readable.
    fx?.draw(f, 'room', info.now);
    const night = this.drawDaylight(g, f);
    this.drawLights(f, lights, night);
    drawOverlay(f, g, view, info.now, 'over');
    fx?.draw(f, 'top', info.now);
    c.globalAlpha = 1;
    this.lastDrawMs = this.clock() - t0;
  }

  /** The ground outside: the location's faint dot grid at the tiles' corners, as a pattern in world pixels. */
  private drawGround(f: Frame, loc: LocationId): void {
    const key = `${loc}:${f.q}`;
    if (!this.ground || this.ground.key !== key) {
      const side = T * f.q;
      const tile = surface(side, side);
      const tc = ctxOf(tile);
      tc.setTransform(f.q, 0, 0, f.q, 0, 0);
      tc.fillStyle = GROUND_DOT[loc];
      tc.beginPath();
      for (const [x, y] of [[0, 0], [T, 0], [0, T], [T, T]] as const) disc(tc, x, y, 1.4);
      tc.fill();
      this.ground = { key, tile, pattern: null };
    }
    const c = f.c;
    this.ground.pattern ??= c.createPattern(this.ground.tile, 'repeat');
    const pat = this.ground.pattern;
    if (!pat || typeof DOMMatrix === 'undefined') return;
    pat.setTransform(new DOMMatrix([1 / f.q, 0, 0, 1 / f.q, 0, 0]));
    const v = f.view;
    c.fillStyle = pat;
    c.fillRect(v.x - T, v.y - T, v.w + 2 * T, v.h + 2 * T);
  }

  /** The accent's glow just inside the walls: layered strokes along the floor's edge, clipped to the floor. */
  private drawEdgeGlow(f: Frame, edge: Path2D, accent: string): void {
    const c = f.c;
    c.save();
    c.clip(edge);
    for (const [width, a] of [[28, 0.03], [14, 0.045], [6, 0.08], [1.5, 0.3]] as const) {
      c.strokeStyle = rgba(accent, a);
      c.lineWidth = width;
      c.stroke(edge);
    }
    c.restore();
  }

  private drawVents(g: Game, f: Frame): void {
    const w = g.world;
    const key = `${w.room.cols}x${w.room.rows}:${Object.values(w.entities).map((e) => (BALANCE.entities[e.kind].cooling ? `${e.x},${e.y}` : '')).join(';')}`;
    if (key !== this.ventKey || !this.vents) {
      const tiles = new Path2D();
      const holes = new Path2D();
      for (const t of ventTiles(g)) {
        rrect(tiles, t.x * T + 3, t.y * T + 3, T - 6, T - 6, 4);
        ventHoles(holes, t.x, t.y);
      }
      this.vents = { tiles, holes };
      this.ventKey = key;
    }
    const c = f.c;
    c.fillStyle = 'rgba(34,195,238,0.06)';
    c.fill(this.vents.tiles);
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.fill(this.vents.holes);
  }

  /** The bulb (it goes out with the fuse) and its warm light, and the fuse box's light, which flashes while it's blown. */
  private drawBasement(g: Game, f: Frame, now: number, out: boolean): void {
    const w = g.world;
    const c = f.c;
    const b = bulbAt(w.room.cols);
    if (!out) {
      const r = T * 4.5;
      c.globalCompositeOperation = 'lighter';
      c.globalAlpha = 0.14;
      c.drawImage(glowOf('#ffc878'), b.x - r, b.y - r, 2 * r, 2 * r);
      c.globalAlpha = 1;
      c.globalCompositeOperation = 'source-over';
    }
    c.fillStyle = out ? '#4d463d' : '#fff1c2';
    c.beginPath();
    disc(c, b.x, b.y, 3.5);
    c.fill();
    c.fillStyle = '#4a3c32';
    c.beginPath();
    rrect(c, FUSE.x, FUSE.y, FUSE.w, FUSE.h, 2);
    c.fill();
    const blink = out && Math.floor(now / FUSE_BLINK_MS) % 2 === 0;
    c.fillStyle = out ? (blink ? LED.red : LED.redDim) : LED.on;
    c.beginPath();
    disc(c, FUSE.x + FUSE.w - 4, FUSE.y + FUSE.h / 2, 1.8);
    c.fill();
  }

  /** The whole view darkens at night and warms a little at midday. Returns how dark it is (0 day, 1 midnight). */
  private drawDaylight(g: Game, f: Frame): number {
    const sun = daylight(hourOf(g.world.tick));
    const night = sun > HALF ? 0 : 1 - sun * 2;
    const a = sun > HALF ? (sun - HALF) * 2 * NOON_MAX : night * NIGHT_MAX;
    if (a <= 0) return night;
    const c = f.c;
    c.save();
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = `rgba(${sun > HALF ? NOON : NIGHT},${a.toFixed(3)})`;
    c.fillRect(0, 0, f.cw, f.ch);
    c.restore();
    return night;
  }

  /**
   * The status lights' glows, added over everything in the room: a little by day, a lot at night. Zoomed out, a
   * machine's small glows of one colour overlap anyway, so they are drawn as one (M120): at their middle, as big as
   * their light together. A full room has hundreds of lights, and each glow is an image to draw.
   */
  private drawLights(f: Frame, lights: readonly Light[], night: number): void {
    if (!lights.length) return;
    const c = f.c;
    const grow = 1 + HALF * night;
    c.globalCompositeOperation = 'lighter';
    c.globalAlpha = GLOW_DAY + GLOW_NIGHT * night;
    const merged = new Map<string, { x: number; y: number; n: number; r: number; colour: string }>();
    for (const l of lights) {
      const r = l.r * grow;
      if (r * f.zoom < GLOW_MIN_PX) continue;
      if (r * f.zoom >= MERGE_GLOW_PX) {
        c.drawImage(glowOf(l.colour), l.x - r, l.y - r, 2 * r, 2 * r);
        continue;
      }
      const key = `${Math.floor(l.x / T)},${Math.floor(l.y / T)},${l.colour}`;
      const m = merged.get(key);
      if (m) {
        m.x += l.x;
        m.y += l.y;
        m.n += 1;
        m.r = Math.max(m.r, r);
      } else merged.set(key, { x: l.x, y: l.y, n: 1, r, colour: l.colour });
    }
    for (const m of merged.values()) {
      // n glows of radius r give about the light of one of radius r·√n.
      const r = Math.min(m.r * Math.sqrt(m.n), T * MERGED_MAX_TILES);
      c.drawImage(glowOf(m.colour), m.x / m.n - r, m.y / m.n - r, 2 * r, 2 * r);
    }
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }
}
