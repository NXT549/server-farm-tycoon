// The overlay layer (rebuild step 9.2; vector since M119, DESIGN §30.5): what sits under and over the machines.
// Under: the cables, curves in their cluster's colour with traffic flowing along them, faster the busier the cluster
// (M99's open "session flow"), and the heat map, a smooth field of the tiles' temperatures. Over: the power map
// (each source's reach as a soft disc, each draw as a bar, and their watts when zoomed in), the selection's ring and
// cooling reach, the hover, the placement ghost (translucent, its footprint tinted good or bad) and the cable ghost.
// The ghost's reason is the canvas's tooltip (app/ui/Stage.tsx), so it reads as the refusal the click would get.
import { BALANCE, type EntityKind } from '../../../content/index';
import { check, clusterOf, derive, entityAt, effectiveEra, type Game } from '../../../core/index';
import { rawClusterCompute } from '../../../core/queries/network';
import { serverWatts } from '../../../core/queries/power';
import { cableCost } from '../../../core/queries/prices';
import { cableLength } from '../../../core/derived/topology';
import { entityWatts } from '../../../core/queries/stats';
import { formatMoney } from '../../text/format';
import { clusterColor } from '../../view/palette';
import { ERA_LOOK } from '../art/room';
import { ctxOf, glowOf, HALF_T, label, rgba, rrect, surface, T, type Frame, type Surface } from '../frame';
import type { Scene } from '../renderer';
import { drawGhost, ghostOf } from './entities';

const GOOD = '#3fb950';
const BAD = '#f85149';
const COOL = '#22c3ee';
const SOURCE = '#22c3ee';
const DRAW = '#f5a524';
const GHOST_ALPHA = 0.55;
const KILO = 1000;
const TEN = 10;
const MS_PER_SECOND = 1000;
/** Labels show once a tile is this many CSS pixels: below it they would cover each other. */
const LABEL_FROM_PX = 30;

// ---- Cables ----

/** A cable's curve: from the middle of one tile to the middle of the other, sagging a little like a real one. */
export function cableCurve(ax: number, ay: number, bx: number, by: number): { x0: number; y0: number; cx: number; cy: number; x1: number; y1: number } {
  const x0 = ax * T + HALF_T;
  const y0 = ay * T + HALF_T;
  const x1 = bx * T + HALF_T;
  const y1 = by * T + HALF_T;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  // The bend's side: downward, or to the right for a cable that runs straight down.
  let nx = -dy / len;
  let ny = dx / len;
  if (ny < 0 || (ny === 0 && nx < 0)) {
    nx = -nx;
    ny = -ny;
  }
  const sag = Math.min(len * 0.12, T * 0.5);
  return { x0, y0, cx: (x0 + x1) / 2 + nx * sag, cy: (y0 + y1) / 2 + ny * sag, x1, y1 };
}

function addCurve(p: Path2D, k: ReturnType<typeof cableCurve>): void {
  p.moveTo(k.x0, k.y0);
  p.quadraticCurveTo(k.cx, k.cy, k.x1, k.y1);
}

/** Traffic's speed along a cable, in world pixels a second, by how full its cluster is (0–1). */
const FLOW_IDLE = 14;
const FLOW_FULL = 60;
const FLOW_DASH: readonly number[] = [3, 9];

/** How full a cluster is: its servers online over its slots. */
function fullness(g: Game, racks: readonly number[]): number {
  let slots = 0;
  let on = 0;
  for (const id of racks) {
    for (const s of g.world.entities[id]?.slots ?? []) {
      slots += 1;
      if (s?.status === 'online') on += 1;
    }
  }
  return slots > 0 ? on / slots : 0;
}

/** The cables' paths, by colour, and their traffic, by cluster: built once a tick, not once a frame (M120). */
interface Wiring {
  key: string;
  world: Game['world'];
  under: Path2D;
  byColour: Map<string, Path2D>;
  flows: Map<number, { path: Path2D; speed: number; colour: string }>;
}
let wiring: Wiring | null = null;

function wiringOf(g: Game): Wiring {
  const w = g.world;
  // Placing, cabling, upgrading and every tick (servers fail and come back) can change the paths or the traffic.
  const key = `${w.rev.layout}:${w.rev.topology}:${w.rev.mods}:${w.tick}`;
  if (wiring && wiring.world === w && wiring.key === key) return wiring;
  const d = derive(g);
  const m = d.mods;
  const under = new Path2D();
  const byColour = new Map<string, Path2D>();
  const flows = new Map<number, { path: Path2D; speed: number; colour: string }>();
  const working = new Map<number, boolean>();
  for (const c of Object.values(w.cables)) {
    const a = w.entities[c.a];
    const b = w.entities[c.b];
    if (!a || !b) continue;
    const curve = cableCurve(a.x, a.y, b.x, b.y);
    addCurve(under, curve);
    const cl = clusterOf(d, a.id) ?? clusterOf(d, b.id);
    const colour = cl ? clusterColor(cl.id) : '#6b7c8f';
    let p = byColour.get(colour);
    if (!p) {
      p = new Path2D();
      byColour.set(colour, p);
    }
    addCurve(p, curve);
    if (!cl) continue;
    let works = working.get(cl.id);
    if (works === undefined) {
      works = rawClusterCompute(g, cl, m) > 0;
      working.set(cl.id, works);
    }
    if (!works) continue;
    let flow = flows.get(cl.id);
    if (!flow) {
      flow = { path: new Path2D(), speed: FLOW_IDLE + (FLOW_FULL - FLOW_IDLE) * fullness(g, cl.racks), colour };
      flows.set(cl.id, flow);
    }
    addCurve(flow.path, curve);
  }
  wiring = { key, world: w, under, byColour, flows };
  return wiring;
}

function cables(f: Frame, g: Game, now: number): void {
  if (!Object.keys(g.world.cables).length) return;
  const { under, byColour, flows } = wiringOf(g);
  const c = f.c;
  c.lineCap = 'round';
  c.strokeStyle = 'rgba(0,0,0,0.55)';
  c.lineWidth = 5;
  c.stroke(under);
  c.lineWidth = 2.4;
  for (const [colour, p] of byColour) {
    c.strokeStyle = colour;
    c.stroke(p);
  }
  // Traffic: bright dashes running along each working cable.
  c.lineWidth = 1.6;
  c.setLineDash([...FLOW_DASH]);
  for (const flow of flows.values()) {
    c.lineDashOffset = -((now / MS_PER_SECOND) * flow.speed);
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.stroke(flow.path);
  }
  c.setLineDash([]);
  c.lineDashOffset = 0;
  c.lineCap = 'butt';
}

// ---- The heat map ----

type Rgba = readonly [number, number, number, number];
const BLUE = [88, 166, 255] as const;
const YELLOW = [227, 179, 65] as const;
const ORANGE = [255, 140, 40] as const;
const RED = [248, 60, 50] as const;
const BYTE = 255;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/**
 * A temperature's colour on the heat map: blue where it is cool, clear in the comfortable band, then yellow, orange
 * and red to critical, stronger past it. Alpha 0–1.
 */
export function heatColour(t: number): Rgba {
  const H = BALANCE.heat;
  const clear = (H.ambient + H.warn) / 2;
  if (t <= clear) {
    const k = clamp01((clear - t) / Math.max(1, clear - H.ambient));
    return [BLUE[0], BLUE[1], BLUE[2], 0.22 * k];
  }
  if (t < H.warn) {
    const k = clamp01((t - clear) / Math.max(1, H.warn - clear));
    return [YELLOW[0], YELLOW[1], YELLOW[2], 0.28 * k];
  }
  const k = clamp01((t - H.warn) / Math.max(1, H.crit - H.warn));
  const past = t >= H.crit ? 0.12 : 0;
  return [lerp(ORANGE[0], RED[0], k), lerp(ORANGE[1], RED[1], k), lerp(ORANGE[2], RED[2], k), 0.34 + 0.22 * k + past];
}

let heatSurface: Surface | null = null;

function heatMap(f: Frame, g: Game): void {
  const r = g.world.room;
  if (!heatSurface || heatSurface.width !== r.cols || heatSurface.height !== r.rows) heatSurface = surface(r.cols, r.rows);
  const hc = ctxOf(heatSurface);
  const img = hc.createImageData(r.cols, r.rows);
  r.temps.forEach((t, i) => {
    const [cr, cg, cb, a] = heatColour(t);
    img.data[i * 4] = cr;
    img.data[i * 4 + 1] = cg;
    img.data[i * 4 + 2] = cb;
    img.data[i * 4 + 3] = Math.round(a * BYTE);
  });
  hc.putImageData(img, 0, 0);
  // One pixel a tile, scaled up with smoothing: the tiles blend into a field.
  const c = f.c;
  c.imageSmoothingEnabled = true;
  c.drawImage(heatSurface, 0, 0, r.cols * T, r.rows * T);
}

// ---- The power map ----

function wattsText(watts: number): string {
  if (watts >= TEN * KILO) return `${Math.round(watts / KILO)}kW`;
  if (watts >= KILO) return `${(watts / KILO).toFixed(1)}kW`;
  return `${Math.round(watts)}W`;
}

/** The power map (P): each source's reach as a soft disc, each machine's draw as a bar, and their watts zoomed in. */
function powerMap(f: Frame, g: Game): void {
  const w = g.world;
  const m = derive(g).mods;
  const rows: { x: number; y: number; cap: number; watts: number }[] = [];
  let most = 1;
  for (const e of Object.values(w.entities)) {
    const cap = BALANCE.entities[e.kind].capacityW;
    let watts = entityWatts(e.kind);
    for (const s of e.slots ?? []) if (s && s.status === 'online') watts += serverWatts(s, e, m);
    if (cap <= 0 && watts <= 0) continue;
    rows.push({ x: e.x, y: e.y, cap, watts });
    most = Math.max(most, watts);
  }
  const c = f.c;
  c.globalCompositeOperation = 'lighter';
  const disc = glowOf(SOURCE);
  for (const r of rows) if (r.cap > 0) c.drawImage(disc, r.x * T - T * 0.6, r.y * T - T * 0.6, T * 2.2, T * 2.2);
  c.globalCompositeOperation = 'source-over';
  const bars = new Path2D();
  const track = new Path2D();
  for (const r of rows) {
    if (r.cap > 0) continue;
    rrect(track, r.x * T + 6, r.y * T + T - 5, T - 12, 3, 1.5);
    rrect(bars, r.x * T + 6, r.y * T + T - 5, Math.max(3, (T - 12) * (r.watts / most)), 3, 1.5);
  }
  c.fillStyle = 'rgba(0,0,0,0.6)';
  c.fill(track);
  c.fillStyle = DRAW;
  c.fill(bars);
  if (T * f.zoom < LABEL_FROM_PX) return;
  f.screen();
  const size = Math.min(12, 9 + f.zoom * 1.5);
  for (const r of rows) {
    const text = r.cap > 0 ? `+${wattsText(r.cap)}` : wattsText(r.watts);
    label(c, text, f.sx(r.x * T + HALF_T), f.sy(r.y * T + T - 13), { size, colour: r.cap > 0 ? SOURCE : DRAW, plate: 'rgba(5,8,12,0.78)' });
  }
  f.world();
}

// ---- The selection, the hover and the ghosts ----

/** The reach of a cooling unit: a dashed square, faintly filled. */
function reach(f: Frame, kind: EntityKind, x: number, y: number): void {
  const r = BALANCE.entities[kind].radius;
  if (r <= 0) return;
  const c = f.c;
  const p = new Path2D();
  rrect(p, (x - r) * T + 2, (y - r) * T + 2, (2 * r + 1) * T - 4, (2 * r + 1) * T - 4, 8);
  c.fillStyle = rgba(COOL, 0.05);
  c.fill(p);
  c.strokeStyle = rgba(COOL, 0.6);
  c.lineWidth = 1.5 * f.px;
  c.setLineDash([6 * f.px, 5 * f.px]);
  c.stroke(p);
  c.setLineDash([]);
}

/** A ring round a tile, with a soft glow: the selection (in the accent), a ghost's footprint, the cable's first end. */
export function ring(f: Frame, x: number, y: number, colour: string, glow: number): void {
  const c = f.c;
  const p = new Path2D();
  rrect(p, x * T - 2, y * T - 2, T + 4, T + 4, 9);
  c.strokeStyle = rgba(colour, 0.22 * glow);
  c.lineWidth = 7 * f.px;
  c.stroke(p);
  c.strokeStyle = colour;
  c.lineWidth = 2 * f.px;
  c.stroke(p);
}

function footprint(f: Frame, x: number, y: number, colour: string): void {
  const p = new Path2D();
  rrect(p, x * T + 1, y * T + 1, T - 2, T - 2, 7);
  f.c.fillStyle = rgba(colour, 0.2);
  f.c.fill(p);
}

const PULSE_MS = 1400;

/** The cable tool: the first node marked, and a line to the pointer, green if a cable can go there. */
function cableGhost(f: Frame, g: Game, view: Scene, now: number): void {
  const tool = view.tool;
  if (tool.kind !== 'cable') return;
  const w = g.world;
  const hover = view.hover;
  const from = tool.from !== null ? w.entities[tool.from] : undefined;
  const target = hover ? entityAt(g, hover.x, hover.y) : undefined;
  const glow = 0.75 + 0.25 * Math.sin((now / PULSE_MS) * Math.PI * 2);
  if (from) ring(f, from.x, from.y, COOL, glow);
  if (!hover) return;
  if (!from) {
    if (target && (target.slots || target.kind === 'netSwitch')) ring(f, target.x, target.y, GOOD, glow);
    return;
  }
  const ok = target !== undefined && check(g, { t: 'link', a: from.id, b: target.id }) === null;
  const c = f.c;
  const p = new Path2D();
  addCurve(p, cableCurve(from.x, from.y, hover.x, hover.y));
  c.lineCap = 'round';
  c.strokeStyle = ok ? GOOD : BAD;
  c.lineWidth = 2.5 * f.px;
  c.setLineDash([7 * f.px, 6 * f.px]);
  c.lineDashOffset = -(now / MS_PER_SECOND) * 30 * f.px;
  c.stroke(p);
  c.setLineDash([]);
  c.lineDashOffset = 0;
  c.lineCap = 'butt';
  if (ok && target) {
    const text = `${formatMoney(cableCost(cableLength(from, target), derive(g).mods))} · ${cableLength(from, target)} tiles`;
    f.screen();
    label(c, text, f.sx(hover.x * T + HALF_T), f.sy(hover.y * T) - 12, { size: 12, colour: GOOD, plate: 'rgba(5,8,12,0.85)' });
    f.world();
  }
}

/** The item in hand at the pointer: its footprint green where it can go and red where it can't, the item translucent. */
function placeGhost(f: Frame, g: Game, view: Scene): void {
  const tool = view.tool;
  const hover = view.hover;
  if (tool.kind !== 'build' || !hover) return;
  const ok = check(g, { t: 'place', kind: tool.item, x: hover.x, y: hover.y }) === null;
  reach(f, tool.item, hover.x, hover.y);
  footprint(f, hover.x, hover.y, ok ? GOOD : BAD);
  const c = f.c;
  const was = c.globalAlpha;
  c.globalAlpha = was * GHOST_ALPHA;
  drawGhost(f, ghostOf(tool.item, hover.x, hover.y));
  c.globalAlpha = was;
  ring(f, hover.x, hover.y, ok ? GOOD : BAD, 0.6);
}

/** DEV: each tile's temperature, rounded (the debug window's Show temperatures). */
function temps(f: Frame, g: Game): void {
  const { cols, rows, temps: t } = g.world.room;
  f.screen();
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      label(f.c, String(Math.round(t[y * cols + x] ?? 0)), f.sx(x * T + HALF_T), f.sy(y * T + HALF_T), { size: 10, colour: '#e6edf3', outline: true });
    }
  }
  f.world();
}

function hoverBox(f: Frame, x: number, y: number): void {
  const p = new Path2D();
  rrect(p, x * T + 1.5, y * T + 1.5, T - 3, T - 3, 7);
  f.c.strokeStyle = 'rgba(230,237,243,0.35)';
  f.c.lineWidth = 1.5 * f.px;
  f.c.stroke(p);
}

export type OverlayPhase = 'under' | 'over';

export function drawOverlay(f: Frame, g: Game, view: Scene, clock: number, phase: OverlayPhase): void {
  // Reduced motion: the traffic and the pulses stand still.
  const now = view.still ? 0 : clock;
  const w = g.world;
  if (phase === 'under') {
    cables(f, g, now);
    if (view.overlay === 'heat') heatMap(f, g);
    return;
  }
  if (view.overlay === 'power') powerMap(f, g);
  if (view.temps) temps(f, g);
  const sel = view.selection;
  const e = sel === null ? undefined : w.entities[sel];
  if (e) {
    reach(f, e.kind, e.x, e.y);
    ring(f, e.x, e.y, ERA_LOOK[effectiveEra(w)].accent, 0.75 + 0.25 * Math.sin((now / PULSE_MS) * Math.PI * 2));
  }
  const tool = view.tool;
  const hover = view.hover;
  if (tool.kind === 'cable') cableGhost(f, g, view, now);
  else if (tool.kind === 'build') placeGhost(f, g, view);
  else if (hover && hover.x >= 0 && hover.y >= 0 && hover.x < w.room.cols && hover.y < w.room.rows && !(e && e.x === hover.x && e.y === hover.y)) {
    hoverBox(f, hover.x, hover.y);
  }
}

