// The room's pure drawing parts (DESIGN §27.6, decision RB-L10): the bitmap font, one-pixel lines, the zoom steps
// and the draw order. The pictures themselves are held by the screenshot baselines (tests/e2e/room.spec.ts).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { GLYPHS, GLYPH_SIZE, glyphRows, textWidth } from '../../app/canvas/font';
import { inDrawOrder } from '../../app/canvas/layers/entities';
import { fitCamera } from '../../app/canvas/fit';
import { hash2, linePoints, LP } from '../../app/canvas/px';
import { fitRoom, fitStep, frameRoom, nearestStep, PHONE_FIT_MIN, showTile, stepZoom, wheelZoom, zoomAtCentre } from '../../app/input/camera';
import type { Entity } from '../../core/index';

const ZOOM_STEPS: readonly number[] = BALANCE.ui.zoomSteps;
const WHEEL_STEP_PX = BALANCE.ui.wheelStepPx;

const ROOM = { cols: 16, rows: 8 };
const VIEW = { w: 800, h: 500 };
const cam = (zoom = 1) => ({ x: 0, y: 0, zoom });

describe('the bitmap fonts', () => {
  it('give every glyph its full size, ink or clear only', () => {
    for (const size of ['big', 'small'] as const) {
      const { w, h } = GLYPH_SIZE[size];
      for (const ch of GLYPHS[size]) {
        const rows = glyphRows(size, ch);
        expect(rows, `${size} ${ch}`).toHaveLength(h);
        for (const r of rows ?? []) expect(r, `${size} ${ch}`).toMatch(new RegExp(`^[#.]{${w}}$`));
      }
    }
  });

  it('measure a line as glyphs plus one pixel between them', () => {
    expect(textWidth('')).toBe(0);
    expect(textWidth('A')).toBe(GLYPH_SIZE.big.w);
    expect(textWidth('$40', 'big')).toBe(3 * GLYPH_SIZE.big.w + 2);
    expect(textWidth('150W', 'small')).toBe(4 * GLYPH_SIZE.small.w + 3);
  });

  it('can write a price, a temperature and a power reading', () => {
    for (const ch of '$1,234.5 +-%°C') if (ch !== ' ') expect(GLYPHS.big.includes(ch) || GLYPHS.big.includes(ch.toUpperCase()), ch).toBe(true);
    for (const ch of '0123456789.kW+$') expect(GLYPHS.small.includes(ch), ch).toBe(true);
  });
});

describe('one-pixel lines', () => {
  it('run from end to end with no gaps', () => {
    for (const [x0, y0, x1, y1] of [[0, 0, 10, 3], [5, 5, -4, 9], [2, 7, 2, -3], [0, 0, 0, 0]] as const) {
      const pts = linePoints(x0, y0, x1, y1);
      expect(pts[0]).toEqual([x0, y0]);
      expect(pts[pts.length - 1]).toEqual([x1, y1]);
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1] ?? [0, 0];
        const [bx, by] = pts[i] ?? [0, 0];
        expect(Math.max(Math.abs(bx - ax), Math.abs(by - ay))).toBe(1);
      }
    }
  });

  it('hash tiles the same way every time', () => {
    expect(hash2(3, 4)).toBe(hash2(3, 4));
    expect(hash2(3, 4)).not.toBe(hash2(4, 3));
  });
});

describe('zoom steps (whole logical pixels)', () => {
  it('make every step a whole number of screen pixels per logical pixel', () => {
    for (const z of ZOOM_STEPS) expect(Number.isInteger(Math.round(((BALANCE.room.tilePx * z) / LP) * 1e9) / 1e9)).toBe(true);
    expect(ZOOM_STEPS).toContain(1);
  });

  it('step in and out one at a time and stop at the ends', () => {
    const c = cam();
    zoomAtCentre(c, 1, ROOM, VIEW);
    expect(c.zoom).toBe(ZOOM_STEPS[nearestStep(1) + 1]);
    for (let i = 0; i < 20; i++) zoomAtCentre(c, 1, ROOM, VIEW);
    expect(c.zoom).toBe(ZOOM_STEPS[ZOOM_STEPS.length - 1]);
    for (let i = 0; i < 20; i++) zoomAtCentre(c, -1, ROOM, VIEW);
    expect(c.zoom).toBe(ZOOM_STEPS[0]);
  });

  it('keep the point under the cursor where it was', () => {
    const c = cam();
    const before = { x: c.x + 300 / c.zoom, y: c.y + 200 / c.zoom };
    stepZoom(c, 1, 300, 200, { cols: 100, rows: 100 }, VIEW);
    expect(c.x + 300 / c.zoom).toBeCloseTo(before.x, 6);
    expect(c.y + 200 / c.zoom).toBeCloseTo(before.y, 6);
  });

  it('turn wheel travel into steps, adding up small touchpad deltas', () => {
    const c = cam();
    const acc = { px: 0 };
    for (let i = 0; i < 4; i++) wheelZoom(c, -WHEEL_STEP_PX / 4 + 1, 0, 0, 0, ROOM, VIEW, acc);
    expect(c.zoom).toBe(1); // not a full notch yet
    wheelZoom(c, -10, 0, 0, 0, ROOM, VIEW, acc);
    expect(c.zoom).toBe(ZOOM_STEPS[nearestStep(1) + 1]);
    // Turning the other way answers at once, with nothing saved up from before.
    wheelZoom(c, WHEEL_STEP_PX, 0, 0, 0, ROOM, VIEW, acc);
    expect(c.zoom).toBe(1);
  });

  it('fit a whole room into a small view, at a whole pixel scale when there is room for one', () => {
    for (const [w, h] of [[230, 160], [700, 400], [1200, 700]] as const) {
      const fit = fitCamera(ROOM, { w, h }, 1);
      const scale = (BALANCE.room.tilePx * fit.zoom) / LP;
      if (scale >= 1) expect(Number.isInteger(Math.round(scale * 1e9) / 1e9), `${w}×${h}`).toBe(true);
      expect((ROOM.cols + 2) * LP * scale).toBeLessThanOrEqual(w + 1e-9);
      expect((ROOM.rows + 2) * LP * scale).toBeLessThanOrEqual(h + 1e-9);
    }
  });
});

describe('fitting the room (M110)', () => {
  const T = BALANCE.room.tilePx;
  /** The room and its walls (a tile each side) at `zoom`, against the view. */
  const fits = (room: { cols: number; rows: number }, view: { w: number; h: number }, zoom: number): boolean =>
    (room.cols + 2) * T * zoom <= view.w && (room.rows + 2) * T * zoom <= view.h;

  it('picks the largest zoom step at which the room and its walls fit, or the smallest when none does', () => {
    for (const [w, h] of [[300, 200], [768, 567], [1324, 927], [2400, 1400]] as const) {
      for (const room of [{ cols: 10, rows: 6 }, ROOM, { cols: 30, rows: 10 }]) {
        const z = fitStep(room, { w, h });
        expect(ZOOM_STEPS).toContain(z);
        const bigger = ZOOM_STEPS.filter((s) => s > z);
        for (const s of bigger) expect(fits(room, { w, h }, s), `${room.cols}×${room.rows} in ${w}×${h} at ${s}`).toBe(false);
        if (z > (ZOOM_STEPS[0] ?? 1)) expect(fits(room, { w, h }, z)).toBe(true);
      }
    }
    expect(fitStep({ cols: 30, rows: 10 }, { w: 100, h: 100 })).toBe(ZOOM_STEPS[0]);
    expect(fitStep({ cols: 30, rows: 10 }, { w: 100, h: 100 }, PHONE_FIT_MIN)).toBe(PHONE_FIT_MIN);
  });

  it('zooms a new room out until it fits, never in, and no further out than the floor', () => {
    const big = { cols: 18, rows: 9 };
    const c = cam(1);
    frameRoom(c, big, { w: 768, h: 567 });
    expect(c.zoom).toBe(fitStep(big, { w: 768, h: 567 }));
    expect(c.zoom).toBeLessThan(1);
    const small = cam(1);
    frameRoom(small, { cols: 10, rows: 6 }, { w: 1324, h: 927 }); // would fit at 2×: it stays at 1×
    expect(small.zoom).toBe(1);
    const phone = cam(PHONE_FIT_MIN);
    frameRoom(phone, { cols: 30, rows: 10 }, { w: 330, h: 430 }, PHONE_FIT_MIN);
    expect(phone.zoom).toBe(PHONE_FIT_MIN);
    const pinched = cam(ZOOM_STEPS[0]); // the player zoomed out further themselves: left as it is
    frameRoom(pinched, { cols: 10, rows: 6 }, { w: 330, h: 430 }, PHONE_FIT_MIN);
    expect(pinched.zoom).toBe(ZOOM_STEPS[0]);
  });

  it('centres the room it frames, and Fit zooms in as far as the room still fits', () => {
    const view = { w: 1324, h: 927 };
    const room = { cols: 10, rows: 6 };
    const c = cam(1);
    fitRoom(c, room, view);
    expect(c.zoom).toBe(fitStep(room, view));
    expect(c.zoom).toBeGreaterThan(1);
    expect(c.x + view.w / (2 * c.zoom)).toBeCloseTo((room.cols * T) / 2, 6);
    expect(c.y + view.h / (2 * c.zoom)).toBeCloseTo((room.rows * T) / 2, 6);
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

describe('draw order', () => {
  it('draws by row, then column, so a tall machine covers what stands behind it', () => {
    const e = (id: number, x: number, y: number): Entity => ({ id, kind: 'rack', x, y });
    expect(inDrawOrder([e(1, 3, 2), e(2, 1, 2), e(3, 5, 0), e(4, 0, 4)]).map((x) => x.id)).toEqual([3, 2, 1, 4]);
  });
});
