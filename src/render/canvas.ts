// Draws the room: walls, floor, overlays, entities, particles, ghost preview, selection.
// The art itself lives in art.ts (DESIGN §14.6) and particles in particles.ts. Read-only with
// respect to GameState.
import { BALANCE } from '../balance';
import { placementError } from '../actions';
import { serverDraws, serverWatts } from '../sim/power';
import { ddosLeak } from '../sim/ddos';
import { batteryCapacity, batteryMode, daylight, hourOf } from '../sim/energy';
import { cableCost, cableLength, cablesOf, clusterOf, clusters, isNode, linkError, rawClusterCompute } from '../sim/network';
import { formatMoney } from '../format';
import { ambientOf } from '../sim/modifiers';
import type { Game } from '../game';
import { entityAt, findEntity, type Entity, type EntityKind, type GameState, type LocationId, type ServerStatus } from '../state';
import { PALETTE, T, clusterColor, drawEntityArt, floorSprite, hash2, wallSprite, type ArtCtx, type FloorVariant } from './art';
import { drawParticles, particleCount, sparkBurst, updateParticles } from './particles';
import { cinematicMs, clamp01, easeInOut, easeOutBack } from './motion';

export const COLORS = {
  bg: PALETTE.bg,
  text: PALETTE.text,
  muted: '#8b98a5',
  ok: PALETTE.ok,
  warn: PALETTE.warn,
  bad: PALETTE.bad,
  off: '#6e7681',
  empty: '#0b0f14',
  cool: PALETTE.cool,
};

export const PIP_COLORS: Record<ServerStatus | 'empty', string> = {
  empty: COLORS.empty,
  online: COLORS.ok,
  tripped: COLORS.off,
  restarting: COLORS.off, // pulses toward ok while restarting (DESIGN §6)
  failed: COLORS.bad,
  repairing: COLORS.warn,
};

export function screenToWorld(game: Game, sx: number, sy: number): { x: number; y: number } {
  const c = game.ui.camera;
  return { x: c.x + sx / c.zoom, y: c.y + sy / c.zoom };
}

export function screenToTile(game: Game, sx: number, sy: number): { x: number; y: number } {
  const w = screenToWorld(game, sx, sy);
  return { x: Math.floor(w.x / T), y: Math.floor(w.y / T) };
}

export function tileToScreen(game: Game, tx: number, ty: number): { x: number; y: number } {
  const c = game.ui.camera;
  return { x: (tx * T - c.x) * c.zoom, y: (ty * T - c.y) * c.zoom };
}

export function centerCamera(game: Game): void {
  const { ui, state } = game;
  ui.camera.x = (state.roomCols * T) / 2 - ui.canvasW / (2 * ui.camera.zoom);
  ui.camera.y = (state.roomRows * T) / 2 - ui.canvasH / (2 * ui.camera.zoom);
}

/** Keeps at least part of the room on screen. */
export function clampCamera(game: Game): void {
  const { ui, state } = game;
  const c = ui.camera;
  const viewW = ui.canvasW / c.zoom;
  const viewH = ui.canvasH / c.zoom;
  const margin = 2 * T;
  c.x = Math.min(Math.max(c.x, -viewW + margin), state.roomCols * T - margin);
  c.y = Math.min(Math.max(c.y, -viewH + margin), state.roomRows * T - margin);
}

// ---- Per-frame animation state (render only) ----

/** Fan angles by entity id; they accumulate so a speed change never makes a fan jump. */
const fanAngles = new Map<number, number>();
const coolLoads = new Map<number, number>();
/** Entities the sale cinematic has powered down (DESIGN §17.3). */
const poweredOff = new Set<number>();
let lastNow = 0;
let fpsAvg = 60;

/** Smoothed frames per second (DEV readout) and live particles. */
export function frameStats(): { fps: number; particles: number } {
  return { fps: fpsAvg, particles: particleCount() };
}

/** How hard each cooling unit works: the hottest tile it reaches, from ambient (0) to critical (1). */
function batteryFill(s: GameState): number {
  const cap = batteryCapacity(s);
  return cap > 0 ? s.energy.stored / cap : 0;
}

function updateCooling(s: GameState, dt: number): void {
  const H = BALANCE.heat;
  for (const e of s.entities) {
    const r = BALANCE.entities[e.kind].radius;
    if (!BALANCE.entities[e.kind].cooling) continue;
    const amb = ambientOf(s); // fans idle at the location's air temperature (v0.7)
    let hottest: number = amb;
    for (let y = Math.max(0, e.y - r); y <= Math.min(s.roomRows - 1, e.y + r); y++) {
      for (let x = Math.max(0, e.x - r); x <= Math.min(s.roomCols - 1, e.x + r); x++) {
        hottest = Math.max(hottest, s.temps[y * s.roomCols + x] ?? amb);
      }
    }
    const target = Math.min(1, Math.max(0, (hottest - amb) / (H.crit - amb)));
    // Ease toward the target so fans spool up and down instead of snapping.
    const load = (coolLoads.get(e.id) ?? target) + (target - (coolLoads.get(e.id) ?? target)) * Math.min(1, dt * 2);
    coolLoads.set(e.id, load);
    if (poweredOff.has(e.id)) continue; // fans stop when the sale powers the room down
    const radPerSec = 2 + 22 * load;
    fanAngles.set(e.id, ((fanAngles.get(e.id) ?? hash2(e.id, 3) % 7) + radPerSec * dt) % (Math.PI * 2));
  }
}

// ---- Floor ----

/** Tiles right next to a cooling unit get perforated vent panels (the cold aisle); cached per state object. */
const ventCache = new WeakMap<GameState, Uint8Array>();

function ventTiles(s: GameState): Uint8Array {
  let grid = ventCache.get(s);
  if (!grid) {
    grid = new Uint8Array(s.roomCols * s.roomRows);
    for (const e of s.entities) {
      if (!BALANCE.entities[e.kind].cooling) continue;
      for (let y = Math.max(0, e.y - 1); y <= Math.min(s.roomRows - 1, e.y + 1); y++) {
        for (let x = Math.max(0, e.x - 1); x <= Math.min(s.roomCols - 1, e.x + 1); x++) grid[y * s.roomCols + x] = 1;
      }
    }
    ventCache.set(s, grid);
  }
  return grid;
}

/**
 * Draws one tile sprite, or during the found cinematic (`build` 0–1) flips it in: floor panels from
 * the centre outwards, then the walls drop into place (DESIGN §17.3).
 */
function tile(ctx: CanvasRenderingContext2D, img: HTMLCanvasElement, x: number, y: number, local: number | null, drop = 0): void {
  if (local === null) {
    ctx.drawImage(img, x * T, y * T, T, T);
    return;
  }
  if (local <= 0) return;
  const k = easeOutBack(local);
  ctx.save();
  ctx.globalAlpha = Math.min(1, local * 1.6);
  ctx.translate(x * T + T / 2, y * T + T / 2 - drop * (1 - local));
  ctx.scale(k, k);
  ctx.drawImage(img, -T / 2, -T / 2, T, T);
  ctx.restore();
}

function drawRoom(ctx: CanvasRenderingContext2D, s: GameState, build: number | null = null): void {
  const cols = s.roomCols;
  const rows = s.roomRows;
  const cx = (cols - 1) / 2;
  const cy = (rows - 1) / 2;
  const far = Math.hypot(cx + 1, cy + 1);
  const floorAt = (x: number, y: number) => (build === null ? null : clamp01((build - (Math.hypot(x - cx, y - cy) / far) * 0.55) / 0.3));
  const wallAt = (x: number, y: number) => (build === null ? null : clamp01((build - 0.55 - (Math.hypot(x - cx, y - cy) / (far + 1)) * 0.2) / 0.25));
  const vents = ventTiles(s);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const h = hash2(x, y);
      const v: FloorVariant = (vents[y * cols + x] ?? 0) > 0 ? 'vent' : h % 9 === 0 ? 'worn' : (x + y) % 2 ? 'b' : 'a';
      tile(ctx, floorSprite(v, h), x, y, floorAt(x, y));
    }
  }
  for (let x = -1; x <= cols; x++) {
    const corner = x === -1 || x === cols;
    tile(ctx, wallSprite(corner ? 'corner' : 'top'), x, -1, wallAt(x, -1), T * 0.6);
    tile(ctx, wallSprite(corner ? 'corner' : 'bottom'), x, rows, wallAt(x, rows), T * 0.6);
  }
  for (let y = 0; y < rows; y++) {
    tile(ctx, wallSprite('left'), -1, y, wallAt(-1, y), T * 0.6);
    tile(ctx, wallSprite('right'), cols, y, wallAt(cols, y), T * 0.6);
  }
  if (build !== null && build < 1) return;
  // Soft shade under the top wall, so the room has depth.
  const g = ctx.createLinearGradient(0, 0, 0, 14);
  g.addColorStop(0, 'rgba(0,0,0,0.35)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, cols * T, 14);
}

/**
 * v0.8 (DESIGN §22.5): the room darkens at night and warms a little at midday, so the clock that
 * sets power prices and solar output is visible at a glance. Render-only: read from s.tick.
 */
function drawDaylight(ctx: CanvasRenderingContext2D, s: GameState): void {
  const sun = daylight(hourOf(s.tick));
  const dark = (1 - sun) ** 2 * 0.22;
  ctx.fillStyle = sun > 0.5 ? `rgba(255,214,140,${((sun - 0.5) * 0.08).toFixed(3)})` : `rgba(8,14,40,${dark.toFixed(3)})`;
  ctx.fillRect(0, 0, s.roomCols * T, s.roomRows * T);
}

/**
 * v0.9 cables (DESIGN §23.1): drawn under the racks in their cluster's colour, sagging slightly like
 * real cable runs, with data pulses moving along them while the cluster has servers online.
 */
function drawCables(ctx: CanvasRenderingContext2D, s: GameState, now: number): void {
  if (!s.cables.length) return;
  const all = clusters(s);
  const busy = new Set(all.filter((c) => rawClusterCompute(s, c) > 0).map((c) => c.id));
  for (const cable of s.cables) {
    const a = findEntity(s, cable.a);
    const b = findEntity(s, cable.b);
    if (!a || !b) continue;
    const cl = clusterOf(s, a.id, all) ?? clusterOf(s, b.id, all);
    const color = cl ? clusterColor(cl.id) : COLORS.muted;
    const [x1, y1, x2, y2] = [a.x * T + T / 2, a.y * T + T / 2, b.x * T + T / 2, b.y * T + T / 2];
    const mx = (x1 + x2) / 2;
    const my = (y1 + y2) / 2 + Math.hypot(x2 - x1, y2 - y1) * 0.12;
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.55)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(mx, my, x2, y2);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.75;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (!cl || !busy.has(cl.id)) continue;
    // Two pulses per cable, out of step, travelling along the curve.
    for (let i = 0; i < 2; i++) {
      const t = ((now / 900 + i / 2 + cable.id * 0.13) % 1 + 1) % 1;
      const px = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
      const py = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
      ctx.fillStyle = '#e6edf3';
      ctx.beginPath();
      ctx.arc(px, py, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** v0.9: a small badge on racks that build (🔨) or host (🎮) a game, in their cluster's colour (DESIGN §23.1). */
function drawTaskBadges(ctx: CanvasRenderingContext2D, s: GameState): void {
  const all = clusters(s);
  ctx.font = '9px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const e of s.entities) {
    if (!e.task) continue;
    const c = clusterOf(s, e.id, all);
    const x = e.x * T + T - 7;
    const y = e.y * T + 7;
    ctx.fillStyle = 'rgba(13,17,23,0.9)';
    ctx.beginPath();
    ctx.arc(x, y, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = c ? clusterColor(c.id) : COLORS.muted;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillText(e.task.kind === 'dev' ? '🔨' : '🎮', x, y + 0.5);
  }
  ctx.textAlign = 'start';
  ctx.textBaseline = 'alphabetic';
}

/** The cable tool's preview from the first node to the cursor, green if it can be laid (DESIGN §23.1). */
function drawCableGhost(ctx: CanvasRenderingContext2D, game: Game, now: number): void {
  const { ui, state } = game;
  const hover = ui.hoverTile;
  const from = ui.cableFrom !== null ? findEntity(state, ui.cableFrom) : undefined;
  const target = hover ? entityAt(state, hover.x, hover.y) : undefined;
  if (from) drawBrackets(ctx, from.x, from.y, COLORS.cool, now);
  if (!hover) return;
  if (!from) {
    if (target && isNode(target.kind)) drawBrackets(ctx, target.x, target.y, COLORS.ok, now);
    return;
  }
  const err = target ? linkError(state, from.id, target.id) : 'Click a rack or a Network Switch';
  ctx.strokeStyle = err ? COLORS.bad : COLORS.ok;
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(from.x * T + T / 2, from.y * T + T / 2);
  ctx.lineTo(hover.x * T + T / 2, hover.y * T + T / 2);
  ctx.stroke();
  ctx.setLineDash([]);
  const label = err ?? `${formatMoney(cableCost(state, cableLength(from, hover)))} · ${cableLength(from, hover)} tiles`;
  ctx.font = '600 10px system-ui, sans-serif';
  const w = ctx.measureText(label).width + 10;
  const lx = hover.x * T + T / 2 - w / 2;
  const ly = hover.y * T - 8;
  ctx.fillStyle = 'rgba(22,28,36,0.92)';
  ctx.fillRect(lx, ly - 12, w, 16);
  ctx.fillStyle = err ? COLORS.bad : COLORS.ok;
  ctx.fillText(label, lx + 5, ly);
}

// ---- Frame ----

/** v0.7: a faint glow of the location's colour around the room (frost, sand, city lights). */
const LOCATION_TINT: Record<LocationId, string | null> = { hometown: null, nordic: '88,166,255', desert: '227,179,65', metro: '188,140,255' };

function drawLocationBackdrop(ctx: CanvasRenderingContext2D, location: LocationId, w: number, h: number): void {
  const rgb = LOCATION_TINT[location];
  if (!rgb) return;
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.2, w / 2, h / 2, Math.max(w, h) * 0.75);
  g.addColorStop(0, `rgba(${rgb},0.10)`);
  g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}

export function renderCanvas(ctx: CanvasRenderingContext2D, game: Game, now: number): void {
  const { state, ui } = game;
  const dpr = window.devicePixelRatio || 1;
  const cam = ui.camera;
  const dt = lastNow ? Math.min(0.1, Math.max(0, (now - lastNow) / 1000)) : 0;
  lastNow = now;
  if (dt > 0) fpsAvg += (1 / dt - fpsAvg) * 0.05;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, ui.canvasW, ui.canvasH);
  drawLocationBackdrop(ctx, state.location, ui.canvasW, ui.canvasH);

  const k = dpr * cam.zoom;
  ctx.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k);
  // Rebirth cinematics (DESIGN §17.3): the sale sweeps the room dark; a founding builds it in.
  const cine = ui.cinematic;
  if (cine?.kind === 'sale') {
    const t = clamp01((now - cine.start) / cinematicMs('sale'));
    const sweep = easeInOut(clamp01(t / 0.38)) * (state.roomCols + 1) - 0.5;
    for (const e of state.entities) {
      if (e.x >= sweep || poweredOff.has(e.id)) continue;
      poweredOff.add(e.id);
      if (e.slots?.some((x) => x !== null)) sparkBurst(e.x * T + T / 2, e.y * T + T / 2, 7);
    }
  } else if (poweredOff.size) {
    poweredOff.clear();
  }
  const build = cine?.kind === 'found' ? clamp01((now - cine.start) / (cinematicMs('found') * 0.7)) : null;
  drawRoom(ctx, state, build);
  if (build === null) drawDaylight(ctx, state);
  if (build === null) drawCables(ctx, state, now);

  updateCooling(state, dt);
  updateParticles(state, dt, (id) => coolLoads.get(id) ?? 0);
  const capacity = state.power.capacity;
  const art: ArtCtx = {
    now,
    fanAngle: (id) => fanAngles.get(id) ?? 0,
    coolLoad: (id) => (poweredOff.has(id) ? 0 : (coolLoads.get(id) ?? 0)),
    ddosActive: state.ddos.active !== null,
    ddosLeak: ddosLeak(state) > 0,
    powerLoad: capacity > 0 ? state.power.draw / capacity : 1,
    detail: k,
    isOff: (id) => poweredOff.has(id),
    battery: { fill: batteryFill(state), mode: batteryMode(state) },
    portsUsed: (id) => cablesOf(state, id).length,
  };

  if (ui.overlay === 'heat') drawHeatOverlay(ctx, state);
  for (const e of state.entities) drawEntityArt(ctx, e, art, 1);
  drawTaskBadges(ctx, state);
  drawRackAlerts(ctx, game, now);
  drawParticles(ctx, now);
  if (ui.overlay === 'power') drawPowerOverlay(ctx, state, art);
  if (ui.debugTemps) drawTempLabels(ctx, state);
  drawFloaters(ctx, game, now);

  // Selection and cooling radius of the selected unit.
  const selected = ui.selectedId !== null ? findEntity(state, ui.selectedId) : undefined;
  if (selected) {
    drawRadius(ctx, selected.kind, selected.x, selected.y);
    drawBrackets(ctx, selected.x, selected.y, COLORS.cool, now);
  }

  if (ui.cableMode) drawCableGhost(ctx, game, now);
  const hover = ui.hoverTile;
  if (ui.cableMode) {
    // the cable ghost above replaces the build preview
  } else if (hover && ui.buildKind) {
    // Ghost preview: green on a valid tile, red otherwise (spec §5).
    const ok = placementError(state, ui.buildKind, hover.x, hover.y) === null;
    drawRadius(ctx, ui.buildKind, hover.x, hover.y);
    ctx.fillStyle = ok ? 'rgba(63,185,80,0.18)' : 'rgba(248,81,73,0.24)';
    ctx.fillRect(hover.x * T, hover.y * T, T, T);
    drawEntityArt(ctx, ghostOf(ui.buildKind, hover.x, hover.y), art, 0.6);
    drawBrackets(ctx, hover.x, hover.y, ok ? COLORS.ok : COLORS.bad, now);
  } else if (hover && hover.x >= 0 && hover.y >= 0 && hover.x < state.roomCols && hover.y < state.roomRows) {
    ctx.strokeStyle = 'rgba(230,237,243,0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(hover.x * T + 0.5, hover.y * T + 0.5, T - 1, T - 1);
  }

  // Screen-space overlay label
  if (ui.overlay !== 'none' || ui.cableMode) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const label = ui.cableMode
      ? ui.cableFrom === null ? 'CABLE · click a rack or switch to start · Esc to stop' : 'CABLE · click the next rack or switch · Esc to stop'
      : ui.overlay === 'power' ? 'POWER VIEW · P to close' : 'HEAT MAP · H to close';
    ctx.font = '600 11px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(22,28,36,0.9)';
    ctx.fillRect(10, 10, w, 22);
    ctx.fillStyle = ui.cableMode ? COLORS.cool : ui.overlay === 'power' ? COLORS.warn : COLORS.bad;
    ctx.fillText(label, 18, 25);
  }
}

/** A ghost of the thing being placed; a rack shows empty slots. */
function ghostOf(kind: EntityKind, x: number, y: number): Entity {
  return kind === 'rack' ? { id: -1, kind, x, y, slots: [null, null, null, null] } : { id: -1, kind, x, y };
}

/** Corner brackets around a tile, gently breathing. */
function drawBrackets(ctx: CanvasRenderingContext2D, tx: number, ty: number, color: string, now: number): void {
  const x = tx * T;
  const y = ty * T;
  const p = 1 + Math.sin(now / 260) * 0.8;
  const L = 11;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.shadowColor = color;
  ctx.shadowBlur = 6;
  ctx.beginPath();
  for (const [cx, cy, dx, dy] of [[x - p, y - p, 1, 1], [x + T + p, y - p, -1, 1], [x - p, y + T + p, 1, -1], [x + T + p, y + T + p, -1, -1]] as const) {
    ctx.moveTo(cx, cy + dy * L);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * L, cy);
  }
  ctx.stroke();
  ctx.restore();
}

/** Heat map (H): blue at ambient → clear → amber at warning → red at critical. */
export function heatColor(t: number): string {
  const H = BALANCE.heat;
  const clear = (H.ambient + H.warn) / 2;
  if (t <= clear) {
    const a = Math.min(1, (clear - t) / (clear - H.ambient)) * 0.45;
    return `rgba(56,139,253,${a.toFixed(3)})`;
  }
  if (t <= H.warn) return `rgba(210,153,34,${(((t - clear) / (H.warn - clear)) * 0.5).toFixed(3)})`;
  const k = Math.min(1, (t - H.warn) / (H.crit - H.warn));
  const r = Math.round(210 + (248 - 210) * k);
  const g = Math.round(153 + (81 - 153) * k);
  const b = Math.round(34 + (73 - 34) * k);
  return `rgba(${r},${g},${b},${(0.5 + 0.2 * k).toFixed(3)})`;
}

function drawHeatOverlay(ctx: CanvasRenderingContext2D, s: GameState): void {
  s.temps.forEach((t, i) => {
    ctx.fillStyle = heatColor(t);
    ctx.fillRect((i % s.roomCols) * T, Math.floor(i / s.roomCols) * T, T, T);
  });
}

/** Amber/red glow on hot racks, and a red pulse when a server just failed (spec §9). */
function drawRackAlerts(ctx: CanvasRenderingContext2D, game: Game, now: number): void {
  const { state: s, ui } = game;
  for (const e of s.entities) {
    if (!e.slots) continue;
    const t = s.temps[e.y * s.roomCols + e.x] ?? BALANCE.heat.ambient;
    const flashUntil = ui.flashes[e.id] ?? 0;
    if (flashUntil > now && Math.floor((flashUntil - now) / 167) % 2 === 0) {
      ctx.fillStyle = 'rgba(248,81,73,0.45)';
      ctx.fillRect(e.x * T, e.y * T, T, T);
    }
    if (t > BALANCE.heat.warn) {
      const crit = t > BALANCE.heat.crit;
      ctx.save();
      ctx.strokeStyle = crit ? COLORS.bad : COLORS.warn;
      ctx.shadowColor = ctx.strokeStyle;
      ctx.shadowBlur = crit ? 10 + 4 * Math.sin(now / 150) : 6;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(e.x * T + 5, e.y * T + 1, T - 10, T - 2, 4);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawTempLabels(ctx: CanvasRenderingContext2D, s: GameState): void {
  ctx.font = '600 10px ui-monospace, Consolas, monospace';
  ctx.fillStyle = COLORS.text;
  s.temps.forEach((t, i) => {
    ctx.fillText(t.toFixed(0), (i % s.roomCols) * T + 3, Math.floor(i / s.roomCols) * T + 11);
  });
}

/** Watts an entity draws right now (racks: their online + restarting servers). */
function entityDraw(st: GameState, e: Entity): number {
  if (e.slots) return e.slots.reduce((a, sv) => a + (sv && serverDraws(sv) ? serverWatts(st, sv, e) : 0), 0);
  return BALANCE.entities[e.kind].watts;
}

function tileLabel(ctx: CanvasRenderingContext2D, e: Entity, text: string, color: string): void {
  ctx.font = '600 10px ui-monospace, Consolas, monospace';
  const w = ctx.measureText(text).width + 6;
  const x = e.x * T + T / 2 - w / 2;
  const y = e.y * T + T - 13;
  ctx.fillStyle = 'rgba(11,15,20,0.9)';
  ctx.fillRect(x, y, w, 12);
  ctx.fillStyle = color;
  ctx.fillText(text, x + 3, y + 9);
}

/** P overlay (spec §9): dims everything except powered entities and labels their draw. */
function drawPowerOverlay(ctx: CanvasRenderingContext2D, s: GameState, art: ArtCtx): void {
  ctx.fillStyle = 'rgba(11,15,20,0.72)';
  ctx.fillRect(-T, -T, (s.roomCols + 2) * T, (s.roomRows + 2) * T);
  for (const e of s.entities) {
    const draw = entityDraw(s, e);
    const capacity = BALANCE.entities[e.kind].capacityW;
    if (draw > 0) {
      drawEntityArt(ctx, e, art, 1);
      tileLabel(ctx, e, `${draw}W`, COLORS.text);
    } else if (capacity > 0) {
      drawEntityArt(ctx, e, art, 1);
      tileLabel(ctx, e, `+${capacity / 1000}kW`, COLORS.warn);
    }
  }
}

function drawRadius(ctx: CanvasRenderingContext2D, kind: EntityKind, x: number, y: number): void {
  const r = BALANCE.entities[kind].radius;
  if (!r) return;
  ctx.save();
  ctx.setLineDash([6, 4]);
  ctx.strokeStyle = COLORS.cool;
  ctx.lineWidth = 1.5;
  ctx.fillStyle = 'rgba(56,139,253,0.08)';
  ctx.fillRect((x - r) * T, (y - r) * T, (2 * r + 1) * T, (2 * r + 1) * T);
  ctx.strokeRect((x - r) * T + 1, (y - r) * T + 1, (2 * r + 1) * T - 2, (2 * r + 1) * T - 2);
  ctx.restore();
}

/** Floating "+$" over racks: drifts up ~20px and fades over a second. */
function drawFloaters(ctx: CanvasRenderingContext2D, game: Game, now: number): void {
  const ui = game.ui;
  ui.floaters = ui.floaters.filter((f) => now - f.start < BALANCE.ui.flashMs);
  ctx.font = '700 12px ui-monospace, Consolas, monospace';
  ctx.textAlign = 'center';
  for (const f of ui.floaters) {
    const k = (now - f.start) / BALANCE.ui.flashMs;
    ctx.globalAlpha = 1 - k;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillText(f.text, f.x * T + T / 2 + 1, f.y * T + 7 - 20 * k);
    ctx.fillStyle = COLORS.ok;
    ctx.fillText(f.text, f.x * T + T / 2, f.y * T + 6 - 20 * k);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'start';
}
