// The room's pure drawing parts (DESIGN §30.5, decision LK2): the frame's two transforms and its cache scale, the
// continuous zoom and Fit, the cables' curves, the heat map's colours, the status lights and the draw order. The
// pictures themselves are held by the screenshot baselines (tests/e2e/room.spec.ts).
import { describe, expect, it } from 'vitest';
import { BALANCE, ERA_IDS } from '../../content/index';
import { Frame, rgba, scaleBucket, T, type Ctx2D } from '../../app/canvas/frame';
import { hash2 } from '../../app/canvas/noise';
import { ERA_LOOK } from '../../app/canvas/art/room';
import { LED, ledOf } from '../../app/canvas/art/entities';
import { inDrawOrder } from '../../app/canvas/layers/entities';
import { cableCurve, heatColour } from '../../app/canvas/layers/overlay';
import {
  fitRoom,
  fitZoom,
  frameRoom,
  isFitted,
  PHONE_FIT_MIN,
  showTile,
  wheelZoom,
  ZOOM_MAX,
  ZOOM_MIN,
  zoomAtCentre,
  zoomBy,
} from '../../app/input/camera';
import type { Entity, Server } from '../../core/index';

const ROOM = { cols: 16, rows: 8 };
const BIG = { cols: 100, rows: 100 };
const VIEW = { w: 800, h: 500 };
const cam = (zoom = 1) => ({ x: 0, y: 0, zoom });
const KEY = BALANCE.ui.zoomKeyStep;
const PER_UNIT = BALANCE.ui.zoomPerWheelUnit;

/** A context that only records the transforms it is given: the frame never draws by itself. */
function recorder(): { c: Ctx2D; calls: number[][] } {
  const calls: number[][] = [];
  const c = { setTransform: (...m: number[]) => calls.push(m) } as unknown as Ctx2D; // only setTransform is called
  return { c, calls };
}

describe('the frame (world pixels, screen text)', () => {
  it('maps world pixels to device pixels at the zoom and the screen density', () => {
    const { c, calls } = recorder();
    const f = new Frame(c, 2, 1.5, 100, 50, 300, 150);
    expect(f.k).toBe(3);
    expect(f.px).toBe(0.5); // a line 2 × px wide is 1 CSS pixel at this zoom
    f.world();
    f.screen();
    expect(calls).toEqual([
      [3, 0, 0, 3, -300, -150],
      [1.5, 0, 0, 1.5, 0, 0],
    ]);
    expect([f.sx(100), f.sy(60)]).toEqual([0, 20]);
    expect(f.view).toEqual({ x: 100, y: 50, w: 100, h: 50 });
  });

  it('caches pictures at quarter octaves, never smaller than they are drawn, between 1/4 and 8', () => {
    for (const k of [0.3, 0.5, 0.9, 1, 1.1, 1.5, 2, 3, 4.5, 7.9]) {
      const q = scaleBucket(k);
      expect(q, `k ${k}`).toBeGreaterThanOrEqual(k);
      expect(q / k, `k ${k}`).toBeLessThan(2 ** 0.25 + 1e-9);
      expect(Number.isInteger(Math.round(Math.log2(q) * 4 * 1e6) / 1e6), `k ${k}`).toBe(true);
    }
    expect(scaleBucket(1)).toBe(1);
    expect(scaleBucket(2)).toBe(2);
    expect(scaleBucket(0.01)).toBe(0.25);
    expect(scaleBucket(40)).toBe(8);
    // A small change of zoom keeps the bucket, so the cached pictures stay.
    expect(scaleBucket(1.05)).toBe(scaleBucket(1.1));
  });

  it('writes a colour at an alpha, clamped', () => {
    expect(rgba('#102030', 0.5)).toBe('rgba(16,32,48,0.500)');
    expect(rgba('#ffffff', 2)).toBe('rgba(255,255,255,1.000)');
    expect(rgba('red', 0.5)).toBe('red');
  });

  it('hashes tiles the same way every time', () => {
    expect(hash2(3, 4)).toBe(hash2(3, 4));
    expect(hash2(3, 4)).not.toBe(hash2(4, 3));
  });
});

describe('the zoom (continuous since M119)', () => {
  it('steps in and out by a factor from the keyboard, and stops at the ends', () => {
    const c = cam();
    zoomAtCentre(c, 1, BIG, VIEW);
    expect(c.zoom).toBeCloseTo(KEY, 9);
    zoomAtCentre(c, -1, BIG, VIEW);
    expect(c.zoom).toBeCloseTo(1, 9);
    for (let i = 0; i < 30; i++) zoomAtCentre(c, 1, BIG, VIEW);
    expect(c.zoom).toBe(ZOOM_MAX);
    for (let i = 0; i < 30; i++) zoomAtCentre(c, -1, BIG, VIEW);
    expect(c.zoom).toBe(ZOOM_MIN);
  });

  it('keeps the point under the cursor where it was', () => {
    const c = { x: 400, y: 300, zoom: 1 };
    const before = { x: c.x + 300 / c.zoom, y: c.y + 200 / c.zoom };
    zoomBy(c, 1.7, 300, 200, BIG, VIEW);
    expect(c.zoom).toBeCloseTo(1.7, 9);
    expect(c.x + 300 / c.zoom).toBeCloseTo(before.x, 6);
    expect(c.y + 200 / c.zoom).toBeCloseTo(before.y, 6);
  });

  it('follows the wheel smoothly: two half turns are one turn, and turning back answers at once', () => {
    const halves = cam();
    wheelZoom(halves, -60, 0, 0, 0, BIG, VIEW);
    wheelZoom(halves, -60, 0, 0, 0, BIG, VIEW);
    const whole = cam();
    wheelZoom(whole, -120, 0, 0, 0, BIG, VIEW);
    expect(halves.zoom).toBeCloseTo(whole.zoom, 9);
    expect(whole.zoom).toBeCloseTo(Math.exp(120 * PER_UNIT), 9);
    // A touchpad's tiny deltas move it a tiny bit, not nothing.
    const pad = cam();
    wheelZoom(pad, -2, 0, 0, 0, BIG, VIEW);
    expect(pad.zoom).toBeGreaterThan(1);
    wheelZoom(whole, 120, 0, 0, 0, BIG, VIEW);
    expect(whole.zoom).toBeCloseTo(1, 9);
  });

  it('reads a mouse wheel that counts in lines as lines of pixels', () => {
    const lines = cam();
    wheelZoom(lines, -1, 1, 0, 0, BIG, VIEW);
    const pixels = cam();
    wheelZoom(pixels, -BALANCE.ui.wheelLinePx, 0, 0, 0, BIG, VIEW);
    expect(lines.zoom).toBeCloseTo(pixels.zoom, 9);
  });

  it('ignores a factor that is not a number above zero', () => {
    const c = cam();
    for (const bad of [0, -2, Number.NaN, Number.POSITIVE_INFINITY]) zoomBy(c, bad, 0, 0, BIG, VIEW);
    expect(c).toEqual(cam());
  });
});

describe('fitting the room (M110; continuous since M119)', () => {
  /** The room and its walls (a tile each side) at `zoom`, against the view. */
  const fits = (room: { cols: number; rows: number }, view: { w: number; h: number }, zoom: number): boolean =>
    (room.cols + 2) * T * zoom <= view.w + 1e-9 && (room.rows + 2) * T * zoom <= view.h + 1e-9;

  it('finds the zoom at which the room and its walls just fit, within the zoom range', () => {
    for (const [w, h] of [[300, 200], [768, 567], [1324, 927], [2400, 1400]] as const) {
      for (const room of [{ cols: 10, rows: 6 }, ROOM, { cols: 30, rows: 10 }]) {
        const z = fitZoom(room, { w, h });
        expect(z).toBeGreaterThanOrEqual(ZOOM_MIN);
        expect(z).toBeLessThanOrEqual(ZOOM_MAX);
        if (z > ZOOM_MIN && z < ZOOM_MAX) {
          expect(fits(room, { w, h }, z), `${room.cols}×${room.rows} in ${w}×${h}`).toBe(true);
          expect(fits(room, { w, h }, z * 1.01), `${room.cols}×${room.rows} in ${w}×${h}: snug`).toBe(false);
        }
      }
    }
    expect(fitZoom({ cols: 30, rows: 10 }, { w: 100, h: 100 })).toBe(ZOOM_MIN);
    expect(fitZoom({ cols: 30, rows: 10 }, { w: 100, h: 100 }, PHONE_FIT_MIN)).toBe(PHONE_FIT_MIN);
    expect(fitZoom({ cols: 2, rows: 2 }, { w: 4000, h: 4000 })).toBe(ZOOM_MAX);
  });

  it('zooms a new room out until it fits, never in, and no further out than the floor', () => {
    const big = { cols: 18, rows: 9 };
    const c = cam(1);
    frameRoom(c, big, { w: 768, h: 567 });
    expect(c.zoom).toBe(fitZoom(big, { w: 768, h: 567 }));
    expect(c.zoom).toBeLessThan(1);
    const small = cam(1);
    frameRoom(small, { cols: 10, rows: 6 }, { w: 1324, h: 927 }); // would fit at 2×: it stays at 1×
    expect(small.zoom).toBe(1);
    const phone = cam(PHONE_FIT_MIN);
    frameRoom(phone, { cols: 30, rows: 10 }, { w: 330, h: 430 }, PHONE_FIT_MIN);
    expect(phone.zoom).toBe(PHONE_FIT_MIN);
    const pinched = cam(ZOOM_MIN); // the player zoomed out further themselves: left as it is
    frameRoom(pinched, { cols: 10, rows: 6 }, { w: 330, h: 430 }, PHONE_FIT_MIN);
    expect(pinched.zoom).toBe(ZOOM_MIN);
  });

  it('centres the room it frames; Fit zooms in as far as the room still fits, and knows when it is there', () => {
    const view = { w: 1324, h: 927 };
    const room = { cols: 10, rows: 6 };
    const c = cam(1);
    expect(isFitted(c, room, view)).toBe(false);
    fitRoom(c, room, view);
    expect(c.zoom).toBe(fitZoom(room, view));
    expect(c.zoom).toBeGreaterThan(1);
    expect(isFitted(c, room, view)).toBe(true);
    expect(c.x + view.w / (2 * c.zoom)).toBeCloseTo((room.cols * T) / 2, 6);
    expect(c.y + view.h / (2 * c.zoom)).toBeCloseTo((room.rows * T) / 2, 6);
    zoomAtCentre(c, -1, room, view);
    expect(isFitted(c, room, view)).toBe(false);
  });

  it('pans just far enough to show a tile that is out of view, and not at all for one in view', () => {
    const room = { cols: 30, rows: 10 };
    const view = { w: 480, h: 336 };
    const c = cam(1);
    showTile(c, 2, 2, room, view);
    expect(c).toMatchObject({ x: 0, y: 0 });
    showTile(c, 25, 8, room, view);
    expect(c.x).toBe(26 * T - view.w);
    expect(c.y).toBe(9 * T - view.h);
    showTile(c, 1, 0, room, view);
    expect(c).toMatchObject({ x: T, y: 0 });
  });
});

describe("the room's lines and colours", () => {
  it('runs a cable from tile middle to tile middle, sagging a little, never by more than half a tile', () => {
    for (const [ax, ay, bx, by] of [[0, 0, 6, 0], [1, 1, 1, 7], [2, 5, 9, 1], [0, 0, 30, 20], [3, 3, 3, 3]] as const) {
      const k = cableCurve(ax, ay, bx, by);
      expect([k.x0, k.y0, k.x1, k.y1]).toEqual([ax * T + T / 2, ay * T + T / 2, bx * T + T / 2, by * T + T / 2]);
      const sag = Math.hypot(k.cx - (k.x0 + k.x1) / 2, k.cy - (k.y0 + k.y1) / 2);
      expect(sag).toBeLessThanOrEqual(T / 2 + 1e-9);
      for (const v of Object.values(k)) expect(Number.isFinite(v)).toBe(true);
    }
    // Across the room it hangs downward; straight down, it bows to the right.
    expect(cableCurve(0, 0, 6, 0).cy).toBeGreaterThan(T / 2);
    expect(cableCurve(1, 1, 1, 7).cx).toBeGreaterThan(T * 1.5);
  });

  it('colours the heat map clear in the comfortable band, blue below it, and stronger the hotter up to critical', () => {
    const H = BALANCE.heat;
    const clear = (H.ambient + H.warn) / 2;
    expect(heatColour(clear)[3]).toBe(0);
    expect(heatColour(H.ambient)[3]).toBeGreaterThan(0);
    const alphas = [H.warn, (H.warn + H.crit) / 2, H.crit].map((t) => heatColour(t)[3]);
    for (let i = 1; i < alphas.length; i++) expect(alphas[i] ?? 0).toBeGreaterThan(alphas[i - 1] ?? 0);
    expect(heatColour(H.crit + 10)).toEqual(heatColour(H.crit)); // past critical it holds at its strongest
    for (const t of [-50, 0, H.ambient, H.warn, H.crit, 500]) {
      const [r, g, b, a] = heatColour(t);
      for (const ch of [r, g, b]) expect(ch >= 0 && ch <= 255).toBe(true);
      expect(a >= 0 && a <= 1).toBe(true);
    }
  });

  it("lights a server by its state: green online, blinking while it restarts or fails, dark when tripped", () => {
    const s = (status: Server['status'], wear = 0): Server => ({ id: 1, kind: 'basic', status, wear, timer: 0 });
    expect([LED.on, LED.dim]).toContain(ledOf(s('online'), 0));
    const failed = [0, 250, 500, 750, 1000].map((t) => ledOf(s('failed'), t));
    expect(new Set(failed)).toEqual(new Set([LED.red, LED.redDim]));
    expect(new Set([0, 250, 500, 750, 1000].map((t) => ledOf(s('restarting'), t)))).toEqual(new Set([LED.amber, LED.orange]));
    expect(ledOf(s('tripped'), 0)).toBeNull();
    const worn = new Set([0, 500, 1000, 1500, 2000].map((t) => ledOf(s('online', BALANCE.wear.failFrom), t)));
    expect(worn.has(LED.amber)).toBe(true);
  });

  it('gives every era its own floor and accent', () => {
    const floors = new Set(ERA_IDS.map((e) => ERA_LOOK[e].floor));
    const accents = new Set(ERA_IDS.map((e) => ERA_LOOK[e].accent));
    expect(floors.size).toBe(ERA_IDS.length);
    expect(accents.size).toBe(ERA_IDS.length);
    for (const e of ERA_IDS) for (const v of [ERA_LOOK[e].floor, ERA_LOOK[e].wall, ERA_LOOK[e].accent]) expect(v).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe('draw order', () => {
  it('draws by row, then column, so a tall machine covers what stands behind it', () => {
    const e = (id: number, x: number, y: number): Entity => ({ id, kind: 'rack', x, y });
    expect(inDrawOrder([e(1, 3, 2), e(2, 1, 2), e(3, 5, 0), e(4, 0, 4)]).map((x) => x.id)).toEqual([3, 2, 1, 4]);
  });
});
