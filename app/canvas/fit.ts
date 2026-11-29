// A camera that shows the whole room in a small canvas (the HQ window's Room view, DESIGN §27.2): the largest
// whole number of device pixels per logical pixel that fits the room and its walls, centred, so the mini view is
// as crisp as the big one. A room too big for one device pixel per logical pixel is shrunk to fit.
import { BALANCE } from '../../content/index';
import type { Camera, Viewport } from '../view/state';
import { LP } from './px';

const T = BALANCE.room.tilePx;
const WALLS = 2; // a wall tile on each side

export function fitCamera(room: { cols: number; rows: number }, view: Viewport, dpr: number): Camera {
  const across = (room.cols + WALLS) * LP;
  const down = (room.rows + WALLS) * LP;
  const fits = Math.min((view.w * dpr) / across, (view.h * dpr) / down);
  const s = fits >= 1 ? Math.floor(fits) : fits;
  const zoom = (s * LP) / (T * dpr);
  return { zoom, x: (room.cols * T) / 2 - view.w / (2 * zoom), y: (room.rows * T) / 2 - view.h / (2 * zoom) };
}
