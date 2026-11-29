// Draws the room's machine sprites and wall decor (the V21 art pass) and writes app/canvas/art/sprites.ts. Run: npm
// run art. A sprite is 16 wide and 24 tall: the bottom 16 rows are its tile, 8 rise above it. Each machine stands in
// a 3/4 view like the 32×32 icons: a front, a lit top and a darker side, two pixels deep, the light from the top left.
import { draw, rowsTs, writeArt, type Grid } from './grid';

const W = 16;
const H = 24;
const D = 2; // depth of the top and side faces

const SPRITES: Record<string, string[]> = {};
const PLACES: [string, unknown][] = [];
const DECOR: Record<string, string[]> = {};
const sprite = (name: string, f: (g: Grid) => void): void => {
  SPRITES[name] = draw(W, H, name, f);
};
const place = (name: string, v: unknown): void => void PLACES.push([name, v]);
const decor = (name: string, w: number, h: number, f: (g: Grid) => void): void => {
  DECOR[name] = draw(w, h, name, f);
};

/** A box in 3/4 view: front face (x, y, w, h), a top face d deep going up-right, a side face d wide. */
function box(g: Grid, x: number, y: number, w: number, h: number, front: string, top = 'l', side = 'g', d = D): void {
  for (let i = 0; i < d; i++) {
    g.h(x + 1 + i, y - 1 - i, w, top); // the top face, row by row
    g.v(x + w + i, y - i, h - 1, side); // the side face, column by column
  }
  g.rect(x, y, w, h, front);
}

// ---------------------------------------------------------------- racks and shelves
sprite('rack', (g) => {
  box(g, 1, 3, 12, 19, 'K', 'g', 'g');
  g.h(2, 2, 12, 's');
  g.rect(3, 5, 8, 16, 'k'); // the bay
  g.v(2, 5, 16, 'g');
  g.v(11, 5, 16, 'g'); // rails
  for (let y = 6; y < 21; y += 3) {
    g.px(2, y, 's');
    g.px(11, y, 's'); // rail holes
  }
  g.rect(2, 22, 2, 2, 'k');
  g.rect(10, 22, 2, 2, 'k'); // feet
});
place('BAY', { x: 3, y: 5, w: 8, h: 16 });
place('TENANT_LIGHT', { x: 2, y: 4, w: 10 });

sprite('shelf', (g) => {
  g.rect(1, 4, 14, 19, ','); // open: never outlined inside
  for (const x of [1, 13]) {
    g.v(x, 4, 19, 's');
    g.v(x + 1, 4, 19, 'g'); // posts
  }
  for (const y of [4, 11, 21]) {
    for (let x = 1; x < 15; x++) g.px(x, y, x % 2 ? 's' : 'g'); // wire shelves
    g.h(1, y + 1, 14, 'g');
  }
  g.rect(3, 7, 5, 4, 'O');
  g.h(3, 8, 5, 'y'); // a box on the top shelf
  g.rect(9, 9, 4, 2, 'K');
  g.px(11, 9, 'e'); // a modem
});
place('TOWERS', { xs: [3, 7, 10], y: 13, w: 3, h: 8 });

// ---------------------------------------------------------------- cooling
sprite('boxFan', (g) => {
  box(g, 2, 9, 11, 11, 'S');
  g.disc(7.5, 14.5, 4.2, 'k');
  g.rect(5, 20, 2, 2, 'G');
  g.rect(9, 20, 2, 2, 'G');
  g.h(3, 22, 5, 'G');
  g.h(8, 22, 5, 'G');
});
place('FAN', { x: 7, y: 14, r: 3 });

sprite('fanWall', (g) => {
  box(g, 1, 3, 13, 18, 'S');
  for (const [cx, cy] of [[4, 7], [10, 7], [4, 15], [10, 15]] as const) g.disc(cx + 0.5, cy + 0.5, 2.8, 'k');
  g.rect(2, 21, 2, 2, 'G');
  g.rect(11, 21, 2, 2, 'G');
});
place('FANS4', [{ x: 4, y: 7 }, { x: 10, y: 7 }, { x: 4, y: 15 }, { x: 10, y: 15 }]);

sprite('crac', (g) => {
  box(g, 1, 2, 12, 20, 'L', 'w', 'g');
  for (let y = 3; y < 7; y++) for (let x = 2; x < 12; x++) g.px(x, y, (x + y) % 2 ? 'k' : 'g'); // the intake grille
  g.rect(2, 8, 6, 3, 'n');
  g.px(9, 9, 'e');
  g.px(11, 9, 'y');
  for (let y = 12; y < 21; y += 2) g.h(2, y, 10, 'g'); // louvres
  g.rect(2, 22, 2, 2, 'G');
  g.rect(10, 22, 2, 2, 'G');
});
place('CRAC_LCD', { x: 3, y: 9, w: 4 });

sprite('chiller', (g) => {
  box(g, 0, 6, 14, 16, 'S');
  g.disc(7, 12, 5.3, 'k');
  g.ring(7, 12, 5.3, 'g', 1);
  for (let x = 1; x < 13; x += 2) g.px(x, 19, 'g'); // fins
  g.rect(3, 20, 8, 1, 'n');
  g.rect(1, 22, 2, 2, 'G');
  g.rect(11, 22, 2, 2, 'G');
});
place('FAN_BIG', { x: 7, y: 12, r: 4 });
place('CHILLER_GAUGE', { x: 3, y: 20, w: 8 });

// ---------------------------------------------------------------- power
sprite('pdu', (g) => {
  box(g, 3, 5, 8, 17, 'S');
  g.rect(4, 6, 6, 2, 'k');
  for (const y of [10, 13, 16, 19]) {
    g.px(5, y, 'k');
    g.px(5, y + 1, 'k');
    g.px(8, y, 'k');
    g.px(8, y + 1, 'k');
  }
  g.rect(4, 22, 2, 2, 'G');
  g.rect(8, 22, 2, 2, 'G');
});
place('PDU_METER', { x: 5, y: 6, w: 4 });

sprite('ups', (g) => {
  box(g, 2, 5, 10, 17, 'K', 'g', 'k');
  g.rect(3, 7, 8, 3, 'o');
  g.rect(4, 8, 6, 1, 'd');
  g.disc(7, 13, 1.6, 'G');
  for (const y of [16, 18, 20]) g.h(3, y, 8, 'g');
  g.rect(3, 22, 2, 2, 'k');
  g.rect(9, 22, 2, 2, 'k');
});
place('UPS_LCD', { x: 4, y: 8, w: 6 });
place('UPS_LIGHT', { x: 7, y: 13 });

sprite('battery', (g) => {
  // A grey case lit by hand (flat, so the cells' windows don't bevel the case round themselves).
  box(g, 1, 8, 13, 14, 'g', 'l', 'k');
  g.h(1, 8, 13, 's');
  g.v(1, 8, 14, 's');
  g.h(1, 21, 13, 'k');
  for (const x of [2, 6, 10]) {
    g.rect(x, 5, 2, 2, 'S'); // terminals
    g.rect(x, 10, 2, 10, 'k'); // the cells' windows
    g.v(x + 2, 10, 10, 's'); // each window's lit lip
  }
  g.rect(2, 22, 2, 2, 'G');
  g.rect(11, 22, 2, 2, 'G');
});
place('CELLS', { xs: [2, 6, 10], y: 10, w: 2, h: 10 });

sprite('substation', (g) => {
  for (const x of [3, 7, 11]) {
    g.rect(x, 1, 2, 1, 'W');
    g.rect(x, 2, 2, 1, 'S');
    g.rect(x, 3, 2, 1, 'W');
    g.rect(x, 4, 2, 1, 'S');
  }
  box(g, 1, 6, 12, 16, 'G', 's', 'k');
  for (let x = 2; x < 12; x += 2) {
    g.v(x, 8, 4, 's');
    g.v(x, 17, 3, 's'); // cooling fins
  }
  g.rect(4, 13, 6, 4, 'Y');
  g.px(6, 14, 'k');
  g.px(7, 15, 'k');
  g.px(6, 15, 'k');
  g.rect(2, 22, 2, 2, 'k');
  g.rect(10, 22, 2, 2, 'k');
});
place('BEACON', { x: 13, y: 4 });

// ---------------------------------------------------------------- network
sprite('netSwitch', (g) => {
  box(g, 1, 14, 13, 5, 'S');
  g.rect(2, 16, 11, 2, 'k');
  for (let x = 3; x < 13; x += 2) g.px(x, 16, 'g');
  g.rect(2, 19, 2, 1, 'G');
  g.rect(11, 19, 2, 1, 'G');
});
place('PORTS', { x: 3, y: 15, n: 5, step: 2 });

sprite('firewall', (g) => {
  box(g, 2, 5, 10, 17, 'M', 'r', 'k');
  g.rect(5, 7, 4, 4, 'S');
  g.rect(7, 7, 2, 4, 'B');
  g.rect(6, 11, 2, 1, 'S'); // the shield
  g.rect(3, 14, 8, 1, 'k');
  for (const y of [17, 19]) g.h(3, y, 8, 'm');
  g.rect(3, 22, 2, 2, 'k');
  g.rect(9, 22, 2, 2, 'k');
});
place('FW_LIGHTS', { x: 4, y: 14, n: 4, step: 2 });

// ---------------------------------------------------------------- wall decor (any size; drawn on the back wall)
decor('fuse', 9, 10, (g) => {
  g.rect(0, 0, 9, 10, 'L');
  g.rect(2, 2, 5, 4, 'k');
  g.v(3, 3, 2, 'w');
  g.v(5, 3, 2, 'w'); // two breakers
  g.h(2, 7, 2, 'g'); // its light sits at (4, 8): drawn per frame
});

decor('window', 20, 6, (g) => {
  g.rect(0, 0, 20, 6, 'S');
  g.rect(1, 1, 8, 4, 'i');
  g.rect(11, 1, 8, 4, 'i');
  g.h(1, 1, 3, 'w');
  g.px(1, 2, 'w');
  g.h(12, 1, 2, 'w');
  g.h(1, 4, 8, 'd');
  g.h(11, 4, 8, 'd'); // the lawn outside, at the top of the glass
});

decor('poster', 10, 10, (g) => {
  g.rect(0, 0, 10, 10, 'W');
  g.rect(1, 1, 8, 8, 'b');
  g.rect(1, 5, 8, 4, 'd');
  g.h(1, 5, 3, 'e');
  g.px(4, 6, 'e');
  g.rect(6, 2, 2, 2, 'y'); // the sun
  g.h(2, 8, 6, 'k'); // the title
});

decor('cork', 12, 8, (g) => {
  g.rect(0, 0, 12, 8, 'M');
  g.rect(1, 1, 10, 6, 'o'); // a frame round flat cork
  g.rect(1, 1, 4, 3, 'y');
  g.rect(6, 1, 4, 3, 'w');
  g.rect(3, 4, 4, 3, 'f');
  g.rect(8, 4, 3, 3, 'c');
  g.px(2, 1, 'r');
  g.px(7, 1, 'r');
  g.px(4, 4, 'r');
  g.px(9, 4, 'r');
});

decor('clock', 8, 8, (g) => {
  g.disc(4, 4, 3.9, 'S');
  g.disc(4, 4, 2.9, 'w'); // a rim round a flat face
  g.v(4, 2, 2, 'k');
  g.h(4, 4, 2, 'k');
  g.px(4, 1, 'g');
  g.px(1, 4, 'g');
  g.px(7, 4, 'g');
  g.px(4, 7, 'g');
});

decor('pegboard', 18, 10, (g) => {
  g.rect(0, 0, 18, 10, 'M');
  g.rect(1, 1, 16, 8, 'o'); // a frame round a flat board, so the holes stay holes
  for (let y = 2; y < 9; y += 2) for (let x = 2; x < 17; x += 2) g.px(x, y, 'm');
  g.rect(2, 2, 2, 6, 'S');
  g.rect(1, 2, 4, 2, 'S'); // a spanner
  g.rect(7, 2, 5, 2, 'G');
  g.rect(9, 4, 1, 5, 'y'); // a hammer
  g.disc(15, 5, 2.2, 'k');
  g.disc(15, 5, 1.2, 'O'); // a coil of cable
});

decor('extinguisher', 5, 10, (g) => {
  g.rect(1, 2, 3, 8, 'R');
  g.rect(1, 0, 3, 2, 'S');
  g.v(4, 1, 5, 'k');
  g.h(1, 5, 3, 'w');
});

decor('vent', 10, 6, (g) => {
  g.rect(0, 0, 10, 6, 'S');
  for (const y of [1, 3]) {
    g.h(1, y, 8, 'k');
    g.h(1, y + 1, 8, 'g');
  }
});

decor('board', 16, 9, (g) => {
  g.rect(0, 0, 16, 9, 'K');
  g.rect(1, 1, 14, 7, 'n');
  for (const [x, h, c] of [[2, 3, 'e'], [4, 5, 'e'], [6, 2, 'y'], [8, 4, 'e'], [10, 6, 'e'], [12, 3, 'r']] as const) g.rect(x, 7 - h, 1, h, c);
  g.px(14, 2, 'e');
});

decor('exit', 10, 4, (g) => {
  g.rect(0, 0, 10, 4, 'D');
  g.glyph(1, 1, ['#.#.##.#.#', '#..#..#.#.'], 'w');
});

decor('logo', 12, 10, (g) => {
  g.rect(1, 0, 4, 10, 'B');
  g.rect(6, 3, 4, 7, 'C'); // two towers: the company's mark
  g.px(2, 2, 'w');
  g.px(2, 5, 'w');
  g.px(7, 5, 'w');
  g.h(0, 9, 12, 'n');
});

decor('plant', 8, 11, (g) => {
  g.disc(4, 3.5, 3.6, 'D');
  g.px(2, 2, 'e');
  g.px(5, 1, 'e');
  g.px(3, 4, 'e');
  g.v(4, 6, 1, 'd');
  g.rect(2, 7, 5, 4, 'O');
});

// ---------------------------------------------------------------- write
function tsValue(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(tsValue).join(', ')}]`;
  if (v !== null && typeof v === 'object') return `{ ${Object.entries(v).map(([k, x]) => `${k}: ${tsValue(x)}`).join(', ')} }`;
  return String(v);
}

const out = process.argv[2] ?? 'app/canvas/art/sprites.ts';
writeArt(out, [
  "// The machines' pictures (rebuild step 9.2, DESIGN §27.6, the V21 art pass): each entity kind drawn flat for the",
  '// Windows 98 shader (app/icons/shade.ts), like the icons, in a 3/4 view (a front, a lit top, a darker side), so the',
  '// room and the panels are one set of pictures. A sprite is 16 wide and 24 tall: the bottom 16 rows are its tile, the',
  '// top 8 let a tall machine rise in front of the wall or the row behind. What moves (lights, fan blades, meters, the',
  '// servers in a rack) is drawn over the picture each frame by app/canvas/art/entities.ts, at the places named here.',
  '// Generated by tools/art/sprites.ts from simple shapes (npm run art): edit the generator, not this file.',
  '',
  '/** Sprite height: a tile (16) and the rise above it. */',
  `export const SPRITE_H = ${H};`,
  '/** How far a sprite rises above its tile. */',
  `export const RISE = ${H - 16};`,
  '',
  'export const SPRITES = {',
  ...Object.entries(SPRITES).flatMap(([n, rows]) => rowsTs(n, rows)),
  '} as const;',
  '',
  'export type SpriteKind = keyof typeof SPRITES;',
  '',
  '/** The wall decor: small pictures on the back wall, any size, drawn into the static layer. */',
  'export const DECOR = {',
  ...Object.entries(DECOR).flatMap(([n, rows]) => rowsTs(n, rows)),
  '} as const;',
  '',
  'export type DecorKind = keyof typeof DECOR;',
  '',
  "// ---- Where the moving parts go (sprite pixels: x across, y down from the sprite's top) ----",
  ...PLACES.map(([k, v]) => `export const ${k} = ${tsValue(v)} as const;`),
]);
console.log(Object.keys(SPRITES).length, 'sprites,', Object.keys(DECOR).length, 'decor →', out);
