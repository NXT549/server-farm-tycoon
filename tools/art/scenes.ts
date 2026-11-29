// Draws the Era Setup wizard's pictures (the V21 art pass): one per era, 64 wide and 112 tall, shown doubled down the
// wizard's left side the way a Windows 98 setup wizard has its picture. Writes app/icons/scenes.ts. Run: npm run art.
import { draw, rowsTs, writeArt, type Grid, type Pt } from './grid';

const W = 64;
const H = 112;
const SCENES: Record<number, string[]> = {};
const scene = (era: number, f: (g: Grid) => void): void => {
  SCENES[era] = draw(W, H, `era ${era}`, f);
};
const rad = (deg: number): number => deg * (Math.PI / 180);

/** Bands of flat colour down the sky, each joined to the next by a dithered pair of rows. */
function sky(g: Grid, bands: readonly string[], top = 0, bottom = H): void {
  const n = bands.length;
  const hh = (bottom - top) / n;
  bands.forEach((c, i) => {
    const y0 = Math.trunc(top + i * hh);
    const y1 = Math.trunc(top + (i + 1) * hh);
    g.rect(0, y0, W, y1 - y0, c);
    const next = bands[i + 1];
    if (next !== undefined) g.dither(0, y1 - 2, W, 2, next, true);
  });
}

function stars(g: Grid, pts: readonly Pt[], c = 'w'): void {
  for (const [x, y] of pts) g.px(x, y, c);
}

function ground(g: Grid, y: number, top: string, under: string, flecks: readonly (readonly [number, number, string])[] = []): void {
  g.rect(0, y, W, H - y, under);
  g.h(0, y, W, top);
  g.h(0, y + 1, W, top);
  for (const [x, yy, c] of flecks) g.px(x, yy, c);
}

// ------------------------------------------------------------------ 1 the Basement: a house at night, the lit basement
scene(1, (g) => {
  sky(g, ['n', 'n', 'b'], 0, 70);
  stars(g, [[6, 6], [19, 11], [33, 4], [47, 9], [58, 15], [12, 22], [52, 26], [27, 17], [40, 21]]);
  g.disc(52, 12, 4.5, 'q');
  g.disc(54, 11, 3.6, 'n'); // the moon
  g.rect(42, 24, 4, 10, 'M'); // chimney
  g.poly([[31.5, 18], [58, 40], [5, 40]], 'R'); // roof
  g.rect(9, 40, 46, 30, 'W'); // walls
  g.rect(14, 46, 9, 9, 'y');
  g.v(18, 46, 9, 'O');
  g.h(14, 50, 9, 'O'); // a lit window
  g.rect(41, 46, 9, 9, 'n');
  g.v(45, 46, 9, 's');
  g.h(41, 50, 9, 's'); // a dark one
  g.rect(28, 52, 8, 18, 'O');
  g.px(34, 61, 'y'); // the front door
  ground(g, 70, 'd', 'o', [[5, 75, 'k'], [60, 80, 'k'], [8, 104, 'y'], [57, 100, 'k']]);
  g.rect(12, 76, 40, 30, 'k'); // the basement, dug out
  g.rect(13, 77, 38, 28, 'g');
  g.rect(13, 77, 38, 3, 's'); // its ceiling
  g.v(31, 80, 6, 'k');
  g.rect(30, 86, 3, 3, 'y');
  g.px(31, 87, 'w'); // the bulb on its cord
  g.ellipse(31.5, 102, 8, 2.5, 's'); // a pool of light on the floor
  g.rect(14, 90, 4, 15, 'O');
  g.rect(18, 94, 4, 11, 'O');
  g.rect(22, 98, 4, 7, 'O'); // stairs down
  g.rect(38, 92, 7, 12, 'S');
  g.rect(39, 94, 5, 1, 'k');
  g.px(43, 101, 'e'); // the tower PC
  g.rect(26, 100, 10, 5, 'O'); // a desk
  g.rect(28, 95, 7, 5, 'S');
  g.rect(29, 96, 5, 3, 'c'); // its monitor, on
});

// ------------------------------------------------------------------ 2 the Garage: dusk, the door half up, a rack inside
scene(2, (g) => {
  sky(g, ['n', 'p', 'm', 'r'], 0, 64);
  g.disc(48, 58, 9, 'y'); // the sun going down
  g.rect(0, 58, W, 8, 'r');
  g.poly([[31.5, 26], [62, 42], [1, 42]], 'G'); // roof
  g.rect(4, 42, 56, 32, 'S'); // walls
  g.rect(10, 48, 44, 26, 'k'); // the door opening
  for (let y = 48; y < 60; y++) g.h(10, y, 44, (['l', 's', 'g'] as const)[(y - 48) % 3] ?? 's'); // the roller door, half up
  for (let x = 10; x < 54; x += 4) {
    g.rect(x, 60, 2, 1, 'y');
    g.rect(x + 2, 60, 2, 1, 'k');
  }
  g.rect(16, 62, 9, 12, 'K'); // a rack inside
  for (let y = 63; y < 73; y += 2) {
    g.h(17, y, 7, 's');
    g.px(23, y, 'e');
  }
  g.rect(30, 66, 6, 8, 'S');
  g.px(34, 72, 'e'); // a tower
  g.rect(40, 68, 10, 6, 'O'); // boxes
  g.h(41, 70, 8, 'y');
  ground(g, 74, 'g', 'k');
  g.poly([[10, 74], [54, 74], [64, 112], [0, 112]], 'g'); // the driveway
  for (let y = 80; y < 112; y += 8) g.rect(31, y, 2, 4, 'y');
});

// ------------------------------------------------------------------ 3 the Data Hall: a warehouse full of racks, by day
scene(3, (g) => {
  sky(g, ['b', 'b', 'i'], 0, 76);
  for (const [cx, cy] of [[14, 14], [46, 22]] as const) {
    g.disc(cx, cy, 5, 'w');
    g.disc(cx + 6, cy + 1, 4, 'w');
    g.disc(cx - 6, cy + 2, 3.5, 'w'); // clouds
  }
  g.rect(4, 36, 56, 40, 'L'); // the hall
  g.rect(4, 33, 56, 3, 'G'); // its flat roof
  for (const x of [10, 22, 34, 46]) {
    g.rect(x, 28, 8, 5, 'S');
    g.h(x + 1, 30, 6, 'k'); // cooling on the roof
  }
  g.rect(14, 38, 36, 9, 'n'); // a long sign: DATA
  const font: Record<string, readonly string[]> = {
    D: ['##.', '#.#', '#.#', '#.#', '##.'],
    A: ['.#.', '#.#', '###', '#.#', '#.#'],
    T: ['###', '.#.', '.#.', '.#.', '.#.'],
  };
  [...'DATA'].forEach((ch, i) => g.glyph(17 + i * 8, 40, font[ch] ?? [], 'w', 1));
  for (let x = 8; x < 56; x += 8) {
    g.rect(x, 50, 5, 10, 'i');
    g.h(x, 50, 5, 'w'); // tall windows
  }
  g.rect(28, 62, 8, 14, 'n'); // the doors
  g.v(31, 62, 14, 'b');
  ground(g, 76, 'd', 'g');
  for (let x = 4; x < 60; x += 10) g.rect(x, 86, 1, 10, 'w'); // parking bays
  g.rect(8, 98, 12, 6, 'R');
  g.rect(10, 96, 8, 3, 'R');
  g.rect(11, 97, 6, 1, 'i'); // a car
  g.rect(9, 104, 3, 2, 'k');
  g.rect(16, 104, 3, 2, 'k');
});

// ------------------------------------------------------------------ 4 the Network: two sites and the link between them
scene(4, (g) => {
  sky(g, ['n', 'b', 'b', 'i'], 0, 80);
  stars(g, [[8, 6], [30, 9], [54, 5], [44, 14]]);
  for (const [r, c] of [[20, 'c'], [15, 'y'], [10, 'c']] as const) {
    for (let a = -60; a < 61; a += 4) {
      const t = rad(a - 90);
      g.px(31.5 + r * Math.cos(t), 30 + r * Math.sin(t), c); // waves from the mast
    }
  }
  g.rect(30, 30, 3, 40, 'G');
  g.disc(31.5, 30, 2.5, 'r'); // the mast
  for (let y = 36; y < 68; y += 6) g.line(28, y, 35, y + 4, 'k');
  g.poly([[0, 72], [20, 64], [40, 70], [64, 62], [64, 112], [0, 112]], 'D'); // hills
  g.rect(4, 56, 16, 16, 'S');
  g.rect(6, 59, 4, 3, 'y');
  g.rect(13, 59, 4, 3, 'y');
  g.rect(9, 65, 5, 7, 'n'); // site one
  g.rect(44, 52, 16, 18, 'L');
  g.rect(46, 55, 4, 3, 'y');
  g.rect(53, 55, 4, 3, 'y');
  g.rect(49, 62, 5, 8, 'n'); // site two
  g.line(12, 80, 52, 76, 'k');
  g.line(12, 81, 52, 77, 'y'); // the cable under the hills
  g.rect(0, 92, W, 20, 'd');
});

// ------------------------------------------------------------------ 5 Global: Earth from orbit, a satellite going by
scene(5, (g) => {
  g.rect(0, 0, W, H, 'k');
  stars(g, [[5, 5], [17, 12], [29, 3], [44, 9], [58, 4], [9, 28], [52, 24], [37, 31], [22, 40], [60, 44], [3, 50]]);
  stars(g, [[14, 19], [48, 37], [31, 52]], 's');
  g.disc(32, 96, 42, 'B'); // the Earth, filling the bottom
  for (const [cx, cy, rx, ry] of [[10, 68, 8, 4], [8, 74, 6, 4], [27, 63, 6, 3], [47, 66, 8, 4], [52, 75, 6, 5], [21, 86, 6, 4], [38, 88, 5, 3], [56, 92, 4, 5]] as const) {
    g.ellipse(cx, cy, rx, ry, 'D');
  }
  g.dither(0, 54, W, 3, 'c'); // the air's glow
  // The satellite: a body and two solar wings.
  g.rect(28, 22, 8, 7, 'S');
  g.px(31, 24, 'k');
  g.px(32, 24, 'k');
  g.rect(14, 23, 13, 5, 'n');
  g.rect(37, 23, 13, 5, 'n');
  for (let x = 15; x < 26; x += 3) g.v(x, 23, 5, 'b');
  for (let x = 38; x < 49; x += 3) g.v(x, 23, 5, 'b');
  g.v(32, 18, 4, 's');
  g.px(32, 17, 'r');
  for (let a = 0; a < 360; a += 12) {
    const t = rad(a);
    g.px(32 + 30 * Math.cos(t), 40 + 9 * Math.sin(t), 'g'); // its orbit
  }
});

// ------------------------------------------------------------------ 6 Autonomy: the company runs itself
scene(6, (g) => {
  g.rect(0, 0, W, H, 'n');
  for (let x = 0; x < W; x += 16) g.v(x, 0, 80, 'b'); // wall panels
  [4, 24, 44].forEach((x, i) => {
    g.rect(x, 10, 16, 12, 'K');
    g.rect(x + 2, 12, 12, 8, 'k'); // wall screens
    for (let j = 0; j < 5; j++) {
      const h = 3 + ((i * 7 + j * 5) % 6);
      g.rect(x + 3 + j * 2, 19 - h, 1, h, (i + j) % 3 ? 'e' : 'y');
    }
  });
  g.rect(0, 80, W, 32, 'g'); // the floor
  g.h(0, 80, W, 'k');
  g.rect(6, 64, 52, 6, 'O');
  g.rect(8, 70, 4, 12, 'O');
  g.rect(52, 70, 4, 12, 'O'); // the desk
  g.rect(10, 52, 14, 12, 'S');
  g.rect(12, 54, 10, 7, 'c'); // its monitor
  g.rect(15, 64, 4, 1, 'k');
  // The robot at the desk.
  g.rect(34, 30, 16, 12, 'S');
  g.rect(37, 33, 4, 3, 'c');
  g.rect(44, 33, 4, 3, 'c');
  g.rect(38, 38, 8, 2, 'k');
  g.v(42, 24, 6, 'k');
  g.disc(42, 24, 2, 'r');
  g.rect(32, 42, 20, 20, 'S');
  g.rect(36, 46, 12, 8, 'n');
  g.px(38, 49, 'e');
  g.px(41, 49, 'y');
  g.px(44, 49, 'e');
  g.rect(26, 46, 6, 4, 'S');
  g.rect(24, 50, 4, 10, 'S'); // an arm on the keyboard
  g.rect(20, 61, 12, 2, 'L'); // the keyboard
  g.rect(36, 62, 4, 18, 'G');
  g.rect(44, 62, 4, 18, 'G'); // legs
  g.rect(33, 80, 8, 3, 'G');
  g.rect(43, 80, 8, 3, 'G');
});

// ---------------------------------------------------------------- write
const out = process.argv[2] ?? 'app/icons/scenes.ts';
writeArt(out, [
  "// The Era Setup wizard's pictures (DESIGN §27.5, the V21 art pass): one scene per era, 64 by 112 pixels, shown",
  '// doubled down the wizard\'s left side the way a Windows 98 setup wizard has its picture. Drawn flat for the Windows',
  '// 98 shader (app/icons/shade.ts), like the icons. Generated by tools/art/scenes.ts from simple shapes (npm run art):',
  '// edit the generator, not this file.',
  "import type { EraId } from '../../content/index';",
  '',
  `export const SCENE_W = ${W};`,
  `export const SCENE_H = ${H};`,
  '',
  'export const SCENES: Record<EraId, readonly string[]> = {',
  ...Object.entries(SCENES).flatMap(([e, rows]) => rowsTs(e, rows)),
  '};',
]);
console.log(Object.keys(SCENES).length, 'scenes →', out);
