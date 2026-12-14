// The era pictures and the Welcome banner as vector drawings (DESIGN §30.4, decision LK2): each era's place at
// night on the console's slate, drawn in the era's accent. Pure string work, no DOM; shown as data: URLs. They
// replace V21's pixel scenes (app/icons/scenes.ts, retired in M118). Original drawings.
import type { EraId } from '../../content/index';
import { ERA_ACCENT } from '../view/palette';
import { arc, circ, ell, pg, pl, rect, turn } from './vector';

/** The briefing's picture: drawn at this size, shown at the wizard's width with the sky above it. */
export const SCENE_W = 128;
export const SCENE_H = 256;
/** The Welcome dialog's banner. */
export const BANNER_W = 360;
export const BANNER_H = 88;

/** The slate under everything (tokens.css --bg), and the ground, the dim lines and the starlight over it. */
const SLATE = '#0b0f14';
const GROUND = '#0f141b';
const PANEL = '#131a23';
const DIM = '#2e3a48';
const MUTED = '#3d4b5c';
const STAR = '#e6edf3';

type Attrs = Readonly<Record<string, string | number>>;

function tag(name: string, a: Attrs, inner = ''): string {
  const attrs = Object.entries(a)
    .map(([k, v]) => ` ${k}="${v}"`)
    .join('');
  return inner ? `<${name}${attrs}>${inner}</${name}>` : `<${name}${attrs}/>`;
}

const path = (d: string, a: Attrs): string => tag('path', { d, ...a });
/** A stroke in a colour. */
const line = (c: string, w = 2, o = 1): Attrs => ({ fill: 'none', stroke: c, 'stroke-width': w, ...(o < 1 ? { 'stroke-opacity': o } : {}) });
/** A fill in a colour. */
const paint = (c: string, o = 1): Attrs => ({ fill: c, ...(o < 1 ? { 'fill-opacity': o } : {}) });
/** A shape filled faintly and outlined. */
const shape = (d: string, c: string, wash = 0.12, w = 2): string => path(d, paint(c, wash)) + path(d, line(c, w));

/** Two colours mixed: t of the way from a to b. */
export function mix(a: string, b: string, t: number): string {
  const ch = (c: string, i: number): number => parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t));
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** How much of the accent tints the top of the sky, and the sky by the horizon. */
const SKY_TOP = 0.05;
const SKY_LOW = 0.16;

/** A few stars at fixed places (no randomness): a spread from two co-prime strides. */
function stars(count: number, w: number, h: number, seed: number): string {
  let out = '';
  for (let i = 0; i < count; i++) {
    const x = ((i * 53 + seed * 31) % (w - 8)) + 4;
    const y = ((i * 37 + seed * 17) % (h - 8)) + 4;
    const r = 0.5 + (i % 3) * 0.3;
    out += tag('circle', { cx: x, cy: y, r, ...paint(STAR, 0.25 + (i % 4) * 0.12) });
  }
  return out;
}

/** The SVG document: a sky in the era's tint with stars, a glow where the light is, then the drawing. */
function svg(w: number, h: number, accent: string, glow: { x: number; y: number; r: number }, body: string, starCount: number, starsDown: number): string {
  const defs =
    tag('linearGradient', { id: 'sky', x1: 0, y1: 0, x2: 0, y2: 1 }, tag('stop', { offset: 0, 'stop-color': mix(SLATE, accent, SKY_TOP) }) + tag('stop', { offset: 1, 'stop-color': mix(SLATE, accent, SKY_LOW) })) +
    tag('radialGradient', { id: 'glow' }, tag('stop', { offset: 0, 'stop-color': accent, 'stop-opacity': 0.32 }) + tag('stop', { offset: 1, 'stop-color': accent, 'stop-opacity': 0 }));
  const inner =
    tag('defs', {}, defs) +
    tag('rect', { width: w, height: h, fill: 'url(#sky)' }) +
    stars(starCount, w, starsDown, w + h) +
    tag('circle', { cx: glow.x, cy: glow.y, r: glow.r, fill: 'url(#glow)' }) +
    tag('g', { 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, body);
  return tag('svg', { xmlns: 'http://www.w3.org/2000/svg', viewBox: `0 0 ${w} ${h}`, width: w, height: h }, inner);
}

/** The ground from y down, with its edge. */
const ground = (y: number, w = SCENE_W, h = SCENE_H): string => tag('rect', { x: 0, y, width: w, height: h - y, fill: GROUND }) + path(pl(0, y, w, y), line(DIM, 1.5));

/** Small lights in a grid, some brighter (a fixed pattern). */
function leds(x0: number, y0: number, cols: number, rows: number, step: number, c: string, r = 1.1): string {
  let out = '';
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) out += tag('circle', { cx: x0 + i * step, cy: y0 + j * step, r, ...paint(c, (i * 7 + j * 3) % 5 === 0 ? 1 : 0.45) });
  return out;
}

/** The Basement: a house at night, its basement lit by one tower PC. */
function basement(a: string): string {
  return (
    ground(176) +
    // The house above ground, dark.
    shape(pg(26, 128, 64, 92, 102, 128, 102, 176, 26, 176), MUTED, 0.25) +
    path(pl(18, 132, 64, 88, 110, 132), line(MUTED, 2.5)) +
    path('M84 106V94H93V114', line(MUTED, 2)) +
    shape(rect(56, 150, 16, 26, 1.5), MUTED, 0.2) +
    shape(rect(34, 138, 14, 12, 1), MUTED, 0.1, 1.5) +
    shape(rect(80, 138, 14, 12, 1), MUTED, 0.1, 1.5) +
    // The basement below, lit.
    tag('circle', { cx: 64, cy: 208, r: 54, fill: 'url(#glow)' }) +
    shape(rect(18, 186, 92, 44, 3), a, 0.1) +
    tag('rect', { x: 30, y: 167, width: 16, height: 8, rx: 1.5, ...paint(a, 0.9) }) +
    shape(rect(30, 200, 13, 24, 1.5), a, 0.2) +
    tag('circle', { cx: 36.5, cy: 205, r: 1.4, ...paint(a) }) +
    path(pl(33, 211, 40, 211) + pl(33, 215, 40, 215), line(a, 1.5, 0.7)) +
    path(pl(54, 212, 100, 212) + pl(58, 212, 58, 230) + pl(96, 212, 96, 230), line(a, 2)) +
    shape(rect(66, 194, 24, 15, 1.5), a, 0.35) +
    path(pl(78, 209, 78, 212), line(a, 2))
  );
}

/** The Garage: the roller door half up, light and racks inside, light spilling down the drive. */
function garage(a: string): string {
  return (
    ground(200) +
    tag('linearGradient', { id: 'spill', x1: 0, y1: 0, x2: 0, y2: 1 }, tag('stop', { offset: 0, 'stop-color': a, 'stop-opacity': 0.35 }) + tag('stop', { offset: 1, 'stop-color': a, 'stop-opacity': 0 })) +
    path(pg(30, 200, 98, 200, 120, 256, 8, 256), { fill: 'url(#spill)' }) +
    shape('M14 200V142L64 112L114 142V200Z', MUTED, 0.25) +
    tag('rect', { x: 30, y: 150, width: 68, height: 50, ...paint(a, 0.22) }) +
    path(rect(30, 150, 68, 50), line(a, 2)) +
    tag('rect', { x: 30, y: 150, width: 68, height: 20, ...paint(PANEL) }) +
    path(rect(30, 150, 68, 20) + pl(30, 157, 98, 157) + pl(30, 163.5, 98, 163.5), line(a, 1.5)) +
    shape(rect(42, 174, 16, 26, 1.5), a, 0.2) +
    shape(rect(64, 178, 14, 22, 1.5), a, 0.2) +
    leds(46, 179, 3, 4, 4.5, a, 1) +
    leds(68, 183, 2, 3, 4.5, a, 1) +
    tag('circle', { cx: 64, cy: 142, r: 2.5, ...paint(a) }) +
    tag('circle', { cx: 64, cy: 142, r: 9, ...paint(a, 0.18) })
  );
}

/** The Data Hall: a long low hall, its louvres lit, cooling on the roof. */
function dataHall(a: string): string {
  let louvres = '';
  for (let x = 18; x <= 86; x += 7) louvres += pl(x, 156, x, 188);
  return (
    ground(200) +
    shape(rect(20, 128, 26, 12, 2) + rect(80, 128, 26, 12, 2), MUTED, 0.3) +
    path(circ(28, 134, 3) + circ(38, 134, 3) + circ(88, 134, 3) + circ(98, 134, 3), line(MUTED, 1.5)) +
    path(rect(8, 140, 112, 60, 2), paint(PANEL)) +
    path(rect(8, 140, 112, 60, 2) + pl(8, 147, 120, 147), line(MUTED, 2)) +
    tag('rect', { x: 14, y: 152, width: 76, height: 40, rx: 2, ...paint(a, 0.16) }) +
    path(louvres, line(a, 2.5)) +
    shape(rect(98, 172, 14, 28, 1.5), MUTED, 0.3) +
    tag('circle', { cx: 105, cy: 165, r: 1.6, ...paint(a) })
  );
}

/** The Network: three sites on the hills, linked through a mast. */
function network(a: string): string {
  return (
    path('M0 206Q32 186 64 198T128 192V256H0Z', paint(GROUND)) +
    path('M0 206Q32 186 64 198T128 192', line(DIM, 1.5)) +
    shape(rect(10, 182, 24, 16, 1.5), a, 0.18) +
    shape(rect(94, 172, 24, 18, 1.5), a, 0.18) +
    shape(rect(52, 176, 24, 22, 1.5), a, 0.18) +
    path(pl(57, 176, 64, 128, 71, 176) + pl(59.5, 160, 68.5, 160) + pl(61.7, 144, 66.3, 144), line(a, 2)) +
    tag('circle', { cx: 64, cy: 125, r: 3, ...paint(a) }) +
    path(arc(64, 125, 9, 300, 60) + arc(64, 125, 15, 300, 60), line(a, 2, 0.6)) +
    path('M22 182Q34 140 60 128M106 172Q100 136 68 128M34 190Q64 172 94 181', { ...line(a, 1.5, 0.7), 'stroke-dasharray': '3 4' }) +
    tag('circle', { cx: 34, cy: 152, r: 2, ...paint(a) }) +
    tag('circle', { cx: 92, cy: 141, r: 2, ...paint(a) }) +
    tag('circle', { cx: 64, cy: 179, r: 1.6, ...paint(a, 0.8) })
  );
}

/** Global: the Earth with its links, a satellite on its orbit. */
function global(a: string): string {
  const cx = 64;
  const cy = 156;
  const r = 42;
  const orbit = turn(ell(cx, cy, 60, 15), -18, cx, cy);
  const sat = turn(rect(98, 136, 7, 7, 1) + rect(88, 138, 9, 3) + rect(106, 138, 9, 3), -18, cx, cy);
  return (
    shape(circ(cx, cy, r), a, 0.1) +
    path(ell(cx, cy, 17, r) + pl(cx - r, cy, cx + r, cy) + pl(cx - 36.4, cy - 21, cx + 36.4, cy - 21) + pl(cx - 36.4, cy + 21, cx + 36.4, cy + 21), line(a, 1.5, 0.55)) +
    path('M44 146Q62 112 88 140M40 170Q66 190 90 162', { ...line(a, 2), 'stroke-dasharray': '2 4' }) +
    tag('circle', { cx: 44, cy: 146, r: 2.2, ...paint(a) }) +
    tag('circle', { cx: 88, cy: 140, r: 2.2, ...paint(a) }) +
    tag('circle', { cx: 90, cy: 162, r: 2.2, ...paint(a) }) +
    path(orbit, line(a, 1.5, 0.7)) +
    path(sat, { ...paint(PANEL), ...line(a, 1.5) })
  );
}

/** Autonomy: lights out, a dark hall that runs itself, only its status lights awake. */
function autonomy(a: string): string {
  const moon = 'M94 40A13 13 0 1 0 112 58A11 11 0 1 1 94 40Z';
  return (
    path(moon, paint(STAR, 0.8)) +
    ground(200) +
    path(rect(10, 112, 108, 88, 3), paint(GROUND)) +
    path(rect(10, 112, 108, 88, 3) + pl(10, 120, 118, 120), line(DIM, 2)) +
    leds(20, 130, 12, 8, 8, a) +
    path(pl(4, 200, 124, 200), line(a, 1.5, 0.35))
  );
}

const SCENES: Readonly<Record<EraId, { draw: (a: string) => string; glow: { x: number; y: number; r: number } }>> = {
  1: { draw: basement, glow: { x: 64, y: 170, r: 70 } },
  2: { draw: garage, glow: { x: 64, y: 178, r: 72 } },
  3: { draw: dataHall, glow: { x: 54, y: 172, r: 80 } },
  4: { draw: network, glow: { x: 64, y: 150, r: 80 } },
  5: { draw: global, glow: { x: 64, y: 156, r: 76 } },
  6: { draw: autonomy, glow: { x: 64, y: 168, r: 84 } },
};

/** An era's picture as SVG markup. */
export function sceneSvg(era: EraId): string {
  const s = SCENES[era];
  return svg(SCENE_W, SCENE_H, ERA_ACCENT[era], s.glow, s.draw(ERA_ACCENT[era]), 18, 120);
}

/** The colour at the top of an era's sky: the wizard fills the space above the picture with it. */
export const sceneSky = (era: EraId): string => mix(SLATE, ERA_ACCENT[era], SKY_TOP);

/** The Welcome banner: the six eras along one cable, each in its accent. */
export function bannerSvg(): string {
  const xs = [30, 90, 150, 210, 270, 330] as const;
  const c = (i: number): string => ERA_ACCENT[(i + 1) as EraId];
  const [x1, x2, x3, x4, x5, x6] = xs;
  const cable =
    tag(
      'linearGradient',
      { id: 'cable', x1: 0, y1: 0, x2: 1, y2: 0 },
      xs.map((_, i) => tag('stop', { offset: (i / (xs.length - 1)).toFixed(2), 'stop-color': c(i) })).join(''),
    ) + path(pl(18, 79, 342, 79), { fill: 'none', stroke: 'url(#cable)', 'stroke-width': 2 });
  const drops = xs.map((x) => pl(x, 70, x, 79)).join('');
  const packets = xs.slice(1).map((x, i) => tag('circle', { cx: x - 30, cy: 79, r: 2.2, ...paint(mix(c(i), c(i + 1), 0.5)) })).join('');
  const body =
    path(pl(0, 70, BANNER_W, 70), line(DIM, 1.5)) +
    path(drops, line(DIM, 1.5)) +
    cable +
    packets +
    // The Basement: a house, its basement window lit.
    shape(pg(x1 - 12, 52, x1, 40, x1 + 12, 52, x1 + 12, 70, x1 - 12, 70), c(0), 0.14) +
    tag('rect', { x: x1 - 8, y: 64, width: 7, height: 4, rx: 1, ...paint(c(0)) }) +
    // The Garage: its door up, lit.
    shape(`M${x2 - 15} 70V50L${x2} 40L${x2 + 15} 50V70Z`, c(1), 0.14) +
    tag('rect', { x: x2 - 9, y: 56, width: 18, height: 14, ...paint(c(1), 0.35) }) +
    path(pl(x2 - 9, 56, x2 + 9, 56), line(c(1), 2)) +
    // The Data Hall: louvres.
    shape(rect(x3 - 19, 48, 38, 22, 1.5), c(2), 0.12) +
    path([-12, -7, -2, 3, 8].map((d) => pl(x3 + d, 54, x3 + d, 65)).join(''), line(c(2), 2)) +
    // The Network: a mast and its signal.
    path(pl(x4 - 7, 70, x4, 40, x4 + 7, 70) + pl(x4 - 4, 58, x4 + 4, 58), line(c(3), 2)) +
    tag('circle', { cx: x4, cy: 38, r: 2.5, ...paint(c(3)) }) +
    path(arc(x4, 38, 8, 300, 60) + arc(x4, 38, 13, 300, 60), line(c(3), 2, 0.65)) +
    // Global: the Earth on its orbit.
    shape(circ(x5, 52, 15), c(4), 0.12) +
    path(ell(x5, 52, 6, 15) + pl(x5 - 15, 52, x5 + 15, 52), line(c(4), 1.5, 0.7)) +
    path(turn(ell(x5, 52, 23, 6), -15, x5, 52), line(c(4), 1.5, 0.7)) +
    // Autonomy: the dark hall and its lights.
    path(rect(x6 - 17, 42, 34, 28, 2), { ...paint(GROUND), ...line(DIM, 2) }) +
    leds(x6 - 11, 49, 5, 3, 5.5, c(5), 1.2);
  return svg(BANNER_W, BANNER_H, ERA_ACCENT[3], { x: BANNER_W / 2, y: 70, r: 0 }, body, 22, 40);
}
