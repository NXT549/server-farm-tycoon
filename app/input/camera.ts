// The camera (rebuild step 7.3; continuous zoom since M119, DESIGN §30.5): pure maths on a {x, y, zoom} and the
// sizes of the room and the view, ported from src/render/canvas.ts and src/input.ts. The camera's x and y are the
// world-pixel position of the canvas's top-left corner; a tile is BALANCE.room.tilePx world pixels.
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

/** The zoom's range (M119, DESIGN §30.5): continuous, 25% to 300%. */
export const ZOOM_MIN: number = BALANCE.ui.zoomMin;
export const ZOOM_MAX: number = BALANCE.ui.zoomMax;
export const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** Sets the zoom and keeps the world point under (sx, sy) where it was. */
export function zoomAround(c: Camera, zoom: number, sx: number, sy: number, room: Room, view: Viewport): void {
  const before = screenToWorld(c, sx, sy);
  c.zoom = clampZoom(zoom);
  c.x = before.x - sx / c.zoom;
  c.y = before.y - sy / c.zoom;
  clampCamera(c, room, view);
}

/** Zooms by `factor` (above 1 in, below 1 out) around (sx, sy). */
export function zoomBy(c: Camera, factor: number, sx: number, sy: number, room: Room, view: Viewport): void {
  if (!(factor > 0) || !Number.isFinite(factor)) return;
  zoomAround(c, c.zoom * factor, sx, sy, room, view);
}

/** A key press in (+1) or out (−1) around the middle of the view (the + and − keys). */
export function zoomAtCentre(c: Camera, dir: number, room: Room, view: Viewport): void {
  zoomBy(c, dir > 0 ? BALANCE.ui.zoomKeyStep : 1 / BALANCE.ui.zoomKeyStep, view.w / 2, view.h / 2, room, view);
}

/** A wheel turn of `deltaY` (in `mode`: 0 pixels, 1 lines, 2 pages) around the cursor: smooth, by its travel. */
export function wheelZoom(c: Camera, deltaY: number, mode: 0 | 1 | 2, sx: number, sy: number, room: Room, view: Viewport): void {
  // Line and page deltas (Firefox mouse wheels) become pixels.
  const px = mode === 1 ? deltaY * BALANCE.ui.wheelLinePx : mode === 2 ? deltaY * view.h : deltaY;
  zoomBy(c, Math.exp(-px * BALANCE.ui.zoomPerWheelUnit), sx, sy, room, view);
}

/** Home: zoom 1 and the room centred. */
export function resetCamera(c: Camera, room: Room, view: Viewport): void {
  c.zoom = 1;
  centerCamera(c, room, view);
  clampCamera(c, room, view);
}

/** A tile of margin on each side of the floor: the fit keeps the walls in view too. */
const WALL_TILES = 2;
/** The zoom a phone starts at and zooms out to by itself: a finger needs a tile of 32 px. */
export const PHONE_FIT_MIN: number = BALANCE.ui.phoneZoom;

/** The zoom at which the room and its walls just fit the view (M110; continuous since M119), at least `floor`. */
export function fitZoom(room: Room, view: Viewport, floor = ZOOM_MIN): number {
  const across = (room.cols + WALL_TILES) * T;
  const down = (room.rows + WALL_TILES) * T;
  const fits = Math.min(view.w / across, view.h / down);
  return Math.max(floor, Math.min(ZOOM_MAX, fits));
}

/** Is the camera at the fit (the zoom button's state)? */
export function isFitted(c: Camera, room: Room, view: Viewport): boolean {
  return Math.abs(c.zoom - fitZoom(room, view)) < 1e-3;
}

/** A new room shape (the first frame, a move, an expansion, a load): zoomed out until it fits, never in, and centred. */
export function frameRoom(c: Camera, room: Room, view: Viewport, floor = ZOOM_MIN): void {
  c.zoom = Math.min(c.zoom, fitZoom(room, view, Math.min(floor, c.zoom)));
  centerCamera(c, room, view);
  clampCamera(c, room, view);
}

/** Key 0 and the status bar's zoom button: the whole room as big as it fits, centred. */
export function fitRoom(c: Camera, room: Room, view: Viewport): void {
  c.zoom = fitZoom(room, view);
  centerCamera(c, room, view);
  clampCamera(c, room, view);
}

/** Pans just far enough to bring a tile wholly into view (a pick from the room's overview, M110). */
export function showTile(c: Camera, tx: number, ty: number, room: Room, view: Viewport): void {
  const viewW = view.w / c.zoom;
  const viewH = view.h / c.zoom;
  const x = tx * T;
  const y = ty * T;
  if (x < c.x) c.x = x;
  else if (x + T > c.x + viewW) c.x = x + T - viewW;
  if (y < c.y) c.y = y;
  else if (y + T > c.y + viewH) c.y = y + T - viewH;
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
