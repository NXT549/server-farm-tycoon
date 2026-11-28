// The pixel icons (DESIGN §27.3, decision RB-L8): every icon is a 16×16 grid of palette letters, and turns into
// an SVG image the same way every time.
import { describe, expect, it } from 'vitest';
import { expandRow, iconRows, iconSvg, iconUrl, ICON_IDS, ICON_PX } from '../../app/icons/index';
import { CLEAR, PALETTE } from '../../app/icons/palette';
import { PIXELS } from '../../app/icons/pixels';

describe('pixel icons', () => {
  it('expands run-length rows and leaves literal rows alone', () => {
    expect(expandRow('3.k8Gk3.')).toBe('...kGGGGGGGGk...');
    expect(expandRow('16k')).toBe('k'.repeat(16));
    expect(expandRow('..kk..')).toBe('..kk..');
  });

  it('draws every icon on at most 16 rows of exactly 16 pixels', () => {
    for (const id of ICON_IDS) {
      const raw = PIXELS[id] as readonly string[];
      expect(raw.length, id).toBeLessThanOrEqual(ICON_PX);
      raw.forEach((row, y) => expect(expandRow(row).length, `${id} row ${y}: ${row}`).toBeLessThanOrEqual(ICON_PX));
      // A run-length row says how wide it is, so a typo shows: written rows must add up to exactly 16.
      raw.forEach((row, y) => {
        if (/\d/.test(row)) expect(expandRow(row).length, `${id} row ${y}: ${row}`).toBe(ICON_PX);
      });
      expect(iconRows(id)).toHaveLength(ICON_PX);
    }
  });

  it('uses only palette letters', () => {
    const letters = new Set([CLEAR, ...Object.keys(PALETTE)]);
    for (const id of ICON_IDS) {
      for (const row of iconRows(id)) for (const ch of row) expect(letters.has(ch), `${id}: '${ch}'`).toBe(true);
    }
  });

  it('never draws an empty icon', () => {
    for (const id of ICON_IDS) expect(iconRows(id).join('').replaceAll(CLEAR, '').length, id).toBeGreaterThan(8);
  });

  it('makes a crisp SVG and caches its URL', () => {
    const svg = iconSvg('tower');
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg).toContain('viewBox="0 0 16 16"');
    expect(svg).toMatch(/<rect x="\d+" y="\d+" width="\d+" height="1" fill="#[0-9a-f]{6}"\/>/);
    expect(iconUrl('tower')).toBe(iconUrl('tower'));
    expect(iconUrl('tower').startsWith('data:image/svg+xml,')).toBe(true);
  });
});
