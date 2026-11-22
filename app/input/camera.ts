// The camera (rebuild step 7.3): pure maths on a {x, y, zoom} and the sizes of the room and the view,
// ported from src/render/canvas.ts and src/input.ts. The camera's x and y are the world-pixel position
// of the canvas's top-left corner; a tile is BALANCE.room.tilePx world pixels.
import { BALANCE } from '../../content/index';
import type { Camera, Viewport } from '../view/state';

const T = BALANCE.room.tilePx;
const MS_PER_SECOND = 1000; // unit conversion, not a tunable
/** How much of the room must stay on screen, in tiles. */
const KEEP_TILES = 2;

export interface Room {
  cols: number;
  rows: number;
}

export function screenToWorld(c: Camera, sx: number, sy: number): { x: number; y: number } {
  return { x: c.x + sx / c.zoom, y: c.y + sy / c.zoom };
}

export function screenToTile(c: Camera, sx: number, sy: number): { x: number; y: number } {
  const w = screenToWorld(c, sx, sy);
  return { x: Math.floor(w.x / T), y: Math.floor(w.y / T) };
}

export function tileToScreen(c: Camera, tx: number, ty: number): { x: number; y: number } {
  return { x: (tx * T - c.x) * c.zoom, y: (ty * T - c.y) * c.zoom };
}

/** Puts the middle of the room in the middle of the view. */
export function centerCamera(c: Camera, room: Room, view: Viewport): void {
  c.x = (room.cols * T) / 2 - view.w / (2 * c.zoom);
  c.y = (room.rows * T) / 2 - view.h / (2 * c.zoom);
}

/** Keeps at least part of the room on screen. */
export function clampCamera(c: Camera, room: Room, view: Viewport): void {
  const viewW = view.w / c.zoom;
  const viewH = view.h / c.zoom;
  const margin = KEEP_TILES * T;
  c.x = Math.min(Math.max(c.x, -viewW + margin), room.cols * T - margin);
  c.y = Math.min(Math.max(c.y, -viewH + margin), room.rows * T - margin);
}

const clampZoom = (z: number): number => Math.min(BALANCE.room.zoomMax, Math.max(BALANCE.room.zoomMin, z));

/** Sets the zoom and keeps the world point under (sx, sy) where it was. */
export function zoomAround(c: Camera, zoom: number, sx: number, sy: number, room: Room, view: Viewport): void {
  const before = screenToWorld(c, sx, sy);
  c.zoom = clampZoom(zoom);
  c.x = before.x - sx / c.zoom;
  c.y = before.y - sy / c.zoom;
  clampCamera(c, room, view);
}

/** Zooms by `factor` around the middle of the view (the + and − keys). */
export function zoomAtCentre(c: Camera, factor: number, room: Room, view: Viewport): void {
  zoomAround(c, c.zoom * factor, view.w / 2, view.h / 2, room, view);
}

/** The zoom after a wheel turn of `deltaY` (in `mode`: 0 pixels, 1 lines, 2 pages), around the cursor. */
export function wheelZoom(c: Camera, deltaY: number, mode: 0 | 1 | 2, sx: number, sy: number, room: Room, view: Viewport): void {
  // Line and page deltas (Firefox mouse wheels) become pixels.
  const px = mode === 1 ? deltaY * BALANCE.ui.wheelLinePx : mode === 2 ? deltaY * view.h : deltaY;
  zoomAround(c, c.zoom * Math.exp(-px * BALANCE.ui.zoomPerWheelUnit), sx, sy, room, view);
}

/** Home: zoom 1 and the room centred. */
export function resetCamera(c: Camera, room: Room, view: Viewport): void {
  c.zoom = 1;
  centerCamera(c, room, view);
  clampCamera(c, room, view);
}

/** Moves by held-key direction (dx, dy in -1…1) for one frame of `dtMs`. */
export function panBy(c: Camera, dx: number, dy: number, dtMs: number, room: Room, view: Viewport): void {
  if (dx === 0 && dy === 0) return;
  const step = (BALANCE.ui.panSpeedPx * Math.min(dtMs, BALANCE.ui.maxFrameMs)) / MS_PER_SECOND / c.zoom;
  c.x += dx * step;
  c.y += dy * step;
  clampCamera(c, room, view);
}

/** Drags the camera: where it was when the drag began, minus the pointer's travel. */
export function dragTo(c: Camera, from: { camX: number; camY: number; x: number; y: number }, x: number, y: number, room: Room, view: Viewport): void {
  c.x = from.camX - (x - from.x) / c.zoom;
  c.y = from.camY - (y - from.y) / c.zoom;
  clampCamera(c, room, view);
}
