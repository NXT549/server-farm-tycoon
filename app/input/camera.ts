// The camera (rebuild step 7.3): pure maths on a {x, y, zoom} and the sizes of the room and the view,
// ported from src/render/canvas.ts and src/input.ts. The camera's x and y are the world-pixel position
// of the canvas's top-left corner; a tile is BALANCE.room.tilePx world pixels.
import { BALANCE } from '../../content/index';
import type { Camera, Viewport } from '../view/state';

const T = BALANCE.room.tilePx;
const ZOOM_STEPS: readonly number[] = BALANCE.ui.zoomSteps;
const WHEEL_STEP_PX = BALANCE.ui.wheelStepPx;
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

const ZOOM_MIN = ZOOM_STEPS[0] ?? 1;
const ZOOM_MAX = ZOOM_STEPS[ZOOM_STEPS.length - 1] ?? 1;
const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** The index of the zoom step nearest `z`. */
export function nearestStep(z: number): number {
  let best = 0;
  ZOOM_STEPS.forEach((s, i) => {
    if (Math.abs(s - z) < Math.abs((ZOOM_STEPS[best] ?? 1) - z)) best = i;
  });
  return best;
}

/** Sets the zoom and keeps the world point under (sx, sy) where it was. */
export function zoomAround(c: Camera, zoom: number, sx: number, sy: number, room: Room, view: Viewport): void {
  const before = screenToWorld(c, sx, sy);
  c.zoom = clampZoom(zoom);
  c.x = before.x - sx / c.zoom;
  c.y = before.y - sy / c.zoom;
  clampCamera(c, room, view);
}

/** Moves `dir` zoom steps (+1 in, −1 out) around (sx, sy); the zoom is always one of ZOOM_STEPS. */
export function stepZoom(c: Camera, dir: number, sx: number, sy: number, room: Room, view: Viewport): void {
  const i = Math.max(0, Math.min(ZOOM_STEPS.length - 1, nearestStep(c.zoom) + dir));
  zoomAround(c, ZOOM_STEPS[i] ?? 1, sx, sy, room, view);
}

/** One step in or out around the middle of the view (the + and − keys). */
export function zoomAtCentre(c: Camera, dir: number, room: Room, view: Viewport): void {
  stepZoom(c, dir, view.w / 2, view.h / 2, room, view);
}

/** Wheel travel not yet turned into a zoom step (a touchpad sends many small deltas). */
export interface WheelAcc {
  px: number;
}

/** A wheel turn of `deltaY` (in `mode`: 0 pixels, 1 lines, 2 pages) around the cursor: a step per WHEEL_STEP_PX. */
export function wheelZoom(c: Camera, deltaY: number, mode: 0 | 1 | 2, sx: number, sy: number, room: Room, view: Viewport, acc: WheelAcc): void {
  // Line and page deltas (Firefox mouse wheels) become pixels.
  const px = mode === 1 ? deltaY * BALANCE.ui.wheelLinePx : mode === 2 ? deltaY * view.h : deltaY;
  // A turn the other way drops what was saved up, so a reversal answers at once.
  if (Math.sign(px) !== Math.sign(acc.px)) acc.px = 0;
  acc.px += px;
  const steps = Math.trunc(acc.px / WHEEL_STEP_PX);
  if (steps === 0) return;
  acc.px -= steps * WHEEL_STEP_PX;
  stepZoom(c, -steps, sx, sy, room, view);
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
