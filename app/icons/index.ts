// Pixel icons as images (DESIGN §27.3, decision RB-L8). Pure string work, no DOM, so the tests run it under
// Node: rows are expanded from their run-length form, each horizontal run of one colour becomes a rect, and the
// SVG is cached as a data: URL. crispEdges keeps every pixel square at 16 and 32 px. No image files.
import { CLEAR, PALETTE, type PaletteKey } from './palette';
import { ICON_IDS, PIXELS, type IconId } from './pixels';

export { ICON_IDS, type IconId };

/** Pixels per side of every icon. */
export const ICON_PX = 16;

const RUN = /(\d*)(\D)/g;

/** One row written out to exactly what it says (it may be shorter than 16: the rest is clear). */
export function expandRow(row: string): string {
  if (!/\d/.test(row)) return row;
  let out = '';
  for (const m of row.matchAll(RUN)) out += (m[2] ?? '').repeat(m[1] ? Number(m[1]) : 1);
  return out;
}

/** The icon as 16 rows of 16 palette letters; short rows and missing rows are clear. */
export function iconRows(id: IconId): string[] {
  const rows = (PIXELS[id] as readonly string[]).map(expandRow);
  const out: string[] = [];
  for (let y = 0; y < ICON_PX; y++) out.push((rows[y] ?? '').padEnd(ICON_PX, CLEAR));
  return out;
}

/** The icon as SVG markup: one rect per horizontal run of a colour. */
export function iconSvg(id: IconId): string {
  const rects: string[] = [];
  iconRows(id).forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x] ?? CLEAR;
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      if (ch !== CLEAR) {
        const fill = PALETTE[ch as PaletteKey];
        if (fill) rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${fill}"/>`);
      }
      x = end;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ICON_PX} ${ICON_PX}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
}

const urls = new Map<IconId, string>();

/** A data: URL for <img src>, built once per icon. */
export function iconUrl(id: IconId): string {
  let url = urls.get(id);
  if (url === undefined) {
    url = `data:image/svg+xml,${encodeURIComponent(iconSvg(id))}`;
    urls.set(id, url);
  }
  return url;
}

export function isIconId(s: string): s is IconId {
  return Object.hasOwn(PIXELS, s);
}
