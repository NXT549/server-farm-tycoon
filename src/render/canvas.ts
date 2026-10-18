// Draws the room: walls, floor grid, overlays, entities, ghost preview, selection.
// Read-only with respect to GameState.
import { BALANCE } from '../balance';
import { placementError } from '../actions';
import { serverDraws, serverWatts } from '../sim/power';
import { ddosLeak } from '../sim/ddos';
import type { Game } from '../game';
import { PUBLIC_JOBS, findEntity, type Entity, type EntityKind, type GameState, type Job, type ServerStatus } from '../state';

const T = BALANCE.room.tilePx;

export const COLORS = {
  bg: '#0f1419',
  floor: '#1e2630',
  floorGrid: '#273140',
  wall: '#3a4656',
  wallEdge: '#2c3644',
  text: '#e6edf3',
  muted: '#8b98a5',
  ok: '#3fb950',
  warn: '#d29922',
  bad: '#f85149',
  off: '#6e7681',
  empty: '#0b0f14',
  cool: '#388bfd',
  device: '#2a3443',
  deviceEdge: '#46556a',
};

export const JOB_COLORS: Record<Exclude<Job, 'contracts'>, string> = {
  mining: '#f0883e',
  shield: '#58a6ff',
  hosting: '#3fb950',
  botfarm: '#bc8cff',
  science: '#39c5cf',
  training: '#f778ba',
  trading: '#e3b341',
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

/** Set once per frame: a DDoS attack is getting through (drawEntity flashes public racks). */
let attackLeak = false;

export function renderCanvas(ctx: CanvasRenderingContext2D, game: Game, now: number): void {
  const { state, ui } = game;
  const dpr = window.devicePixelRatio || 1;
  const cam = ui.camera;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, ui.canvasW, ui.canvasH);

  const k = dpr * cam.zoom;
  ctx.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k);
  drawRoom(ctx, state);
  attackLeak = ddosLeak(state) > 0;

  if (ui.overlay === 'heat') drawHeatOverlay(ctx, state);
  for (const e of state.entities) drawEntity(ctx, e, now, 1);
  drawRackAlerts(ctx, game, now);
  if (ui.overlay === 'power') drawPowerOverlay(ctx, state, now);
  if (ui.debugTemps) drawTempLabels(ctx, state);
  drawFloaters(ctx, game, now);

  // Selection and cooling radius of the selected unit.
  const selected = ui.selectedId !== null ? findEntity(state, ui.selectedId) : undefined;
  if (selected) {
    drawRadius(ctx, selected.kind, selected.x, selected.y);
    ctx.strokeStyle = COLORS.cool;
    ctx.lineWidth = 2;
    ctx.strokeRect(selected.x * T + 1, selected.y * T + 1, T - 2, T - 2);
  }

  const hover = ui.hoverTile;
  if (hover && ui.buildKind) {
    // Ghost preview: green on a valid tile, red otherwise (spec §5).
    const ok = placementError(state, ui.buildKind, hover.x, hover.y) === null;
    drawRadius(ctx, ui.buildKind, hover.x, hover.y);
    drawEntity(ctx, { id: -1, kind: ui.buildKind, x: hover.x, y: hover.y }, now, 0.5);
    ctx.fillStyle = ok ? 'rgba(63,185,80,0.28)' : 'rgba(248,81,73,0.32)';
    ctx.fillRect(hover.x * T, hover.y * T, T, T);
    ctx.strokeStyle = ok ? COLORS.ok : COLORS.bad;
    ctx.lineWidth = 2;
    ctx.strokeRect(hover.x * T + 1, hover.y * T + 1, T - 2, T - 2);
  } else if (hover && hover.x >= 0 && hover.y >= 0 && hover.x < state.roomCols && hover.y < state.roomRows) {
    ctx.strokeStyle = 'rgba(230,237,243,0.25)';
    ctx.lineWidth = 1;
    ctx.strokeRect(hover.x * T + 0.5, hover.y * T + 0.5, T - 1, T - 1);
  }

  // Screen-space overlay label
  if (ui.overlay !== 'none') {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const label = ui.overlay === 'power' ? 'POWER VIEW · P to close' : 'HEAT MAP · H to close';
    ctx.font = '600 11px system-ui, sans-serif';
    const w = ctx.measureText(label).width + 16;
    ctx.fillStyle = 'rgba(22,28,36,0.9)';
    ctx.fillRect(10, 10, w, 22);
    ctx.fillStyle = ui.overlay === 'power' ? COLORS.warn : COLORS.bad;
    ctx.fillText(label, 18, 25);
  }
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

/** Amber/red outline on hot racks, and a red pulse when a server just failed (spec §9). */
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
      ctx.strokeStyle = t > BALANCE.heat.crit ? COLORS.bad : COLORS.warn;
      ctx.lineWidth = 2;
      ctx.strokeRect(e.x * T + 3, e.y * T + 1, T - 6, T - 2);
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
  if (e.slots) return e.slots.reduce((a, sv) => a + (sv && serverDraws(sv) ? serverWatts(st, sv) : 0), 0);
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
function drawPowerOverlay(ctx: CanvasRenderingContext2D, s: GameState, now: number): void {
  ctx.fillStyle = 'rgba(11,15,20,0.72)';
  ctx.fillRect(-T, -T, (s.roomCols + 2) * T, (s.roomRows + 2) * T);
  for (const e of s.entities) {
    const draw = entityDraw(s, e);
    const capacity = BALANCE.entities[e.kind].capacityW;
    if (draw > 0) {
      drawEntity(ctx, e, now, 1);
      tileLabel(ctx, e, `${draw}W`, COLORS.text);
    } else if (capacity > 0) {
      drawEntity(ctx, e, now, 1);
      tileLabel(ctx, e, `+${capacity / 1000}kW`, COLORS.warn);
    }
  }
}

function drawRoom(ctx: CanvasRenderingContext2D, s: GameState): void {
  const w = s.roomCols * T;
  const h = s.roomRows * T;
  // Walls: a one-tile border around the floor.
  ctx.fillStyle = COLORS.wall;
  ctx.fillRect(-T, -T, w + 2 * T, h + 2 * T);
  ctx.strokeStyle = COLORS.wallEdge;
  ctx.lineWidth = 1;
  for (let x = -1; x <= s.roomCols; x++) {
    ctx.strokeRect(x * T + 0.5, -T + 0.5, T - 1, T - 1);
    ctx.strokeRect(x * T + 0.5, h + 0.5, T - 1, T - 1);
  }
  for (let y = 0; y < s.roomRows; y++) {
    ctx.strokeRect(-T + 0.5, y * T + 0.5, T - 1, T - 1);
    ctx.strokeRect(w + 0.5, y * T + 0.5, T - 1, T - 1);
  }
  // Floor
  ctx.fillStyle = COLORS.floor;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = COLORS.floorGrid;
  ctx.beginPath();
  for (let x = 0; x <= s.roomCols; x++) {
    ctx.moveTo(x * T, 0);
    ctx.lineTo(x * T, h);
  }
  for (let y = 0; y <= s.roomRows; y++) {
    ctx.moveTo(0, y * T);
    ctx.lineTo(w, y * T);
  }
  ctx.stroke();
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

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function deviceBox(ctx: CanvasRenderingContext2D, px: number, py: number, inset: number): void {
  roundRect(ctx, px + inset, py + inset, T - 2 * inset, T - 2 * inset, 6);
  ctx.fillStyle = COLORS.device;
  ctx.fill();
  ctx.strokeStyle = COLORS.deviceEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

export function drawEntity(ctx: CanvasRenderingContext2D, e: Entity, now: number, alpha: number): void {
  const px = e.x * T;
  const py = e.y * T;
  const cx = px + T / 2;
  const cy = py + T / 2;
  ctx.save();
  ctx.globalAlpha = alpha;
  switch (e.kind) {
    case 'rack': {
      roundRect(ctx, px + 7, py + 4, T - 14, T - 8, 4);
      ctx.fillStyle = '#151b23';
      ctx.fill();
      ctx.strokeStyle = COLORS.deviceEdge;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // Slot pips stacked like rack units (spec §5); 8- and 12-slot racks pack them tighter.
      const slots = e.slots ?? [null, null, null, null];
      const gap = slots.length > 4 ? 1 : 3;
      const pipH = Math.min(6, (T - 14 - gap * (slots.length - 1)) / slots.length);
      const top = py + 4 + (T - 8 - (slots.length * pipH + (slots.length - 1) * gap)) / 2;
      slots.forEach((server, i) => {
        let color = PIP_COLORS[server ? server.status : 'empty'];
        if (server?.status === 'restarting' && Math.floor(now / 300) % 2 === 0) color = '#2f7d40';
        ctx.fillStyle = color;
        ctx.fillRect(px + 12, top + i * (pipH + gap), T - 24, pipH);
      });
      // A leaking DDoS attack: public racks flash red (DESIGN §15.4).
      if (attackLeak && PUBLIC_JOBS.includes(e.job ?? 'contracts') && Math.floor(now / 250) % 2 === 0) {
        ctx.fillStyle = 'rgba(248, 81, 73, 0.28)';
        ctx.fillRect(px + 2, py + 2, T - 4, T - 4);
      }
      // Job badge (DESIGN §14.5; M19 draws it properly).
      const job = e.job ?? 'contracts';
      if (job !== 'contracts') {
        ctx.fillStyle = JOB_COLORS[job];
        ctx.beginPath();
        ctx.arc(px + T - 8, py + 8, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case 'fanWall': {
      deviceBox(ctx, px, py, 5);
      ctx.strokeStyle = COLORS.cool;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.stroke();
      // Three blade arcs
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3;
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6, 6, a + Math.PI * 0.2, a + Math.PI * 1.1);
        ctx.stroke();
      }
      break;
    }
    case 'crac': {
      deviceBox(ctx, px, py, 3);
      ctx.strokeStyle = COLORS.cool;
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI) / 3;
        ctx.moveTo(cx - Math.cos(a) * 14, cy - Math.sin(a) * 14);
        ctx.lineTo(cx + Math.cos(a) * 14, cy + Math.sin(a) * 14);
      }
      ctx.stroke();
      break;
    }
    case 'pdu': {
      deviceBox(ctx, px, py, 7);
      ctx.fillStyle = COLORS.warn;
      ctx.beginPath();
      ctx.moveTo(cx + 3, cy - 14);
      ctx.lineTo(cx - 7, cy + 2);
      ctx.lineTo(cx - 1, cy + 2);
      ctx.lineTo(cx - 4, cy + 14);
      ctx.lineTo(cx + 7, cy - 3);
      ctx.lineTo(cx + 1, cy - 3);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'substation': {
      // DESIGN §13.9: dark box with a lightning bolt; bigger than a PDU, with hazard stripes.
      deviceBox(ctx, px, py, 3);
      ctx.fillStyle = '#11161d';
      ctx.fillRect(px + 7, py + 7, T - 14, T - 14);
      ctx.fillStyle = COLORS.warn;
      for (let i = 0; i < 4; i++) ctx.fillRect(px + 8 + i * 9, py + T - 11, 5, 3);
      ctx.beginPath();
      ctx.moveTo(cx + 4, cy - 16);
      ctx.lineTo(cx - 9, cy + 1);
      ctx.lineTo(cx - 1, cy + 1);
      ctx.lineTo(cx - 5, cy + 12);
      ctx.lineTo(cx + 9, cy - 5);
      ctx.lineTo(cx + 1, cy - 5);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'chiller': {
      // DESIGN §13.9: blue circle with radial fins.
      deviceBox(ctx, px, py, 2);
      ctx.strokeStyle = COLORS.cool;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        ctx.moveTo(cx + Math.cos(a) * 12, cy + Math.sin(a) * 12);
        ctx.lineTo(cx + Math.cos(a) * 19, cy + Math.sin(a) * 19);
      }
      ctx.stroke();
      ctx.fillStyle = COLORS.cool;
      ctx.beginPath();
      ctx.arc(cx, cy, 3, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'firewall': {
      deviceBox(ctx, px, py, 7);
      ctx.fillStyle = '#58a6ff';
      for (let row = 0; row < 3; row++) {
        const off = row % 2 ? 5 : 0;
        for (let col = 0; col < 3; col++) ctx.fillRect(cx - 14 + off + col * 9, cy - 9 + row * 7, 7, 5);
      }
      break;
    }
    case 'ups': {
      deviceBox(ctx, px, py, 7);
      ctx.strokeStyle = COLORS.ok;
      ctx.lineWidth = 2;
      ctx.strokeRect(cx - 11, cy - 6, 20, 12);
      ctx.fillStyle = COLORS.ok;
      ctx.fillRect(cx + 9, cy - 3, 3, 6);
      ctx.fillRect(cx - 8, cy - 3, 9, 6);
      break;
    }
  }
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
    ctx.fillStyle = COLORS.ok;
    ctx.fillText(f.text, f.x * T + T / 2, f.y * T + 6 - 20 * k);
  }
  ctx.globalAlpha = 1;
  ctx.textAlign = 'start';
}
