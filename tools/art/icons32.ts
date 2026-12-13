// Draws the 32×32 icons (the V21 art pass) from simple shapes and writes app/icons/art32.ts. Run: npm run art.
// Letters as in app/icons/shade.ts: upper case a material (it gets its bevel), lower case a flat colour, '.' clear
// (outlined next to colour), ',' clear and never outlined. Original drawings in the style of the period.
import { draw, rowsTs, writeArt, type Grid } from './grid';

const N = 32;
const ICONS: Record<string, string[]> = {};
const icon = (name: string, f: (g: Grid) => void): void => {
  ICONS[name] = draw(N, N, name, f);
};

const GLY: Record<string, readonly string[]> = {
  i: ['.##.', '.##.', '....', '###.', '.##.', '.##.', '.##.', '.##.', '####'],
  '!': ['##', '##', '##', '##', '##', '##', '..', '##', '##'],
  '?': ['.####.', '##..##', '....##', '...##.', '..##..', '..##..', '......', '..##..', '..##..'],
  x: ['##....##', '###..###', '.######.', '..####..', '..####..', '.######.', '###..###', '##....##'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
};
const glyph = (k: string): readonly string[] => GLY[k] ?? [];

/** Paints every pixel whose centre, turned back by `deg` (clockwise) about (cx, cy), lands where f gives a letter. */
function turned(g: Grid, cx: number, cy: number, deg: number, f: (u: number, v: number) => string | null): void {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  for (let y = 0; y < g.H; y++) {
    for (let x = 0; x < g.W; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const ch = f(dx * c + dy * s, -dx * s + dy * c);
      if (ch) g.px(x, y, ch);
    }
  }
}

/** Checkers the pixels of colour `a` with `b` (the odd squares): the 16-colour way to shade a flat area. */
function ditherOn(g: Grid, a: string, b: string, x0 = 0, y0 = 0, w = g.W, h = g.H): void {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) if ((x + y) % 2 === 1 && g.get(x, y) === a) g.px(x, y, b);
}

/** A flat box lit by hand: `hi` along its top and left, `lo` along its bottom and right. */
function slab(g: Grid, x: number, y: number, w: number, h: number, base: string, hi: string, lo: string): void {
  g.rect(x, y, w, h, base);
  g.h(x, y, w, hi);
  g.v(x, y, h, hi);
  g.h(x, y + h - 1, w, lo);
  g.v(x + w - 1, y, h, lo);
}

// ---------------------------------------------------------------- computers
icon('tower', (g) => {
  g.poly([[9, 4], [21, 4], [24, 1], [12, 1]], 'L'); // top
  g.poly([[21, 4], [24, 1], [24, 27], [21, 30]], 'G'); // side
  g.rect(9, 4, 12, 26, 'S'); // front
  for (const y of [7, 11]) {
    g.rect(11, y, 8, 2, 'k');
    g.h(11, y + 1, 8, 'g'); // drive bays
  }
  g.rect(12, 15, 6, 1, 'k'); // floppy slot
  g.h(16, 16, 2, 'g');
  for (let y = 20; y < 27; y += 2) g.h(11, y, 8, 'g'); // vents
  g.px(18, 27, 'e');
  g.px(17, 27, 'd'); // power light
});

icon('computer', (g) => {
  // The monitor: bezel, deep back to the right, screen with a reflection.
  g.poly([[22, 3], [25, 5], [25, 16], [22, 18]], 'G');
  g.rect(3, 2, 20, 17, 'S');
  g.rect(5, 4, 16, 12, 'n');
  g.line(7, 6, 9, 6, 'c');
  g.line(7, 7, 7, 8, 'c');
  g.px(8, 7, 'b');
  g.px(19, 17, 'e');
  g.rect(10, 19, 6, 2, 'S'); // neck
  // The desktop case under it.
  g.rect(2, 21, 27, 7, 'S');
  g.poly([[2, 21], [29, 21], [30, 20], [3, 20]], 'L');
  g.rect(5, 23, 9, 2, 'k');
  g.h(5, 24, 9, 'g');
  g.px(25, 25, 'e');
  g.h(17, 25, 5, 'g');
});

icon('floppy', (g) => {
  g.rect(3, 2, 26, 27, 'N');
  g.px(3, 2, '.');
  g.px(28, 2, '.');
  g.rect(8, 2, 16, 10, 'S'); // shutter
  g.rect(18, 4, 3, 6, 'n'); // its window
  g.rect(6, 15, 20, 13, 'W'); // label
  for (const y of [18, 21, 24]) g.h(8, y, 16, 'b');
  g.rect(25, 25, 2, 2, 'k'); // write-protect hole
});

icon('folder', (g) => {
  g.poly([[2, 6], [11, 6], [13, 8], [27, 8], [27, 26], [2, 26]], 'O'); // back
  g.rect(5, 9, 19, 14, 'W'); // a sheet inside
  g.h(7, 12, 12, 'g');
  g.h(7, 15, 14, 'g');
  g.h(7, 18, 10, 'g');
  g.poly([[1, 13], [25, 13], [30, 28], [5, 28]], 'Y'); // front flap, tipped open
  g.line(4, 14, 24, 14, 'w');
});

icon('tasks', (g) => {
  g.poly([[2, 5], [11, 5], [13, 7], [26, 7], [26, 22], [2, 22]], 'O'); // the folder's back
  g.poly([[1, 11], [23, 11], [25, 24], [3, 24]], 'Y'); // its front
  g.disc(21.5, 21.5, 8.5, 'W'); // the clock
  for (const [x, y] of [[21, 14], [21, 28], [14, 21], [28, 21]] as const) g.px(x, y, 'k'); // the hours
  g.v(21, 16, 6, 'k'); // the hour hand, at twelve
  g.h(21, 21, 5, 'k'); // the minute hand, at three
  g.px(21, 21, 'r');
});

icon('help', (g) => {
  g.poly([[5, 3], [23, 3], [27, 6], [27, 29], [9, 29], [5, 26]], 'B'); // the book
  g.poly([[23, 3], [27, 6], [27, 29], [24, 26]], 'W'); // page edges
  for (let y = 8; y < 28; y += 2) g.px(25, y, 's');
  g.glyph(10, 9, glyph('?'), 'y', 2);
});

icon('gear', (g) => {
  const cx = 15.5;
  const cy = 15.5;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    g.disc(cx + 11 * Math.cos(a), cy + 11 * Math.sin(a), 3.2, 'S');
  }
  g.disc(cx, cy, 10.5, 'S');
  g.disc(cx, cy, 4.5, '.');
  g.ring(cx, cy, 7.5, 'g', 1);
});

icon('exit', (g) => {
  g.rect(3, 2, 18, 28, 'M'); // door frame
  g.rect(6, 5, 12, 25, 'k'); // the dark doorway
  g.poly([[6, 5], [15, 8], [15, 29], [6, 29]], 'O'); // the door swinging in
  g.px(13, 18, 'y');
  g.px(13, 19, 'y');
  g.poly([[18, 14], [25, 14], [25, 10], [31, 16], [25, 22], [25, 18], [18, 18]], 'E'); // out
});

// ---------------------------------------------------------------- messages
function discIcon(g: Grid, mat: string, k: string, gx: number, gy: number, col = 'w', scale = 2): void {
  g.disc(15.5, 15.5, 13.6, mat);
  g.glyph(gx, gy, glyph(k), col, scale);
  // A shine top-left.
  g.px(8, 7, 'w');
  g.px(9, 6, 'w');
  g.px(7, 8, 'w');
}
icon('info', (g) => discIcon(g, 'B', 'i', 12, 7));
icon('error', (g) => discIcon(g, 'R', 'x', 8, 8));
icon('question', (g) => discIcon(g, 'B', '?', 10, 6));
icon('warning', (g) => {
  g.poly([[15.5, 1], [30.5, 29], [0.5, 29]], 'Y');
  g.glyph(14, 9, glyph('!'), 'k', 1);
  g.rect(14, 9, 3, 11, 'k');
  g.rect(14, 23, 3, 3, 'k');
});

// ---------------------------------------------------------------- the eras
icon('house', (g) => {
  g.rect(21, 3, 3, 7, 'M'); // chimney
  g.poly([[15.5, 2], [30, 14], [1, 14]], 'R'); // roof
  g.rect(4, 14, 23, 15, 'W'); // walls
  g.rect(13, 19, 6, 10, 'O'); // door
  g.px(17, 24, 'y');
  for (const x of [6, 21]) {
    g.rect(x, 17, 5, 5, 'i');
    g.v(x + 2, 17, 5, 's');
    g.h(x, 19, 5, 's');
  }
  g.h(2, 14, 27, 'm');
});

icon('door', (g) => {
  g.poly([[15.5, 2], [31, 10], [0, 10]], 'G'); // a low roof
  g.rect(2, 10, 27, 19, 'S'); // the garage front
  for (let y = 13; y < 29; y++) g.h(5, y, 21, (['l', 's', 'g'] as const)[(y - 13) % 3] ?? 's'); // the roller door, slat by slat
  for (let x = 5; x < 26; x += 4) {
    g.rect(x, 27, 2, 1, 'y');
    g.rect(x + 2, 27, 2, 1, 'k');
  }
});

icon('building', (g) => {
  g.poly([[5, 5], [21, 5], [26, 1], [10, 1]], 'L'); // roof
  g.poly([[21, 5], [26, 1], [26, 26], [21, 30]], 'G'); // side
  g.rect(5, 5, 16, 25, 'S');
  for (let y = 7; y < 24; y += 4) {
    for (const x of [7, 11, 15]) g.rect(x, y, 3, 2, 'i');
    g.px(23, y + 1, 'i');
    g.px(24, y, 'i');
  }
  g.rect(11, 25, 4, 5, 'n'); // the door
});

icon('network', (g) => {
  const mon = (x: number, y: number): void => {
    g.rect(x, y, 10, 8, 'S');
    g.rect(x + 2, y + 2, 6, 4, 'n');
    g.px(x + 3, y + 3, 'c');
    g.rect(x + 3, y + 8, 4, 1, 'S');
    g.rect(x + 1, y + 9, 8, 2, 'S');
  };
  g.thick(6, 13, 15, 22, 'k', 1);
  g.thick(25, 13, 16, 22, 'k', 1);
  mon(1, 2);
  mon(21, 2);
  g.rect(10, 21, 12, 6, 'G'); // the hub
  for (let x = 12; x < 21; x += 2) g.px(x, 23, 'e');
});

icon('globe', (g) => {
  // A sphere lit from the top left, in three tones checkered together; the land is laid on in longitude and
  // latitude, so it curves away at the rim. Made-up continents.
  const cx = 15.5;
  const cy = 15.5;
  const R = 13.9;
  const LAND = [[-0.95, 0.55, 0.42, 0.3], [-0.7, 0.2, 0.2, 0.25], [-0.55, -0.4, 0.24, 0.42], [0.3, 0.62, 0.32, 0.2], [0.42, 0.02, 0.3, 0.42], [1.05, 0.5, 0.5, 0.3], [0.95, -0.55, 0.25, 0.15]] as const;
  const L = [-0.55, -0.6, 0.58];
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      const nx = (x + 0.5 - cx) / R;
      const ny = (y + 0.5 - cy) / R;
      const d2 = nx * nx + ny * ny;
      if (d2 > 1) continue;
      const nz = Math.sqrt(1 - d2);
      const lon = Math.atan2(nx, nz);
      const lat = Math.asin(-ny);
      const land = LAND.some(([lo, la, rx, ry]) => ((lon - lo) / rx) ** 2 + ((lat - la) / ry) ** 2 <= 1);
      const lit = nx * (L[0] ?? 0) + ny * (L[1] ?? 0) + nz * (L[2] ?? 0);
      const odd = (x + y) % 2 === 1;
      const tone = lit > 0.93 ? 3 : lit > 0.84 ? (odd ? 3 : 2) : lit > 0.3 ? 2 : lit > 0.12 ? (odd ? 2 : 1) : 1;
      g.px(x, y, (land ? ['k', odd ? 'k' : 'd', lit > 0.62 ? 'e' : 'd', 'e'] : ['k', 'n', 'b', 'i'])[tone] ?? 'b');
    }
  }
  g.px(9, 7, 'w');
  g.px(10, 6, 'w');
  g.px(8, 8, 'w'); // the shine
});

icon('robot', (g) => {
  g.v(15, 1, 4, 'k');
  g.disc(15.5, 1.5, 1.6, 'r'); // antenna
  g.rect(7, 5, 18, 13, 'S'); // head
  g.rect(10, 8, 4, 4, 'c');
  g.rect(18, 8, 4, 4, 'c'); // eyes
  g.px(11, 9, 'w');
  g.px(19, 9, 'w');
  g.rect(11, 14, 10, 2, 'k'); // mouth grille
  for (let x = 12; x < 21; x += 2) g.px(x, 14, 'g');
  g.rect(13, 18, 6, 2, 'G'); // neck
  g.rect(5, 20, 22, 10, 'S'); // body
  g.rect(9, 22, 14, 5, 'n');
  g.px(11, 24, 'e');
  g.px(14, 24, 'y');
  g.px(17, 24, 'r');
  g.px(20, 24, 'e');
});

// ---------------------------------------------------------------- the studio, money, prizes
icon('gamepad', (g) => {
  g.ellipse(8, 18, 7, 7, 'S');
  g.ellipse(23, 18, 7, 7, 'S');
  g.rect(8, 11, 15, 12, 'S');
  g.rect(5, 16, 7, 2, 'k');
  g.rect(7, 14, 3, 6, 'k'); // d-pad
  g.disc(22, 15.5, 1.6, 'r');
  g.disc(25.5, 18.5, 1.6, 'r');
  g.disc(19, 18.5, 1.6, 'b');
  g.disc(22, 21.5, 1.6, 'b');
  g.h(13, 15, 2, 'g');
  g.h(16, 15, 2, 'g');
});

icon('trophy', (g) => {
  g.ring(5.5, 10.5, 5, 'Y', 2);
  g.ring(25.5, 10.5, 5, 'Y', 2); // handles
  g.poly([[5, 3], [26, 3], [24, 14], [18, 19], [13, 19], [7, 14]], 'Y'); // cup
  g.rect(14, 19, 3, 5, 'Y');
  g.rect(10, 24, 11, 2, 'Y');
  g.rect(8, 26, 15, 4, 'M'); // plinth
  g.rect(12, 27, 7, 2, 'y');
  g.v(9, 5, 7, 'w');
});

icon('moneyBag', (g) => {
  g.poly([[11, 3], [20, 3], [18, 7], [13, 7]], 'Y'); // neck
  g.h(12, 7, 7, 'k'); // the tie
  g.ellipse(15.5, 19, 12.5, 11, 'Y');
  g.glyph(12, 13, glyph('$'), 'o', 2);
});

// ---------------------------------------------------------------- the machines
icon('shelf', (g) => {
  for (const x of [2, 28]) {
    g.v(x, 2, 28, 'g');
    g.v(x + 1, 2, 28, 's');
  }
  for (const y of [2, 16, 28]) {
    for (let x = 2; x < 30; x++) g.px(x, y, x % 2 ? 'g' : 's');
    g.h(2, y + 1, 28, 'g');
  }
  const tower = (x: number, m: string): void => {
    g.rect(x, 18, 7, 10, m);
    g.rect(x + 1, 20, 5, 1, 'k');
    g.rect(x + 1, 22, 5, 1, 'g');
    g.px(x + 5, 26, 'e');
  };
  tower(6, 'S');
  tower(15, 'K');
  tower(22, 'S');
  g.rect(6, 9, 8, 7, 'O');
  g.h(6, 11, 8, 'y'); // a box on the top shelf
  g.rect(18, 12, 8, 4, 'K');
  g.px(24, 13, 'e'); // a modem
});

icon('rack', (g) => {
  g.poly([[5, 3], [24, 3], [27, 1], [8, 1]], 'G'); // top
  g.poly([[24, 3], [27, 1], [27, 28], [24, 30]], 'K'); // side
  g.rect(5, 3, 19, 27, 'K');
  let i = 0;
  for (let y = 5; y < 27; y += 4, i++) {
    g.rect(7, y, 15, 3, i === 2 ? 'N' : 'S');
    g.h(9, y + 1, 6, 'k');
    g.px(20, y + 1, i === 4 ? 'r' : 'e');
  }
  g.rect(6, 29, 3, 2, 'k');
  g.rect(21, 29, 3, 2, 'k');
});

icon('netSwitch', (g) => {
  g.poly([[2, 12], [26, 12], [30, 9], [6, 9]], 'L');
  g.poly([[26, 12], [30, 9], [30, 18], [26, 21]], 'G');
  g.rect(2, 12, 24, 9, 'S');
  let i = 0;
  for (let x = 4; x < 24; x += 3, i++) {
    g.rect(x, 15, 2, 3, 'k');
    g.px(x, 14, i % 3 !== 2 ? 'e' : 'y');
  }
  g.thick(5, 21, 5, 28, 'k', 1);
  g.thick(11, 21, 13, 29, 'k', 1);
  g.thick(17, 21, 21, 28, 'k', 1);
});

icon('boxFan', (g) => {
  g.rect(3, 2, 26, 24, 'S');
  g.disc(16, 14, 10.5, 'k');
  for (let k = 0; k < 3; k++) {
    const a = (k * 2 * Math.PI) / 3 + 0.4;
    g.poly(
      [
        [16, 14],
        [16 + 10 * Math.cos(a - 0.35), 14 + 10 * Math.sin(a - 0.35)],
        [16 + 10 * Math.cos(a + 0.35), 14 + 10 * Math.sin(a + 0.35)],
      ],
      'L',
    );
  }
  g.disc(16, 14, 2.2, 'G');
  for (let y = 5; y < 24; y += 3) for (let x = 6; x < 27; x++) if (g.get(x, y) === 'k') g.px(x, y, 'g');
  g.rect(9, 26, 3, 3, 'G');
  g.rect(20, 26, 3, 3, 'G');
  g.rect(6, 29, 9, 1, 'G');
  g.rect(17, 29, 9, 1, 'G');
});

icon('fanWall', (g) => {
  g.rect(2, 2, 28, 28, 'S');
  for (const [cx, cy] of [[9, 9], [22, 9], [9, 22], [22, 22]] as const) {
    g.disc(cx + 0.5, cy + 0.5, 5.5, 'k');
    g.line(cx - 3, cy - 3, cx + 3, cy + 3, 'L');
    g.line(cx + 3, cy - 3, cx - 3, cy + 3, 'L');
    g.px(cx, cy, 'w');
  }
});

icon('crac', (g) => {
  g.rect(4, 1, 24, 29, 'L');
  for (let y = 3; y < 9; y++) for (let x = 6; x < 26; x++) g.px(x, y, (x + y) % 2 ? 'k' : 'g');
  g.rect(6, 11, 10, 5, 'n');
  g.h(7, 13, 6, 'c');
  g.px(20, 12, 'e');
  g.px(23, 12, 'y');
  for (let y = 18; y < 28; y += 2) g.h(6, y, 20, 'g');
  for (let x = 6; x < 26; x += 4) {
    g.px(x, 30, 'c');
    g.px(x + 1, 31, 'c');
  }
});

icon('ice', (g) => {
  g.poly([[5, 9], [20, 9], [26, 4], [11, 4]], 'I'); // top face
  g.poly([[20, 9], [26, 4], [26, 22], [20, 28]], 'B'); // side
  g.rect(5, 9, 15, 19, 'C');
  g.line(7, 11, 7, 15, 'w');
  g.line(8, 11, 10, 11, 'w');
  g.px(16, 24, 'w');
  g.px(17, 23, 'w');
  for (const [x, y] of [[27, 2], [29, 6], [2, 4]] as const) {
    g.px(x, y, 'c');
    g.px(x - 1, y, 'c');
    g.px(x + 1, y, 'c');
    g.px(x, y - 1, 'c');
    g.px(x, y + 1, 'c');
  }
});

icon('pdu', (g) => {
  g.poly([[2, 12], [26, 12], [30, 9], [6, 9]], 'L');
  g.poly([[26, 12], [30, 9], [30, 18], [26, 21]], 'G');
  g.rect(2, 12, 24, 9, 'S');
  for (let x = 4; x < 20; x += 4) {
    g.rect(x, 14, 3, 4, 'W');
    g.px(x + 1, 15, 'k');
    g.px(x + 1, 16, 'k');
  }
  g.rect(21, 14, 3, 4, 'r');
  g.px(22, 15, 'y');
  g.thick(28, 18, 31, 28, 'k', 1);
});

icon('factory', (g) => {
  g.rect(19, 2, 4, 12, 'M');
  g.rect(25, 6, 3, 8, 'M'); // chimneys
  for (const [x, y] of [[18, 0], [22, 1], [26, 3]] as const) {
    g.px(x, y, 's');
    g.px(x + 1, y, 'l');
  }
  g.poly([[2, 14], [8, 9], [8, 14], [14, 9], [14, 14], [20, 9], [20, 14], [30, 14], [30, 29], [2, 29]], 'M');
  for (let x = 4; x < 28; x += 5) g.rect(x, 17, 3, 4, 'y');
  g.rect(20, 23, 6, 6, 'k');
  g.thick(3, 27, 15, 27, 'g', 1);
});

icon('ups', (g) => {
  g.poly([[6, 4], [22, 4], [26, 1], [10, 1]], 'G');
  g.poly([[22, 4], [26, 1], [26, 27], [22, 30]], 'K');
  g.rect(6, 4, 16, 26, 'K');
  g.rect(8, 7, 12, 6, 'o');
  g.rect(9, 8, 10, 4, 'd');
  for (let x = 10; x < 18; x += 2) g.v(x, 9, 2, 'e');
  g.disc(14, 18, 2.3, 'G');
  g.px(14, 17, 'e');
  for (let y = 22; y < 28; y += 2) g.h(8, y, 12, 'g');
});

icon('battery', (g) => {
  g.rect(2, 8, 25, 16, 'S');
  g.rect(27, 12, 3, 8, 'G');
  g.rect(4, 10, 21, 12, 'k');
  for (let x = 5; x < 21; x += 4) g.rect(x, 11, 3, 10, 'E');
  g.glyph(23, 13, ['.#.', '###', '.#.'], 'w');
});

icon('firewall', (g) => {
  const flames = [[4, 12], [9, 10], [14, 13], [20, 10], [25, 12]] as const;
  for (const [x, h] of flames) g.poly([[x - 4, 14], [x, 14 - h], [x + 4, 14]], 'r');
  for (const [x, h] of flames) g.poly([[x - 2, 14], [x, 14 - Math.floor(h / 2) - 1], [x + 2, 14]], 'y');
  for (const [y, off] of [[14, 0], [19, 4], [24, 0]] as const) {
    for (let bx = -off; bx < 32; bx += 8) g.rect(Math.max(1, bx + 1), y, Math.min(7, 31 - Math.max(1, bx + 1)), 4, 'R');
  }
});

icon('plug', (g) => {
  g.rect(10, 1, 2, 7, 'S');
  g.rect(20, 1, 2, 7, 'S'); // pins
  g.poly([[6, 8], [26, 8], [24, 18], [8, 18]], 'S');
  g.rect(12, 18, 8, 3, 'G');
  g.thick(15, 21, 15, 24, 'k', 2);
  g.thick(16, 24, 26, 30, 'k', 2);
});

icon('crane', (g) => {
  g.rect(6, 4, 3, 22, 'Y'); // mast
  for (let y = 6; y < 24; y += 4) g.line(6, y, 8, y + 2, 'o');
  g.rect(2, 3, 28, 3, 'Y'); // jib
  for (let x = 4; x < 28; x += 4) g.line(x, 3, x + 2, 5, 'o');
  g.rect(2, 6, 4, 3, 'G'); // counterweight
  g.v(24, 6, 12, 'k'); // the cable
  g.rect(21, 18, 7, 5, 'S'); // the load
  g.rect(2, 26, 12, 4, 'G'); // base
});

icon('thermo', (g) => {
  g.rect(13, 2, 6, 20, 'W');
  g.rect(15, 8, 2, 16, 'r');
  g.disc(16, 25, 5.5, 'R');
  g.px(14, 23, 'w');
  for (let y = 4; y < 21; y += 3) g.h(20, y, 3, 'k');
});

icon('bolt', (g) => {
  g.poly([[20, 1], [8, 17], [15, 17], [10, 31], [24, 12], [17, 12], [23, 1]], 'Y');
});

// ---------------------------------------------------------------- the Founder Skill Tree and the locations
icon('trendUp', (g) => {
  g.rect(2, 5, 25, 23, 'W'); // the chart's sheet
  for (const y of [10, 15, 20]) for (let x = 7; x < 25; x += 2) g.px(x, y, 's'); // a dotted grid
  g.v(5, 8, 17, 'k');
  g.h(5, 24, 20, 'k'); // the axes
  // The line, two pixels thick, climbing to the top right; its arrowhead breaks out past the sheet's corner.
  g.thick(7, 21, 11, 17, 'd');
  g.thick(11, 17, 15, 19, 'd');
  g.thick(15, 19, 22, 11, 'd');
  g.poly([[18, 9.5], [29.5, 2.5], [25.5, 14.5]], 'd');
});

icon('box', (g) => {
  g.poly([[3, 11], [19, 11], [28, 5], [12, 5]], 'Y'); // the top, in the light
  g.rect(3, 11, 16, 18, 'O'); // the front
  g.poly([[19, 11], [28, 5], [28, 23], [19, 29]], 'o'); // the side, in shade
  ditherOn(g, 'o', 'k');
  g.thick(10, 10, 19, 4, 'q', 2); // the tape over the flaps
  g.rect(10, 11, 3, 5, 'q'); // and a little way down the front
  g.rect(5, 21, 8, 5, 'W'); // a label
  g.h(6, 23, 5, 'g');
});

icon('rocket', (g) => {
  turned(g, 17, 15, 45, (u, v) => {
    const au = Math.abs(u);
    if (v >= 9) {
      // The flame: yellow in the core, red around it.
      const t = (v - 9) / 7.5;
      if (t > 1) return null;
      if (au <= 1.5 * (1 - t * 1.4)) return 'y';
      return au <= 3.1 * (1 - t) ? 'r' : null;
    }
    if (v >= 7 && au <= 2.7) return 'G'; // the nozzle
    if (v >= 1 && v <= 9 && au > 3.9 && au <= 3.9 + (v - 1) * 0.75) return 'R'; // the fins
    const rw = Math.hypot(u, v + 1.5);
    if (rw <= 1.9) return 'c'; // the porthole's glass
    if (rw <= 3) return 'G'; // its steel rim
    if (v >= -5 && v < 7) return au <= 4 ? 'W' : null; // the body
    if (v >= -13.5) {
      const hw = 4 * Math.sqrt(Math.max(0, 1 - ((v + 5) / 8.5) ** 2)); // the nose cone
      if (au <= hw) return v < -7.5 ? 'R' : 'W';
    }
    return null;
  });
});

icon('parachute', (g) => {
  // The canopy: gores fanning out from under its middle, red and white by turns, the hem scalloped.
  const cx = 15.5;
  const cy = 14;
  for (let y = 0; y < 15; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = (x + 0.5 - cx) / 14.6;
      const dy = (y + 0.5 - cy) / 12.4;
      if (dx * dx + dy * dy > 1 || y + 0.5 > cy) continue;
      const k = Math.floor(((Math.atan2(y + 0.5 - cy, x + 0.5 - cx) + Math.PI) / Math.PI) * 5);
      const mid = ((k + 0.5) / 5) * Math.PI - Math.PI; // the gore's middle
      const hem = cy - 0.5 - 1.6 * Math.abs(Math.sin(((Math.atan2(y + 0.5 - cy, x + 0.5 - cx) - mid) * 5) / 2));
      if (y + 0.5 > hem + 0.6 && Math.abs(dx) > 0.2) continue;
      g.px(x, y, k % 2 ? 'W' : 'R');
    }
  }
  for (const x of [2, 8, 15.5, 23, 29]) g.line(x, 12.5, x < 15 ? 13 : x > 16 ? 18 : 15.5, 23, 'k'); // the cords
  g.rect(11, 22, 10, 8, 'Y'); // the crate
  g.h(11, 25, 10, 'o');
  g.v(15, 22, 8, 'o');
});

icon('sun', (g) => {
  const cx = 15.5;
  const cy = 15.5;
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4 - Math.PI / 2;
    const r1 = k % 2 === 0 ? 15.6 : 14;
    const w = k % 2 === 0 ? 0.36 : 0.3;
    g.poly([[cx + 10.2 * Math.cos(a - w), cy + 10.2 * Math.sin(a - w)], [cx + r1 * Math.cos(a), cy + r1 * Math.sin(a)], [cx + 10.2 * Math.cos(a + w), cy + 10.2 * Math.sin(a + w)]], 'y');
  }
  g.disc(cx, cy, 8.8, 'Y');
});

icon('puzzle', (g) => {
  // Two pieces fitting together: the red one has a hole, and the blue one's knob is in it.
  g.rect(16, 8, 13, 18, 'R');
  g.disc(22.5, 6, 3.4, 'R');
  g.rect(3, 8, 13, 18, 'B');
  g.disc(9.5, 6, 3.4, 'B');
  g.disc(18.4, 16.5, 3.4, 'B');
  g.rect(16, 15, 1, 3, 'B');
  g.disc(9.5, 27.2, 3.2, '.');
  g.disc(22.5, 27.2, 3.2, '.');
});

icon('snow', (g) => {
  const cx = 15.5;
  const cy = 15.5;
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3 - Math.PI / 2;
    g.thick(cx - 0.5, cy - 0.5, cx - 0.5 + 13 * Math.cos(a), cy - 0.5 + 13 * Math.sin(a), 'C', 2);
    for (const [t, len] of [[0.5, 5], [0.78, 3.4]] as const) {
      const bx = cx - 0.5 + 13 * t * Math.cos(a);
      const by = cy - 0.5 + 13 * t * Math.sin(a);
      for (const s of [-1, 1]) {
        const b = a + (s * Math.PI) / 3;
        g.thick(bx, by, bx + len * Math.cos(b), by + len * Math.sin(b), 'C', 2);
      }
    }
  }
});

icon('star', (g) => {
  const pts: [number, number][] = [];
  for (let k = 0; k < 10; k++) {
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    const r = k % 2 ? 6.2 : 15;
    pts.push([15.5 + r * Math.cos(a), 17 + r * Math.sin(a)]);
  }
  g.poly(pts, 'Y');
});

icon('fast', (g) => {
  g.poly([[1.5, 5], [14.5, 16], [1.5, 27]], 'E');
  g.poly([[16.5, 5], [29.5, 16], [16.5, 27]], 'E');
});

icon('scroll', (g) => {
  g.rect(6, 5, 20, 22, 'Q'); // the sheet
  const roll = (y: number): void => {
    (['w', 'q', 'q', 's', 'g'] as const).forEach((c, i) => g.h(4, y + i, 24, c)); // a roll, round, lit from above
    g.rect(2, y + 1, 2, 3, 'o');
    g.rect(28, y + 1, 2, 3, 'o'); // its wooden ends
  };
  roll(2);
  roll(25);
  for (const [y, w] of [[10, 14], [13, 15], [16, 11], [19, 7]] as const) g.h(9, y, w, 's'); // writing
  g.poly([[19, 23], [21, 23], [20, 29], [18, 28]], 'r');
  g.poly([[22, 23], [24, 23], [25, 28], [23, 29]], 'r'); // the seal's ribbons
  g.disc(21.5, 21.5, 3.6, 'R'); // the seal
});

icon('briefcase', (g) => {
  g.rect(11, 4, 10, 2, 'K');
  g.rect(11, 4, 2, 6, 'K');
  g.rect(19, 4, 2, 6, 'K'); // the handle
  g.rect(2, 9, 28, 19, 'M'); // the case
  g.h(3, 15, 26, 'k'); // the lid's seam
  g.rect(7, 13, 4, 5, 'Y');
  g.rect(21, 13, 4, 5, 'Y'); // the clasps
});

icon('wrench', (g) => {
  turned(g, 16, 16, 45, (u, v) => {
    const head = Math.hypot(u, v + 8.5);
    if (head <= 6.4) return Math.abs(u) <= 2.3 && v < -7 ? null : 'S'; // the head and its jaw
    if (Math.abs(u) <= 2.6 && v <= 9) return 'S'; // the shaft
    const ring = Math.hypot(u, v - 10.5);
    return ring <= 4.6 && ring > 1.9 ? 'S' : null; // the ring at the end
  });
});

icon('shield', (g) => {
  const side = (inset: number): [number, number][] => [
    [3 + inset, 15],
    [3.8 + inset, 19],
    [5.6 + inset * 0.8, 22.6],
    [8.4 + inset * 0.6, 25.9],
    [11.8 + inset * 0.3, 28.5],
    [15.5, 30.4 - inset * 1.2],
  ];
  const shape = (inset: number): [number, number][] => {
    const l = side(inset); // the left side, from the top down to the point
    return [[3 + inset, 2 + inset], [28 - inset, 2 + inset], ...l.map(([x, y]) => [31 - x, y] as [number, number]), ...l.slice(0, -1).reverse()];
  };
  g.poly(shape(0), 'S'); // the rim
  g.poly(shape(2.6), 'B');
  for (let y = 0; y < 32; y++) {
    for (let x = 0; x < 32; x++) {
      if (g.get(x, y) !== 'B') continue;
      if ((x < 16) !== (y < 15)) g.px(x, y, 'W'); // quartered: blue, white, white, blue
    }
  }
});

icon('umbrella', (g) => {
  const cx = 15.5;
  const cy = 14;
  for (let y = 0; y < 15; y++) {
    for (let x = 0; x < 32; x++) {
      const dx = (x + 0.5 - cx) / 14.6;
      const dy = (y + 0.5 - cy) / 12;
      if (dx * dx + dy * dy > 1) continue;
      const k = Math.min(3, Math.floor(((x + 0.5 - 0.9) / 29.2) * 4)); // four panels
      const p = ((x + 0.5 - 0.9) / 29.2) * 4 - k;
      if (y + 0.5 > cy - 2.4 * Math.sin(p * Math.PI)) continue; // the hem rises between the ribs
      g.px(x, y, k % 2 ? 'N' : 'B');
    }
  }
  g.px(15, 1, 'k');
  g.v(15, 13, 13, 'k'); // the shaft
  g.rect(15, 24, 2, 4, 'G');
  g.rect(11, 27, 6, 2, 'G');
  g.rect(11, 25, 2, 3, 'G'); // the hooked handle
});

icon('flag', (g) => {
  // The cloth, waving: shaded in its troughs by checkering, the 16-colour way.
  for (let x = 6; x < 30; x++) {
    const ph = ((x - 6) / 24) * 2 * Math.PI;
    const off = 2.4 * Math.sin(ph);
    const top = Math.round(5 + off);
    for (let y = top; y < top + 14; y++) {
      const s = Math.cos(ph);
      g.px(x, y, s < -0.75 ? 'm' : s < -0.3 ? ((x + y) % 2 ? 'm' : 'r') : 'r');
    }
  }
  g.rect(4, 3, 2, 27, 'S'); // the pole
  g.disc(5, 2.5, 2.3, 'Y'); // its knob
});

icon('city', (g) => {
  // A skyline at night: blocks lit by hand, their windows lit or not by a fixed pattern.
  const blocks = [[1, 14, 7, 'n'], [7, 7, 7, 't'], [13, 11, 6, 'n'], [18, 3, 8, 'g'], [25, 16, 6, 't']] as const;
  const hi: Record<string, string> = { n: 'b', t: 'c', g: 's' };
  for (const [x, y, w, c] of blocks) {
    slab(g, x, y, w, 30 - y, c, hi[c] ?? 'w', 'k');
    for (let wy = y + 2; wy < 28; wy += 2) for (let wx = x + 2; wx < x + w - 1; wx += 2) if ((wx * 7 + wy * 3) % 5 !== 0) g.px(wx, wy, (wx + wy * 5) % 7 ? 'y' : 'o');
  }
  g.v(21, 0, 3, 'k');
  g.px(21, 0, 'r'); // an aerial
});

icon('substation', (g) => {
  for (const x of [8, 15, 22]) {
    for (let i = 0; i < 4; i++) g.rect(x, 2 + i * 2, 3, 1, 'W'); // insulators: stacked discs
    for (let i = 0; i < 4; i++) g.rect(x, 3 + i * 2, 3, 1, 'S');
    g.v(x + 1, 0, 2, 'k'); // the line in
  }
  g.poly([[5, 13], [24, 13], [28, 10], [9, 10]], 'L'); // the top
  g.poly([[24, 13], [28, 10], [28, 26], [24, 29]], 'K'); // the side
  // The front, flat and lit by hand, so its fins don't bevel it into a cage.
  g.rect(5, 13, 19, 16, 'g');
  g.h(5, 13, 19, 's');
  g.v(5, 13, 16, 's');
  g.h(5, 28, 19, 'k');
  for (let x = 8; x < 23; x += 3) for (let y = 15; y < 27; y++) if (y < 17 || y > 25 || x < 10 || x > 19) g.px(x, y, 's'); // fins
  g.poly([[14.5, 16.5], [20, 26], [9, 26]], 'Y'); // a warning sign
  g.v(14, 20, 3, 'k');
  g.px(14, 24, 'k');
  g.rect(6, 29, 3, 2, 'k');
  g.rect(20, 29, 3, 2, 'k');
});

icon('gem', (g) => {
  // A cut stone: the crown's table and side facets over four facets down to the point, purple and fuchsia by turns.
  const f = (pts: readonly (readonly [number, number])[], m: string): void => g.poly(pts.map(([x, y]) => [x * 2, y * 2] as const), m);
  f([[4, 4], [12, 4], [14, 7], [2, 7]], 'F');
  f([[4, 4], [6, 4], [5, 7], [2, 7]], 'P');
  f([[10, 4], [12, 4], [14, 7], [11, 7]], 'P');
  f([[2, 7], [5, 7], [8, 14.5]], 'P');
  f([[5, 7], [8, 7], [8, 14.5]], 'F');
  f([[8, 7], [11, 7], [8, 14.5]], 'P');
  f([[11, 7], [14, 7], [8, 14.5]], 'F');
  for (const [x, y] of [[12, 10], [13, 9], [13, 11], [14, 10], [11, 10], [13, 10]] as const) g.px(x, y, 'w'); // a glint
  for (const [x, y] of [[26, 4], [27, 3], [27, 5], [28, 4], [27, 4]] as const) g.px(x, y, 'w'); // a sparkle
});

// ---------------------------------------------------------------- write
const out = process.argv[2] ?? 'app/icons/art32.ts';
writeArt(out, [
  '// The 32×32 icons (DESIGN §27.3, the V21 art pass): bigger drawings for where the UI shows an icon big (the',
  '// toolbar, the Start menu, the dialogs, the Selected column). Drawn flat for the Windows 98 shader with its soft',
  "// bevel (app/icons/shade.ts), like ART16; an icon without one here is its 16×16 drawing doubled. Generated by",
  '// tools/art/icons32.ts from simple shapes (npm run art): edit the generator, not this file.',
  "import type { IconId } from './art';",
  '',
  'export const ART32: Partial<Record<IconId, readonly string[]>> = {',
  ...Object.entries(ICONS).flatMap(([n, rows]) => rowsTs(n, rows)),
  '};',
]);
console.log(Object.keys(ICONS).length, 'icons →', out);
