// The icons and pictures (DESIGN §30.4, decisions RB-L8 and LK2). The icons are vector drawings (./vector.ts) in the
// text's colour: the kit's <Icon> draws them inline, and iconSvg/iconUrl give a standalone copy in a fixed colour for
// anything that needs an image. The era pictures and the Welcome banner live in ./pictures.ts. Pure string work, no
// DOM, so the tests run it under Node. No image files.
import type { EraId } from '../../content/index';
import { bannerSvg, BANNER_H, BANNER_W, SCENE_H, SCENE_W, sceneSky, sceneSvg } from './pictures';
import { colourOf } from './shade';
import { ICON_GRID, ICON_IDS, ICONS, type IconDrawing, type IconId } from './vector';
import { WORLD } from './world';

export { BANNER_H, BANNER_W, ICON_GRID, ICON_IDS, SCENE_H, SCENE_W, sceneSky, sceneSvg, type IconDrawing, type IconId };

/** The size an icon is shown at, unless asked bigger. */
export const ICON_PX = 16;

/** The stroke at each size, in grid units: a little heavier small, so 16 px stays as legible as 32. */
export const ICON_STROKE: Readonly<Record<16 | 32, number>> = { 16: 2, 32: 1.6 };

/** The colour a standalone copy is drawn in when none is asked for: the console's text colour. */
export const ICON_INK = '#e6edf3';

/** The faint fill under a drawing's line (the stylesheet's `.ico .wash`). */
export const ICON_WASH = 0.18;

/** An icon's drawing. */
export const drawingOf = (id: IconId): IconDrawing => ICONS[id];

/** The icon as a standalone SVG document, in one colour. */
export function iconSvg(id: IconId, size: 16 | 32 = ICON_PX, colour = ICON_INK): string {
  const d: IconDrawing = ICONS[id];
  const wash = d.wash ? `<path d="${d.wash}" fill="currentColor" fill-opacity="${ICON_WASH}" fill-rule="evenodd" stroke="none"/>` : '';
  const line = d.line ? `<path d="${d.line}"/>` : '';
  const solid = d.solid ? `<path d="${d.solid}" fill="currentColor" stroke="none"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ICON_GRID} ${ICON_GRID}" width="${size}" height="${size}" color="${colour}" fill="none" stroke="currentColor" stroke-width="${ICON_STROKE[size]}" stroke-linecap="round" stroke-linejoin="round">${wash}${line}${solid}</svg>`;
}

const urls = new Map<string, string>();

/** A data: URL for <img src>, built once per icon, size and colour. */
export function iconUrl(id: IconId, size: 16 | 32 = ICON_PX, colour = ICON_INK): string {
  const key = `${id}:${size}:${colour}`;
  let url = urls.get(key);
  if (url === undefined) {
    url = `data:image/svg+xml,${encodeURIComponent(iconSvg(id, size, colour))}`;
    urls.set(key, url);
  }
  return url;
}

const sceneUrls = new Map<EraId, string>();

/** The era briefing's picture (./pictures.ts) as a data: URL. */
export function sceneUrl(era: EraId): string {
  let url = sceneUrls.get(era);
  if (url === undefined) {
    url = `data:image/svg+xml,${encodeURIComponent(sceneSvg(era))}`;
    sceneUrls.set(era, url);
  }
  return url;
}

let bannerCache: string | null = null;

/** The Welcome dialog's banner (./pictures.ts) as a data: URL. */
export function bannerUrl(): string {
  bannerCache ??= `data:image/svg+xml,${encodeURIComponent(bannerSvg())}`;
  return bannerCache;
}

/** Any grid of flat colours as SVG markup, one rect per horizontal run: the world map until M119 draws it as vectors. */
export function gridSvg(rows: readonly string[]): string {
  const w = Math.max(0, ...rows.map((r) => r.length));
  const rects: string[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x] ?? '.';
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      const fill = colourOf(ch);
      if (fill) rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${fill}"/>`);
      x = end;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${rows.length}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
}

/** Any grid of flat colours as a data: URL for <img src>: the world map's overlay, built as the map changes. */
export function gridUrl(rows: readonly string[]): string {
  return `data:image/svg+xml,${encodeURIComponent(gridSvg(rows))}`;
}

let worldCache: string | null = null;

/** The Network program's world map (./world.ts), drawn flat, as a data: URL. */
export function worldUrl(): string {
  worldCache ??= gridUrl(WORLD);
  return worldCache;
}

export function isIconId(s: string): s is IconId {
  return Object.hasOwn(ICONS, s);
}
