// The room's pure drawing parts (DESIGN §27.6, decision RB-L10): the bitmap font, one-pixel lines, the zoom steps
// and the draw order. The pictures themselves are held by the screenshot baselines (tests/e2e/room.spec.ts).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { GLYPHS, GLYPH_SIZE, glyphRows, textWidth } from '../../app/canvas/font';
import { inDrawOrder } from '../../app/canvas/layers/entities';
import { fitCamera } from '../../app/canvas/fit';
import { hash2, linePoints, LP } from '../../app/canvas/px';
import { nearestStep, stepZoom, wheelZoom, zoomAtCentre } from '../../app/input/camera';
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

describe('draw order', () => {
  it('draws by row, then column, so a tall machine covers what stands behind it', () => {
    const e = (id: number, x: number, y: number): Entity => ({ id, kind: 'rack', x, y });
    expect(inDrawOrder([e(1, 3, 2), e(2, 1, 2), e(3, 5, 0), e(4, 0, 4)]).map((x) => x.id)).toEqual([3, 2, 1, 4]);
  });
});
