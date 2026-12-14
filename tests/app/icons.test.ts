// The icons and pictures (DESIGN §30.4–§30.5, decision LK2): every icon is a vector drawing on a 24-unit grid in the
// text's colour, the era pictures and the Welcome banner are vector drawings in the era's accent, and the world map
// is vector shapes in map units. Nothing is drawn from pixels any more (M119).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { bannerUrl, drawingOf, iconSvg, iconUrl, ICON_GRID, ICON_IDS, ICON_PX, ICON_STROKE, isIconId, sceneSky, sceneUrl } from '../../app/icons/index';
import { SCRIPT_ICON } from '../../app/icons/maps';
import { bannerSvg, BANNER_H, BANNER_W, mix, SCENE_H, SCENE_W, sceneSvg } from '../../app/icons/pictures';
import { arc, circ, pl, rect, rpoly, turn, type IconDrawing } from '../../app/icons/vector';
import { CABLE, DESERT, EDGE_AT, EQUATOR_Y, ICE, LAND, ORBITS, WATER, WORLD_AT, WORLD_H, WORLD_W, type MapPx } from '../../app/icons/world';
import { ERA_ACCENT } from '../../app/view/palette';
import { ERA_IDS } from '../../content/index';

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

describe('the script markers the room draws', () => {
  it('use a vector icon for every script', () => {
    for (const [script, icon] of Object.entries(SCRIPT_ICON)) expect(isIconId(icon), script).toBe(true);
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

describe('the world map (V23 M113, decision UI8; vector since M119)', () => {
  /** A path's closed rings of points. The map's shapes use M, L and Z only. */
  function rings(d: string): MapPx[][] {
    const out: MapPx[][] = [];
    let ring: MapPx[] = [];
    for (const { c, n } of commands(d)) {
      if (c === 'M') {
        if (ring.length) out.push(ring);
        ring = [[n[0] ?? 0, n[1] ?? 0]];
      } else if (c === 'L') ring.push([n[0] ?? 0, n[1] ?? 0]);
      else if (c === 'Z') {
        out.push(ring);
        ring = [];
      } else throw new Error(`"${c}" in a map shape`);
    }
    if (ring.length) out.push(ring);
    return out;
  }
  /** A ring's area, signed: positive when it runs clockwise on screen (y down). */
  const area = (r: readonly MapPx[]): number =>
    r.reduce((a, [x0, y0], i) => {
      const [x1, y1] = r[(i + 1) % r.length] ?? [x0, y0];
      return a + (x0 * y1 - x1 * y0) / 2;
    }, 0);
  /** How many times the rings wind round a point: not zero inside, as SVG's nonzero rule fills. */
  function winding(rs: readonly (readonly MapPx[])[], [px, py]: MapPx): number {
    let w = 0;
    for (const r of rs) {
      r.forEach(([x0, y0], i) => {
        const [x1, y1] = r[(i + 1) % r.length] ?? [x0, y0];
        const cross = (x1 - x0) * (py - y0) - (px - x0) * (y1 - y0);
        if (y0 <= py) {
          if (y1 > py && cross > 0) w++;
        } else if (y1 <= py && cross < 0) w--;
      });
    }
    return w;
  }
  const land = rings(LAND);
  const lakes = rings(WATER);
  const onLand = (p: MapPx): boolean => winding(land, p) !== 0 && winding(lakes, p) === 0;

  it('draws every shape inside the map, every ring wound the same way so none punches a hole', () => {
    for (const [name, d] of Object.entries({ LAND, WATER, DESERT, ICE })) {
      const rs = rings(d);
      expect(rs.length, name).toBeGreaterThan(0);
      for (const r of rs) {
        expect(r.length, name).toBeGreaterThanOrEqual(3);
        expect(area(r), name).toBeGreaterThan(0);
        for (const [x, y] of r) expect(x >= 0 && x <= WORLD_W && y >= 0 && y <= WORLD_H, `${name}: ${x},${y}`).toBe(true);
      }
    }
  });

  it('has land and sea: the sea is most of it', () => {
    const share = land.reduce((a, r) => a + area(r), 0) / (WORLD_W * WORLD_H);
    expect(share).toBeGreaterThan(0.2);
    expect(share).toBeLessThan(0.5);
  });

  it('puts every location and every edge cache on land, out of the lakes', () => {
    for (const [id, p] of Object.entries(WORLD_AT)) expect(onLand(p), id).toBe(true);
    for (const p of EDGE_AT) expect(onLand(p), p.join(',')).toBe(true);
  });

  it('lays the cable at sea, in runs split where it crosses the date line', () => {
    expect(CABLE.length).toBeGreaterThan(1);
    for (const leg of CABLE) {
      expect(leg.length).toBeGreaterThanOrEqual(2);
      leg.forEach((p, i) => {
        expect(onLand(p), p.join(',')).toBe(false);
        const prev = leg[i - 1];
        if (prev) expect(Math.abs(p[0] - prev[0]), 'a run never jumps across the map').toBeLessThan(WORLD_W / 2);
      });
    }
    // A run that ends at one edge goes on from the other.
    const ends = CABLE.flatMap((leg) => [leg[0], leg[leg.length - 1]]).filter((p): p is MapPx => !!p && (p[0] === 0 || p[0] === WORLD_W));
    expect(ends.filter((p) => p[0] === 0).map((p) => p[1])).toEqual(ends.filter((p) => p[0] === WORLD_W).map((p) => p[1]));
    expect(ends.length).toBeGreaterThan(0);
  });

  it('gives each low orbit a track across the whole map, from edge to edge on the equator', () => {
    expect(ORBITS.length).toBeGreaterThan(1);
    expect(new Set(ORBITS.map((t) => JSON.stringify(t))).size).toBe(ORBITS.length);
    for (const track of ORBITS) {
      expect(track[0]).toEqual([0, EQUATOR_Y]);
      expect(track[track.length - 1]).toEqual([WORLD_W, EQUATOR_Y]);
      track.forEach(([x, y], i) => {
        if (i) expect(x).toBeGreaterThan(track[i - 1]?.[0] ?? x);
        expect(y >= 0 && y <= WORLD_H).toBe(true);
      });
    }
  });
});
