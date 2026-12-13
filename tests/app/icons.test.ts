// The pixel icons and the Windows 98 shader (DESIGN §27.3, decision RB-L8 and the V21 art pass): every icon is a
// 16×16 drawing in materials and flat colours, shaded the same way every time into an SVG image.
import { describe, expect, it } from 'vitest';
import { ART16 } from '../../app/icons/art';
import { ART32 } from '../../app/icons/art32';
import { bannerUrl, gridSvg, gridUrl, iconRows, iconRows32, iconSvg, iconUrl, ICON_IDS, ICON_PX, sceneSky, sceneUrl, worldUrl } from '../../app/icons/index';
import { CABLE, EDGE_AT, ORBITS, WORLD, WORLD_AT, WORLD_H, WORLD_W, type MapPx } from '../../app/icons/world';
import { BANNER, BANNER_H, BANNER_W, SCENE_H, SCENE_W, SCENES } from '../../app/icons/scenes';
import { CLEAR, FLAT, LETTERS, MATERIALS, SHADOW, shade } from '../../app/icons/shade';
import { DECOR, RISE, SPRITE_H, SPRITES, type SpriteKind } from '../../app/canvas/art/sprites';
import { footprintOf } from '../../app/canvas/art/entities';
import { LCD_H, LCD_W, lcdImage, lcdRows } from '../../app/icons/lcd';
import { ERA_IDS } from '../../content/index';

/** Every row of a drawing is `w` wide, there are `h` rows, and every letter is one the shader knows. */
function wellFormed(name: string, rows: readonly string[], w: number | null, h: number | null): void {
  if (h !== null) expect(rows.length, name).toBe(h);
  const width = w ?? rows[0]?.length ?? 0;
  rows.forEach((row, y) => {
    expect(row.length, `${name} row ${y}`).toBe(width);
    for (const ch of row) expect(LETTERS.has(ch), `${name} row ${y}: '${ch}'`).toBe(true);
  });
}

describe('the Windows 98 shader', () => {
  it('bevels a material box: light top and left, dark bottom and right, base inside, black round it', () => {
    const out = shade(['.....', '.SSS.', '.SSS.', '.SSS.', '.....']);
    expect(out).toEqual(['kkkkk', 'kwwgk', 'kwsgk', 'kgggk', 'kkkkk']);
  });

  it('lets the shadow win where highlight and shadow meet, as on a Win98 button', () => {
    // A one-pixel-wide material has both edges on every pixel.
    expect(shade(['.S.'])[0]).toBe('kgk');
  });

  it('draws flat colours as they are, and outlines them too', () => {
    expect(shade(['...', '.r.', '...'])).toEqual(['.k.', 'krk', '.k.']);
  });

  it('closes the outer corner of a box but keeps a staircase thin', () => {
    const box = shade(['....', '.rr.', '.rr.', '....']);
    expect(box[0]).toBe('kkkk');
    const stairs = shade(['.....', '.r...', '..r..', '...r.', '.....']);
    expect(stairs[1]?.[3]).toBe(CLEAR); // two pixels off the line: no fattening
  });

  it('never outlines a "," gap, and never outlines black', () => {
    expect(shade([',r,'])[0]).toBe('.r.');
    expect(shade(['.k.'])[0]).toBe('.k.');
  });

  it('checkers a cast shadow by position, and outlines next to it as next to clear', () => {
    expect(shade([`${SHADOW.repeat(4)}`, `${SHADOW.repeat(4)}`])).toEqual(['.k.k', 'k.k.']);
    expect(shade([`r${SHADOW}${SHADOW}${SHADOW}`])[0]).toBe('rk.k'); // the outline, then the checker by position
  });

  it('bevels a region at the picture\'s edge only when asked, for pictures that run off it', () => {
    expect(shade(['SSS', 'SSS', 'SSS'])).toEqual(['wwg', 'wsg', 'ggg']);
    expect(shade(['SSS', 'SSS', 'SSS'], { bleed: true })).toEqual(['sss', 'sss', 'sss']);
    expect(shade(['SSS', 'SrS', 'SSS'], { bleed: true })).toEqual(['sgs', 'grw', 'sws']);
  });

  it('puts out only flat colours and clear', () => {
    const allowed = new Set([CLEAR, ...Object.keys(FLAT)]);
    for (const id of ICON_IDS) for (const row of iconRows(id)) for (const ch of row) expect(allowed.has(ch), `${id}: '${ch}'`).toBe(true);
  });

  it('shades every material into colours of the palette', () => {
    for (const [m, trio] of Object.entries(MATERIALS)) for (const c of trio) expect(c in FLAT, `${m} → ${c}`).toBe(true);
  });
});

describe('the icons', () => {
  it('are drawn on exactly 16 rows of 16 pixels', () => {
    for (const id of ICON_IDS) {
      const raw = ART16[id] as readonly string[];
      expect(raw.length, id).toBe(ICON_PX);
      raw.forEach((row, y) => expect(row.length, `${id} row ${y}: ${row}`).toBe(ICON_PX));
      expect(iconRows(id)).toHaveLength(ICON_PX);
    }
  });

  it('use only the letters the shader knows', () => {
    for (const id of ICON_IDS) for (const row of ART16[id] as readonly string[]) for (const ch of row) expect(LETTERS.has(ch), `${id}: '${ch}'`).toBe(true);
  });

  it('are never empty', () => {
    for (const id of ICON_IDS) expect(iconRows(id).join('').replaceAll(CLEAR, '').length, id).toBeGreaterThan(8);
  });

  it('have 32×32 drawings for where they show big, shaded softly, and fall back to the 16×16', () => {
    for (const [id, rows] of Object.entries(ART32)) wellFormed(id, rows ?? [], 32, 32);
    expect(iconRows32('rack')).toHaveLength(32);
    expect(iconRows32('snail')).toBeNull();
    expect(iconSvg('rack', 32)).toContain('viewBox="0 0 32 32"');
    expect(iconSvg('snail', 32)).toContain('viewBox="0 0 16 16"');
    expect(iconUrl('rack', 32)).not.toBe(iconUrl('rack'));
  });

  it('make a crisp SVG and cache its URL', () => {
    const svg = iconSvg('tower');
    expect(svg).toContain('shape-rendering="crispEdges"');
    expect(svg).toContain('viewBox="0 0 16 16"');
    expect(svg).toMatch(/<rect x="\d+" y="\d+" width="\d+" height="1" fill="#[0-9a-f]{6}"\/>/);
    expect(iconUrl('tower')).toBe(iconUrl('tower'));
    expect(iconUrl('tower').startsWith('data:image/svg+xml,')).toBe(true);
    expect(gridSvg(['kw'])).toContain('viewBox="0 0 2 1"');
  });
});

describe('the LCD counter', () => {
  const lit = (rows: string[]): number => rows.join('').split('e').length - 1;

  it('lights the segments of each digit, the dark ones only faintly', () => {
    const eight = lcdRows('8');
    expect(eight).toHaveLength(LCD_H);
    expect(eight.every((r) => r.length === LCD_W)).toBe(true);
    const one = lcdRows('1');
    expect(lit(one)).toBeLessThan(lit(eight));
    expect(lit(lcdRows('0')) + lit(lcdRows('-'))).toBe(lit(eight)); // 0 and − together are 8
    expect(lit(lcdRows('6'))).toBeGreaterThan(lit(lcdRows('7')));
    // Dark segments show as a scatter of dim green, never as much as a lit one.
    const dim = one.join('').split('d').length - 1;
    expect(dim).toBeGreaterThan(0);
    expect(dim).toBeLessThan(lit(eight) - lit(one));
  });

  it('spaces characters, and draws a comma with a tail and a point without', () => {
    expect(lcdRows('12')[0]?.length).toBe(LCD_W * 2 + 2);
    const comma = lcdRows(',');
    const point = lcdRows('.');
    expect(comma[LCD_H - 1]).not.toBe(point[LCD_H - 1]);
    expect(lit(comma)).toBeGreaterThan(lit(point));
    expect(lit(lcdRows('x'))).toBe(0); // anything else is a gap
  });

  it('makes a crisp image of the number, its size in pixels', () => {
    const img = lcdImage('35,206');
    expect(img.url.startsWith('data:image/svg+xml,')).toBe(true);
    expect(img.h).toBe(LCD_H);
    expect(img.w).toBe(lcdRows('35,206')[0]?.length);
    expect(lcdImage('35,206').url).toBe(img.url);
  });
});

describe('the room and the wizard', () => {
  it('draw every machine on a 16-wide sprite that rises above its tile', () => {
    for (const [kind, rows] of Object.entries(SPRITES)) wellFormed(kind, rows, 16, SPRITE_H);
  });

  it('cast a shadow from the part of each machine that stands on its tile', () => {
    for (const kind of Object.keys(SPRITES) as SpriteKind[]) {
      const f = footprintOf(kind);
      expect(f.x1, kind).toBeGreaterThan(f.x0);
      expect(f.y0, kind).toBeGreaterThanOrEqual(RISE);
      expect(f.y1, kind).toBeLessThan(SPRITE_H);
    }
  });

  it('draw the wall decor with known letters', () => {
    for (const [kind, rows] of Object.entries(DECOR)) wellFormed(kind, rows, null, null);
  });

  it('draw the Welcome banner, the road through the eras, at its size', () => {
    wellFormed('banner', BANNER, BANNER_W, BANNER_H);
    expect(bannerUrl().startsWith('data:image/svg+xml,')).toBe(true);
    expect(bannerUrl()).toBe(bannerUrl());
  });

  it('give every era its wizard picture, with a sky to fill above it', () => {
    for (const era of ERA_IDS) {
      wellFormed(`era ${era}`, SCENES[era], SCENE_W, SCENE_H);
      expect(sceneUrl(era).startsWith('data:image/svg+xml,')).toBe(true);
      expect(sceneSky(era)).toMatch(/^#[0-9a-f]{6}$/);
    }
  });
});

describe('the world map (V23 M113, decision UI8)', () => {
  /** The sea's letters: navy, and the blue of the shelf and the graticule. Every other letter is land. */
  const SEA = new Set(['n', 'b']);
  const at = ([x, y]: MapPx): string => WORLD[y]?.[x] ?? '?';

  it('is drawn at its size in flat colours only: it is lit when it is generated', () => {
    wellFormed('world', WORLD, WORLD_W, WORLD_H);
    for (const row of WORLD) for (const ch of row) expect(ch in FLAT, `'${ch}'`).toBe(true);
    expect(worldUrl().startsWith('data:image/svg+xml,')).toBe(true);
    expect(worldUrl()).toBe(worldUrl());
    expect(gridUrl(['k.', '.w'])).toBe(`data:image/svg+xml,${encodeURIComponent(gridSvg(['k.', '.w']))}`);
  });

  it('has land and sea: the sea is most of it', () => {
    const cells = WORLD.join('');
    const sea = [...cells].filter((ch) => SEA.has(ch)).length;
    expect(sea / cells.length).toBeGreaterThan(0.5);
    expect(sea).toBeLessThan(cells.length);
  });

  it('puts every location and every edge cache on land', () => {
    for (const [id, p] of Object.entries(WORLD_AT)) expect(SEA.has(at(p)), id).toBe(false);
    for (const p of EDGE_AT) expect(SEA.has(at(p)), p.join(',')).toBe(false);
  });

  it('lays the cable at sea, in three unbroken runs that wrap round the date line', () => {
    for (const p of CABLE) expect(SEA.has(at(p)), p.join(',')).toBe(true);
    let jumps = 0;
    for (let i = 1; i < CABLE.length; i++) {
      const [ax, ay] = CABLE[i - 1] ?? [0, 0];
      const [bx, by] = CABLE[i] ?? [0, 0];
      const dx = Math.min(Math.abs(bx - ax), WORLD_W - Math.abs(bx - ax));
      if (dx > 1 || Math.abs(by - ay) > 1) jumps++;
    }
    expect(jumps).toBe(2);
    expect(new Set(CABLE.map((p) => p.join(','))).size).toBe(CABLE.length);
  });

  it('gives each low orbit a track across the whole map', () => {
    expect(ORBITS.length).toBeGreaterThan(0);
    for (const track of ORBITS) {
      expect(track).toHaveLength(WORLD_W);
      track.forEach(([x, y], i) => {
        expect(x).toBe(i);
        expect(y >= 0 && y < WORLD_H).toBe(true);
      });
    }
  });
});
