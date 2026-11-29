// The LCD counter's digits (DESIGN §27.3, the V21 art pass): seven-segment numerals drawn in pixels, lit segments
// lime and the dark ones a faint scatter of green, as on the LCD and LED counters of the period. Pure string work, like the icons:
// a string of digits becomes rows of palette letters, then a cached SVG data: URL. Only digits, ',', '.', '-' and a
// space are drawn; anything else is left as a gap.
import { gridSvg } from './index';

/** Pixels per digit: an 8×13 cell, each segment two pixels thick and tapered at its ends, apart at the corners. */
export const LCD_W = 8;
export const LCD_H = 13;
const GAP = 2; // pixels between characters
const MARK_W = 2; // a '.' is a 2×2 dot on the baseline; a ',' the same dot with a tail
const SPACE_W = 4;
const LIT = 'e';
const DARK = 'd'; // the unlit segments show faintly: one pixel in four of them, by position
const BACK = 'k';

type Segment = 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g';
type Px = readonly [number, number];

const across = (y: number, x0: number, x1: number): Px[] => Array.from({ length: x1 - x0 + 1 }, (_, i) => [x0 + i, y] as const);
const down = (x: number, y0: number, y1: number): Px[] => Array.from({ length: y1 - y0 + 1 }, (_, i) => [x, y0 + i] as const);
const R = LCD_W - 1;
const B = LCD_H - 1;
const MID = B / 2;

/** Each segment's pixels in the cell (x across, y down): an outer row or column and a shorter inner one. */
const SEGMENTS: Readonly<Record<Segment, readonly Px[]>> = {
  a: [...across(0, 1, R - 1), ...across(1, 2, R - 2)],
  d: [...across(B, 1, R - 1), ...across(B - 1, 2, R - 2)],
  f: [...down(0, 1, MID - 1), ...down(1, 2, MID - 2)],
  b: [...down(R, 1, MID - 1), ...down(R - 1, 2, MID - 2)],
  e: [...down(0, MID + 1, B - 1), ...down(1, MID + 2, B - 2)],
  c: [...down(R, MID + 1, B - 1), ...down(R - 1, MID + 2, B - 2)],
  g: [...across(MID, 1, R - 1), ...across(MID - 1, 2, R - 2), ...across(MID + 1, 2, R - 2)],
};

/** Which segments light for each character. */
const DIGITS: Readonly<Record<string, readonly Segment[]>> = {
  '0': ['a', 'b', 'c', 'd', 'e', 'f'],
  '1': ['b', 'c'],
  '2': ['a', 'b', 'g', 'e', 'd'],
  '3': ['a', 'b', 'g', 'c', 'd'],
  '4': ['f', 'g', 'b', 'c'],
  '5': ['a', 'f', 'g', 'c', 'd'],
  '6': ['a', 'f', 'g', 'e', 'c', 'd'],
  '7': ['a', 'b', 'c'],
  '8': ['a', 'b', 'c', 'd', 'e', 'f', 'g'],
  '9': ['a', 'b', 'c', 'd', 'f', 'g'],
  '-': ['g'],
};
const ALL = Object.keys(SEGMENTS) as Segment[];

/** The text as rows of pixels: every digit with its dark segments showing behind the lit ones. */
export function lcdRows(text: string): string[] {
  const cols: string[][] = [];
  const blank = (w: number): void => {
    for (let i = 0; i < w; i++) cols.push(new Array<string>(LCD_H).fill(BACK));
  };
  [...text].forEach((ch, i) => {
    if (i > 0) blank(GAP);
    const lit = DIGITS[ch];
    if (lit) {
      const cell = Array.from({ length: LCD_W }, () => new Array<string>(LCD_H).fill(BACK));
      const at = cols.length;
      for (const s of ALL) for (const [x, y] of SEGMENTS[s]) (cell[x] as string[])[y] = lit.includes(s) ? LIT : (at + x) % 2 === 0 && y % 2 === 0 ? DARK : BACK;
      cols.push(...cell);
    } else if (ch === '.') {
      for (let x = 0; x < MARK_W; x++) cols.push(Array.from({ length: LCD_H }, (_, y) => (y >= LCD_H - MARK_W ? LIT : BACK)));
    } else if (ch === ',') {
      // A dot raised a little, with its tail turning down to the left.
      const lit = (x: number, y: number): boolean => (y >= B - 3 && y <= B - 2) || (y === B - 1 && x === 1) || (y === B && x === 0);
      for (let x = 0; x < MARK_W; x++) cols.push(Array.from({ length: LCD_H }, (_, y) => (lit(x, y) ? LIT : BACK)));
    } else blank(SPACE_W);
  });
  return Array.from({ length: LCD_H }, (_, y) => cols.map((c) => c[y] ?? BACK).join(''));
}

/** The last few counters drawn: a counter changes every tick, so the cache keeps only the newest. */
const urls = new Map<string, string>();
const KEEP = 32;

/** The text as a crisp SVG image, and its size in pixels. */
export function lcdImage(text: string): { url: string; w: number; h: number } {
  const rows = lcdRows(text);
  let url = urls.get(text);
  if (!url) {
    url = `data:image/svg+xml,${encodeURIComponent(gridSvg(rows))}`;
    urls.set(text, url);
    for (const old of urls.keys()) {
      if (urls.size <= KEEP) break;
      urls.delete(old);
    }
  }
  return { url, w: rows[0]?.length ?? 0, h: LCD_H };
}
