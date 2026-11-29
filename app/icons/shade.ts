// Windows 98 shading for pixel art (DESIGN §27.3, the V21 art pass). Every icon and room sprite is drawn flat, in
// materials, and shaded the same way, so the whole game reads as one set of little Win98 pictures:
//   - an upper-case letter is a material: its region gets a highlight along its top and left edges and a shadow
//     along its bottom and right edges (the shadow wins where they meet, as on a Win98 button), else its base colour;
//   - a lower-case letter is a flat colour, drawn as it is;
//   - '.' is clear, and becomes the black outline where it touches a coloured pixel (and where it closes the outer
//     corner of a box); ',' is clear and is never outlined (sparkles, rays, gaps); ':' is a cast shadow, a checker
//     of black over whatever is behind (outlined like '.', so the shadow starts past the outline).
// The colours are the 16 VGA colours plus three of the Windows 98 system palette: the 3D light grey, sky blue and
// cream. Pure string work: tests run it under Node.

/** The flat colours, one lower-case letter each. */
export const FLAT = {
  k: '#000000', // black
  w: '#ffffff', // white
  s: '#c0c0c0', // silver: the 3D face
  g: '#808080', // grey: the 3D shadow
  l: '#dfdfdf', // light grey: the 3D light
  m: '#800000', // maroon
  r: '#ff0000', // red
  o: '#808000', // olive
  y: '#ffff00', // yellow
  d: '#008000', // green
  e: '#00ff00', // lime
  t: '#008080', // teal
  c: '#00ffff', // aqua
  n: '#000080', // navy
  b: '#0000ff', // blue
  p: '#800080', // purple
  f: '#ff00ff', // fuchsia
  i: '#a6caf0', // sky blue
  q: '#fffbf0', // cream
} as const;

export type FlatKey = keyof typeof FLAT;

/** Each material: its base colour, the highlight on its top and left edges, the shadow on its bottom and right. */
export const MATERIALS: Readonly<Record<string, readonly [FlatKey, FlatKey, FlatKey]>> = {
  S: ['s', 'w', 'g'], // silver plastic and steel
  W: ['w', 'w', 's'], // paper, white plastic
  L: ['l', 'w', 'g'], // light grey
  G: ['g', 's', 'k'], // grey
  K: ['k', 'g', 'k'], // black plastic
  Y: ['y', 'w', 'o'], // yellow
  O: ['o', 'y', 'k'], // olive, brown
  R: ['r', 'r', 'm'], // red
  M: ['m', 'r', 'k'], // maroon, dark wood
  E: ['e', 'e', 'd'], // lime
  D: ['d', 'e', 'k'], // green
  B: ['b', 'c', 'n'], // blue
  N: ['n', 'b', 'k'], // navy
  T: ['t', 'c', 'k'], // teal
  C: ['c', 'w', 't'], // aqua, glass
  P: ['p', 'f', 'k'], // purple
  F: ['f', 'w', 'p'], // fuchsia
  I: ['i', 'w', 'b'], // sky blue
  Q: ['q', 'w', 's'], // cream
};

/** Clear: outlined where it touches colour. */
export const CLEAR = '.';
/** Clear and never outlined. */
export const VOID = ',';
/** A cast shadow: half the pixels black, in a checker by position, so a sprite's shadow dithers onto the floor. */
export const SHADOW = ':';
const OUTLINE: FlatKey = 'k';

const isMaterial = (ch: string): boolean => ch in MATERIALS;
const isClear = (ch: string | undefined): boolean => ch === undefined || ch === CLEAR || ch === VOID || ch === SHADOW;

/** The authored grid, padded so every row is `w` wide. */
function grid(rows: readonly string[], w: number): string[] {
  return rows.map((r) => r.padEnd(w, CLEAR).slice(0, w));
}

export interface ShadeOptions {
  /**
   * A softer bevel for bigger pictures (32×32 icons): a second ring inside the shadowed edges, dithered half way
   * between the shadow and the base, so a large shape reads as rounded rather than cut out.
   */
  soft?: boolean;
  /**
   * A picture that runs off its edges (the wizard's scenes): a region is not bevelled where it meets the picture's
   * edge, as if it carried on past it.
   */
  bleed?: boolean;
}

/**
 * Shades a flat drawing into flat colours: material regions get their bevel, and the picture gets its outline.
 * Every row of the result is one character per pixel: a FLAT key, or '.' for clear.
 */
export function shade(rows: readonly string[], opts: ShadeOptions = {}): string[] {
  const w = Math.max(0, ...rows.map((r) => r.length));
  const src = grid(rows, w);
  const h = src.length;
  const at = (x: number, y: number): string | undefined => (y >= 0 && y < h && x >= 0 && x < w ? src[y]?.[x] : undefined);
  const inked = (x: number, y: number): boolean => {
    const ch = at(x, y);
    return !isClear(ch) && ch !== OUTLINE;
  };
  const out: string[] = [];
  for (let y = 0; y < h; y++) {
    let row = '';
    for (let x = 0; x < w; x++) {
      const ch = at(x, y) ?? CLEAR;
      if (isMaterial(ch)) {
        const [base, hi, lo] = MATERIALS[ch] ?? ['s', 'w', 'g'];
        const other = (nx: number, ny: number): boolean => {
          const c = at(nx, ny);
          return c !== ch && !(opts.bleed && c === undefined);
        };
        const edgeLo = other(x, y + 1) || other(x + 1, y);
        const edgeHi = other(x, y - 1) || other(x - 1, y);
        if (edgeLo) row += lo;
        else if (edgeHi) row += hi;
        else if (opts.soft && (x + y) % 2 === 1 && (other(x, y + 2) || other(x + 2, y))) {
          // A second ring on the shadow side only, checkered with the base: the shade deepens without a hard line,
          // and the lit side stays clean.
          row += lo;
        } else row += base;
      } else if (ch === CLEAR || ch === SHADOW) {
        // The outline: touching colour side on, or closing the outer corner of a box (a diagonal neighbour whose own
        // edges run on away from this pixel). A staircase diagonal gets no extra thickness.
        let edge = inked(x + 1, y) || inked(x - 1, y) || inked(x, y + 1) || inked(x, y - 1);
        if (!edge) {
          for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]] as const) {
            if (inked(x + dx, y + dy) && inked(x + 2 * dx, y + dy) && inked(x + dx, y + 2 * dy)) edge = true;
          }
        }
        row += edge || (ch === SHADOW && (x + y) % 2 === 1) ? OUTLINE : CLEAR;
      } else if (ch === VOID) {
        row += CLEAR;
      } else {
        row += ch;
      }
    }
    out.push(row);
  }
  return out;
}

/** The colour of a shaded pixel, or null for clear. */
export function colourOf(ch: string): string | null {
  return ch in FLAT ? FLAT[ch as FlatKey] : null;
}

/** Every letter an authored drawing may use. */
export const LETTERS: ReadonlySet<string> = new Set([CLEAR, VOID, SHADOW, ...Object.keys(FLAT), ...Object.keys(MATERIALS)]);
