// The overlay layer (rebuild step 9.2, DESIGN §27.6): what sits under and over the machines. Under: the cables and
// the heat map. Over: the power map, the selection's marching ants and cooling radius, the hover box, the placement
// ghost (the item at half strength, green where it can go and red where it can't) and the cable ghost. The ghost's
// reason is the canvas's tooltip (app/ui/Stage.tsx), so it reads as the refusal the click would get.
import { BALANCE, type EntityKind } from '../../../content/index';
import { check, clusterOf, derive, entityAt, type Game } from '../../../core/index';
import { rawClusterCompute } from '../../../core/queries/network';
import { serverWatts } from '../../../core/queries/power';
import { cableCost } from '../../../core/queries/prices';
import { cableLength } from '../../../core/derived/topology';
import { entityWatts } from '../../../core/queries/stats';
import { formatMoney } from '../../text/format';
import { clusterColor } from '../../view/palette';
import { paintEntity } from '../art/entities';
import { drawLabel, textWidth } from '../font';
import type { FlatKey } from '../../icons/shade';
import { linePoints, LP, type Painter } from '../px';
import type { Scene } from '../renderer';
import { ghostOf, STILL } from './entities';

const ANTS_MS = 120; // the marching ants move a pixel this often
const ANT = 2; // dash length
const PULSE_MS = 900; // a data pulse's trip along a cable
const PULSES = 2;
const PULSE_SPREAD = 0.13; // cables out of step with each other
const GHOST_ALPHA = 0.6;
const OK_TINT = 'rgba(0,255,0,0.22)';
const BAD_TINT = 'rgba(255,0,0,0.26)';
const POWER_PLATE = 'rgba(0,0,0,0.6)';
const KILO = 1000;
const TEN = 10;

/** Marching ants around a box: a dashed one-pixel border whose dashes walk with the clock. */
export function ants(p: Painter, x: number, y: number, w: number, h: number, now: number, on: FlatKey = 'w', off: FlatKey = 'k'): void {
  const step = Math.floor(now / ANTS_MS);
  const per = 2 * (w + h - 2);
  for (let i = 0; i < per; i++) {
    const col = Math.floor((i + step) / ANT) % 2 ? on : off;
    let px: number;
    let py: number;
    if (i < w) [px, py] = [x + i, y];
    else if (i < w + h - 1) [px, py] = [x + w - 1, y + (i - w + 1)];
    else if (i < 2 * w + h - 2) [px, py] = [x + w - 1 - (i - (w + h - 1)) - 1, y + h - 1];
    else [px, py] = [x, y + h - 1 - (i - (2 * w + h - 2)) - 1];
    p.px(px, py, col);
  }
}

/** Every other pixel round a box: the reach of a cooling unit. */
function dotted(p: Painter, x: number, y: number, w: number, h: number, col: FlatKey): void {
  for (let i = 0; i < w; i += 2) {
    p.px(x + i, y, col);
    p.px(x + i, y + h - 1, col);
  }
  for (let j = 0; j < h; j += 2) {
    p.px(x, y + j, col);
    p.px(x + w - 1, y + j, col);
  }
}

function radius(p: Painter, kind: EntityKind, x: number, y: number): void {
  const r = BALANCE.entities[kind].radius;
  if (r <= 0) return;
  dotted(p, (x - r) * LP, (y - r) * LP, (2 * r + 1) * LP, (2 * r + 1) * LP, 'c');
}

/** Heat map (H): blue where it is cool, clear in the comfortable band, then yellow, orange and red to critical. */
export function heatTint(t: number): string | null {
  const H = BALANCE.heat;
  const clear = (H.ambient + H.warn) / 2;
  if (t < (H.ambient + clear) / 2) return 'rgba(0,0,255,0.30)';
  if (t < clear) return 'rgba(0,0,255,0.15)';
  if (t < (clear + H.warn) / 2) return null;
  if (t < H.warn) return 'rgba(255,255,0,0.22)';
  if (t < (H.warn + H.crit) / 2) return 'rgba(255,128,0,0.38)';
  if (t < H.crit) return 'rgba(255,0,0,0.42)';
  return 'rgba(255,0,0,0.6)';
}

function heatMap(p: Painter, g: Game): void {
  const r = g.world.room;
  r.temps.forEach((t, i) => {
    const tint = heatTint(t);
    if (tint) p.tint((i % r.cols) * LP, Math.floor(i / r.cols) * LP, LP, LP, tint);
  });
}

/** v0.9 cables (DESIGN §23.1): under the racks in their cluster's colour, with data pulses while it works. */
function cables(p: Painter, g: Game, now: number): void {
  const w = g.world;
  const list = Object.values(w.cables);
  if (!list.length) return;
  const d = derive(g);
  const m = d.mods;
  for (const c of list) {
    const a = w.entities[c.a];
    const b = w.entities[c.b];
    if (!a || !b) continue;
    const cl = clusterOf(d, a.id) ?? clusterOf(d, b.id);
    const col = cl ? clusterColor(cl.id) : 'g';
    const half = LP / 2;
    const pts = linePoints(a.x * LP + half, a.y * LP + half, b.x * LP + half, b.y * LP + half);
    for (const [x, y] of pts) p.px(x, y + 1, 'k');
    p.line(a.x * LP + half, a.y * LP + half, b.x * LP + half, b.y * LP + half, col);
    if (!cl || rawClusterCompute(g, cl, m) <= 0) continue;
    for (let i = 0; i < PULSES; i++) {
      const t = (((now / PULSE_MS + i / PULSES + c.id * PULSE_SPREAD) % 1) + 1) % 1;
      const pt = pts[Math.floor(t * pts.length)];
      if (pt) p.px(pt[0], pt[1], 'w');
    }
  }
}

function wattsText(watts: number): string {
  if (watts >= TEN * KILO) return `${Math.round(watts / KILO)}k`;
  if (watts >= KILO) return `${(watts / KILO).toFixed(1)}k`;
  return `${Math.round(watts)}W`;
}

/** The power map (P): each machine's draw, and each PDU's and substation's capacity, in the small font. */
function powerMap(p: Painter, g: Game): void {
  const w = g.world;
  const m = derive(g).mods;
  for (const e of Object.values(w.entities)) {
    const cap = BALANCE.entities[e.kind].capacityW;
    let watts = entityWatts(e.kind);
    for (const s of e.slots ?? []) if (s && s.status === 'online') watts += serverWatts(s, e, m);
    const text = cap > 0 ? `+${wattsText(cap)}` : watts > 0 ? wattsText(watts) : '';
    if (!text) continue;
    const tw = textWidth(text, 'small');
    const x = e.x * LP + Math.floor((LP - tw) / 2);
    const y = e.y * LP + LP - 7;
    p.tint(x - 1, y - 1, tw + 2, 7, POWER_PLATE);
    drawLabel(p.c, text, x, y, cap > 0 ? 'c' : 'y', 'k', 'small');
  }
}

/** The cable tool: the first node marked, and a line to the pointer, green if a cable can go there. */
function cableGhost(p: Painter, g: Game, view: Scene, now: number): void {
  const tool = view.tool;
  if (tool.kind !== 'cable') return;
  const w = g.world;
  const hover = view.hover;
  const from = tool.from !== null ? w.entities[tool.from] : undefined;
  const target = hover ? entityAt(g, hover.x, hover.y) : undefined;
  if (from) ants(p, from.x * LP, from.y * LP, LP, LP, now, 'c');
  if (!hover) return;
  if (!from) {
    if (target && (target.slots || target.kind === 'netSwitch')) ants(p, target.x * LP, target.y * LP, LP, LP, now, 'e');
    return;
  }
  const ok = target !== undefined && check(g, { t: 'link', a: from.id, b: target.id }) === null;
  const half = LP / 2;
  const pts = linePoints(from.x * LP + half, from.y * LP + half, hover.x * LP + half, hover.y * LP + half);
  pts.forEach(([x, y], i) => {
    if (Math.floor(i / ANT) % 2 === 0) p.px(x, y, ok ? 'e' : 'r');
  });
  if (ok && target) {
    const text = `${formatMoney(cableCost(cableLength(from, target), derive(g).mods))} ${cableLength(from, target)}`;
    drawLabel(p.c, text, hover.x * LP + half - Math.floor(textWidth(text) / 2), hover.y * LP - 10, 'e');
  }
}

/** The item in hand at the pointer: green where it can go, red where it can't, at half strength. */
function placeGhost(p: Painter, g: Game, view: Scene, now: number): void {
  const tool = view.tool;
  const hover = view.hover;
  if (tool.kind !== 'build' || !hover) return;
  const ok = check(g, { t: 'place', kind: tool.item, x: hover.x, y: hover.y }) === null;
  radius(p, tool.item, hover.x, hover.y);
  p.tint(hover.x * LP, hover.y * LP, LP, LP, ok ? OK_TINT : BAD_TINT);
  const c = p.c;
  const was = c.globalAlpha;
  c.globalAlpha = was * GHOST_ALPHA;
  p.at(hover.x * LP, hover.y * LP);
  paintEntity(p, ghostOf(tool.item, hover.x, hover.y), STILL);
  p.at(0, 0);
  c.globalAlpha = was;
  ants(p, hover.x * LP, hover.y * LP, LP, LP, now, ok ? 'e' : 'r');
}

export type OverlayPhase = 'under' | 'over';

/** DEV: each tile's temperature, rounded, in the small font (the debug window's Show temperatures). */
function temps(p: Painter, g: Game): void {
  const { cols, rows, temps: t } = g.world.room;
  const half = LP / 2;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const text = String(Math.round(t[y * cols + x] ?? 0));
      drawLabel(p.c, text, p.ox + x * LP + half - Math.floor(textWidth(text, 'small') / 2), p.oy + y * LP + half - 2, 'w', 'k', 'small');
    }
  }
}

export function drawOverlay(p: Painter, g: Game, view: Scene, clock: number, phase: OverlayPhase): void {
  p.at(0, 0);
  // Reduced motion: the ants and the pulses stand still.
  const now = view.still ? 0 : clock;
  const w = g.world;
  if (phase === 'under') {
    cables(p, g, now);
    if (view.overlay === 'heat') heatMap(p, g);
    return;
  }
  if (view.overlay === 'power') powerMap(p, g);
  if (view.temps) temps(p, g);
  const sel = view.selection;
  const e = sel === null ? undefined : w.entities[sel];
  if (e) {
    radius(p, e.kind, e.x, e.y);
    ants(p, e.x * LP, e.y * LP, LP, LP, now);
  }
  const tool = view.tool;
  const hover = view.hover;
  if (tool.kind === 'cable') cableGhost(p, g, view, now);
  else if (tool.kind === 'build') placeGhost(p, g, view, now);
  else if (hover && hover.x >= 0 && hover.y >= 0 && hover.x < w.room.cols && hover.y < w.room.rows && !(e && e.x === hover.x && e.y === hover.y)) {
    dotted(p, hover.x * LP, hover.y * LP, LP, LP, 'w');
  }
}
