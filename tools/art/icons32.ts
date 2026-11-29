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
  g.disc(15.5, 15.5, 13.6, 'B');
  const land = [[7, 6, 5, 3], [5, 9, 7, 4], [8, 13, 4, 3], [17, 5, 6, 2], [16, 7, 9, 4], [20, 11, 5, 5], [18, 16, 4, 6], [10, 20, 5, 4], [22, 22, 3, 2]] as const;
  for (const [x, y, w, h] of land) g.rect(x, y, w, h, 'D');
  for (const [x, y] of [[8, 7], [6, 10], [18, 6], [17, 8], [21, 12], [11, 21]] as const) g.px(x, y, 'e');
  g.px(8, 6, 'w');
  g.px(7, 7, 'w');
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
