// Draws the room: walls, floor grid, overlays, entities, ghost preview, selection.
// Read-only with respect to GameState.
import { BALANCE } from '../balance';
import type { Game } from '../game';
import type { GameState } from '../state';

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

export function screenToWorld(game: Game, sx: number, sy: number): { x: number; y: number } {
  const c = game.ui.camera;
  return { x: c.x + sx / c.zoom, y: c.y + sy / c.zoom };
}

export function screenToTile(game: Game, sx: number, sy: number): { x: number; y: number } {
  const w = screenToWorld(game, sx, sy);
  return { x: Math.floor(w.x / T), y: Math.floor(w.y / T) };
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

export function renderCanvas(ctx: CanvasRenderingContext2D, game: Game): void {
  const { state, ui } = game;
  const dpr = window.devicePixelRatio || 1;
  const cam = ui.camera;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, ui.canvasW, ui.canvasH);

  const k = dpr * cam.zoom;
  ctx.setTransform(k, 0, 0, k, -cam.x * k, -cam.y * k);
  drawRoom(ctx, state);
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
