// The icons and pictures (DESIGN §30.4, decision LK2): every icon is a vector drawing on a 24-unit grid in the text's
// colour, the era pictures and the Welcome banner are vector drawings in the era's accent. The pixel pieces the room's
// canvas still draws (the Windows 98 shader, the sprites, the script bubbles, the world map) are checked until M119
// redraws them.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ART16 } from '../../app/icons/art';
import { bannerUrl, drawingOf, gridSvg, gridUrl, iconSvg, iconUrl, ICON_GRID, ICON_IDS, ICON_PX, ICON_STROKE, isIconId, sceneSky, sceneUrl, worldUrl } from '../../app/icons/index';
import { SCRIPT_ICON } from '../../app/icons/maps';
import { bannerSvg, BANNER_H, BANNER_W, mix, SCENE_H, SCENE_W, sceneSvg } from '../../app/icons/pictures';
import { arc, circ, pl, rect, rpoly, turn, type IconDrawing } from '../../app/icons/vector';
import { CABLE, EDGE_AT, ORBITS, WORLD, WORLD_AT, WORLD_H, WORLD_W, type MapPx } from '../../app/icons/world';
import { CLEAR, FLAT, LETTERS, MATERIALS, SHADOW, shade } from '../../app/icons/shade';
import { DECOR, RISE, SPRITE_H, SPRITES, type SpriteKind } from '../../app/canvas/art/sprites';
import { footprintOf } from '../../app/canvas/art/entities';
import { ERA_ACCENT } from '../../app/view/palette';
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

/** How many numbers each path command takes. The drawings use absolute commands only. */
const ARITY: Readonly<Record<string, number>> = { M: 2, L: 2, H: 1, V: 1, C: 6, Q: 4, A: 7, Z: 0 };

/** Path data as commands and their numbers; throws on anything else. */
function commands(d: string): { c: string; n: number[] }[] {
  const toks = d.match(/[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const out: { c: string; n: number[] }[] = [];
  let i = 0;
  while (i < toks.length) {
    const c = toks[i++] ?? '';
    const arity = ARITY[c];
    if (arity === undefined) throw new Error(`unknown command "${c}" in ${d}`);
    const n = toks.slice(i, i + arity).map(Number);
    if (n.length !== arity || n.some((v) => !Number.isFinite(v))) throw new Error(`"${c}" wants ${arity} numbers in ${d}`);
    i += arity;
    out.push({ c, n });
  }
  return out;
}

/** The coordinates a path visits (an arc's end, not its radii or flags). */
const coordinates = (d: string): number[] => commands(d).flatMap(({ c, n }) => (c === 'A' ? n.slice(5) : n));

/** A tiny check that SVG markup is well formed: every tag closes, in order. */
function balanced(xml: string): boolean {
  const stack: string[] = [];
  for (const m of xml.matchAll(/<(\/?)([a-zA-Z]+)[^>]*?(\/?)>/g)) {
    const [, close, name, self] = m;
    if (self) continue;
    if (close) {
      if (stack.pop() !== name) return false;
    } else stack.push(name ?? '');
  }
  return stack.length === 0;
}

describe('the icons (vector, M118)', () => {
  it('give every icon id a drawing with something to see', () => {
    expect(ICON_IDS.length).toBeGreaterThan(100);
    for (const id of ICON_IDS) {
      const d: IconDrawing = drawingOf(id);
      expect(d.line.length + (d.solid?.length ?? 0), id).toBeGreaterThan(10);
      expect(isIconId(id)).toBe(true);
    }
    expect(isIconId('toString')).toBe(false);
  });

  it('draw with absolute path commands only, inside the grid; a line keeps its stroke inside too', () => {
    for (const id of ICON_IDS) {
      const d: IconDrawing = drawingOf(id);
      for (const [layer, path] of [['line', d.line], ['wash', d.wash], ['solid', d.solid]] as const) {
        if (!path) continue;
        expect(commands(path)[0]?.c, `${id} ${layer} starts with a move`).toBe('M');
        const inset = layer === 'line' ? 0.75 : 0;
        for (const v of coordinates(path)) expect(v >= inset && v <= ICON_GRID - inset, `${id} ${layer}: ${v}`).toBe(true);
      }
    }
  });

  it('are all different drawings', () => {
    const seen = new Map<string, string>();
    for (const id of ICON_IDS) {
      const key = JSON.stringify(drawingOf(id));
      expect(seen.get(key), `${id} draws the same as ${seen.get(key)}`).toBeUndefined();
      seen.set(key, id);
    }
  });

  it('build their paths from small helpers: lines, rectangles, circles, arcs, rounded corners and turns', () => {
    expect(pl(1, 2, 3, 4)).toBe('M1 2L3 4');
    expect(rect(0, 0, 4, 2)).toBe('M0 0L4 0L4 2L0 2Z');
    expect(rect(0, 0, 4, 4, 1)).toBe('M1 0H3A1 1 0 0 1 4 1V3A1 1 0 0 1 3 4H1A1 1 0 0 1 0 3V1A1 1 0 0 1 1 0Z');
    expect(circ(12, 12, 2)).toBe('M10 12A2 2 0 1 1 14 12A2 2 0 1 1 10 12Z');
    expect(arc(12, 12, 10, 0, 90)).toBe('M12 2A10 10 0 0 1 22 12');
    expect(arc(12, 12, 10, 270, 180)).toBe('M2 12A10 10 0 1 1 12 22'); // the long way round, clockwise
    expect(turn('M12 2L12 4', 90)).toBe('M22 12L20 12');
    expect(turn('M2 2H4V6Z', 180, 12, 12, 1, 0)).toBe('M23 22L21 22L21 18Z');
    expect(rpoly(1, 0, 0, 10, 0, 10, 10).startsWith('M0.71 0.71Q0 0 1 0L9 0Q10 0 10 1')).toBe(true);
  });

  it('make a standalone SVG in one colour, cached as a data: URL per icon, size and colour', () => {
    const svg = iconSvg('tower');
    expect(svg).toContain(`viewBox="0 0 ${ICON_GRID} ${ICON_GRID}"`);
    expect(svg).toContain(`width="${ICON_PX}"`);
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain('color="#e6edf3"');
    expect(balanced(svg)).toBe(true);
    expect(iconSvg('rack', 32, '#3fb950')).toContain('color="#3fb950"');
    expect(iconSvg('rack', 32)).toContain(`stroke-width="${ICON_STROKE[32]}"`);
    expect(iconUrl('tower')).toBe(iconUrl('tower'));
    expect(iconUrl('tower').startsWith('data:image/svg+xml,')).toBe(true);
    expect(iconUrl('rack', 32)).not.toBe(iconUrl('rack'));
    expect(iconUrl('rack', 16, '#f00000')).not.toBe(iconUrl('rack'));
  });

  it('stroke as the stylesheet does, at both sizes', () => {
    const css = readFileSync('app/styles/tokens.css', 'utf8');
    expect(css).toMatch(new RegExp(`\\.ico \\{[^}]*stroke-width: ${ICON_STROKE[16]};`));
    expect(css).toMatch(new RegExp(`\\.ico\\.x2 \\{[^}]*stroke-width: ${ICON_STROKE[32]};`));
  });
});

describe('the script bubbles the canvas still draws (until M119)', () => {
  it('have a 16×16 pixel drawing for every script\'s icon, in letters the shader knows', () => {
    for (const icon of Object.values(SCRIPT_ICON)) wellFormed(icon, ART16[icon], 16, 16);
  });
});

describe('the Windows 98 shader (the canvas, until M119)', () => {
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
    for (const [id, rows] of Object.entries(ART16)) for (const row of shade(rows)) for (const ch of row) expect(allowed.has(ch), `${id}: '${ch}'`).toBe(true);
  });

  it('shades every material into colours of the palette', () => {
    for (const [m, trio] of Object.entries(MATERIALS)) for (const c of trio) expect(c in FLAT, `${m} → ${c}`).toBe(true);
  });
});

describe('the room (until M119)', () => {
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

});

describe('the era pictures and the Welcome banner (vector, M118)', () => {
  it('draw every era at night in its own accent, the same every time', () => {
    const skies = new Set<string>();
    for (const era of ERA_IDS) {
      const svg = sceneSvg(era);
      expect(balanced(svg), `era ${era}`).toBe(true);
      expect(svg).toContain(`viewBox="0 0 ${SCENE_W} ${SCENE_H}"`);
      expect(svg).toContain(ERA_ACCENT[era]);
      expect(sceneSvg(era)).toBe(svg);
      expect(sceneUrl(era).startsWith('data:image/svg+xml,')).toBe(true);
      expect(sceneUrl(era)).toBe(sceneUrl(era));
      expect(sceneSky(era)).toMatch(/^#[0-9a-f]{6}$/);
      skies.add(sceneSky(era));
    }
    expect(skies.size).toBe(ERA_IDS.length);
  });

  it('draw the banner at its size with every era\'s accent along one cable', () => {
    const svg = bannerSvg();
    expect(balanced(svg)).toBe(true);
    expect(svg).toContain(`viewBox="0 0 ${BANNER_W} ${BANNER_H}"`);
    for (const era of ERA_IDS) expect(svg).toContain(ERA_ACCENT[era]);
    expect(bannerUrl().startsWith('data:image/svg+xml,')).toBe(true);
    expect(bannerUrl()).toBe(bannerUrl());
  });

  it('mix colours channel by channel', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#102030', '#102030', 0.7)).toBe('#102030');
    expect(mix('#0b0f14', '#f5a524', 0)).toBe('#0b0f14');
  });

  it('use the era accents the stylesheet gives the console', () => {
    const css = readFileSync('app/styles/tokens.css', 'utf8');
    for (const era of ERA_IDS) expect(css).toContain(`#app[data-era='${era}'] { --accent: ${ERA_ACCENT[era]};`);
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
