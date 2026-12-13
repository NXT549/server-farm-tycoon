// Pixel icons as images (DESIGN §27.3, decisions RB-L8 and the V21 art pass). Pure string work, no DOM, so the tests
// run it under Node: each drawing (app/icons/art.ts) is shaded the Windows 98 way (app/icons/shade.ts), each
// horizontal run of one colour becomes a rect, and the SVG is cached as a data: URL. crispEdges keeps every pixel
// square at 16 and 32 px. No image files.
import { ART16, ICON_IDS, type IconId } from './art';
import type { EraId } from '../../content/index';
import { ART32 } from './art32';
import { BANNER, BANNER_H, BANNER_W, SCENES, SCENE_H, SCENE_W } from './scenes';
import { WORLD } from './world';

import { CLEAR, colourOf, shade, type ShadeOptions } from './shade';

export { BANNER_H, BANNER_W, SCENE_H, SCENE_W };

/** The wizard's scenes run off their edges: soft bevels, none where a region meets the picture's edge. */
const SCENE_SHADE: ShadeOptions = { soft: true, bleed: true };

export { ICON_IDS, type IconId };

/** Pixels per side of every icon. */
export const ICON_PX = 16;

const shaded = new Map<IconId, string[]>();

/** The icon as 16 rows of 16 shaded pixels ('.' is clear). */
export function iconRows(id: IconId): string[] {
  let rows = shaded.get(id);
  if (!rows) {
    rows = shade(ART16[id]);
    shaded.set(id, rows);
  }
  return rows;
}

const shaded32 = new Map<IconId, string[] | null>();

/** The icon's own 32×32 drawing, shaded with the soft bevel, or null when it has none (it is then doubled). */
export function iconRows32(id: IconId): string[] | null {
  let rows = shaded32.get(id);
  if (rows === undefined) {
    const art = ART32[id];
    rows = art ? shade(art, { soft: true }) : null;
    shaded32.set(id, rows);
  }
  return rows;
}

/** Any grid of shaded pixels as SVG markup: one rect per horizontal run of a colour. */
export function gridSvg(rows: readonly string[]): string {
  const w = Math.max(0, ...rows.map((r) => r.length));
  const rects: string[] = [];
  rows.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x] ?? CLEAR;
      let end = x + 1;
      while (end < row.length && row[end] === ch) end++;
      const fill = colourOf(ch);
      if (fill) rects.push(`<rect x="${x}" y="${y}" width="${end - x}" height="1" fill="${fill}"/>`);
      x = end;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${rows.length}" shape-rendering="crispEdges">${rects.join('')}</svg>`;
}

/** The icon as SVG markup: its 32×32 drawing when asked for that size and it has one, else the 16×16. */
export function iconSvg(id: IconId, size: 16 | 32 = ICON_PX): string {
  return gridSvg((size === 32 ? iconRows32(id) : null) ?? iconRows(id));
}

const urls = new Map<string, string>();

/** A data: URL for <img src>, built once per icon and size. Shown bigger than 32, the 32×32 drawing is doubled. */
export function iconUrl(id: IconId, size: 16 | 32 = ICON_PX): string {
  const key = `${id}:${size}`;
  let url = urls.get(key);
  if (url === undefined) {
    url = `data:image/svg+xml,${encodeURIComponent(iconSvg(id, size))}`;
    urls.set(key, url);
  }
  return url;
}

const sceneUrls = new Map<EraId, string>();

/** The Era Setup wizard's picture for an era (./scenes.ts), shaded with the soft bevel, as a data: URL. */
export function sceneUrl(era: EraId): string {
  let url = sceneUrls.get(era);
  if (url === undefined) {
    url = `data:image/svg+xml,${encodeURIComponent(gridSvg(shade(SCENES[era], SCENE_SHADE)))}`;
    sceneUrls.set(era, url);
  }
  return url;
}

/** The commonest colour along the top of an era's picture: the wizard fills the space above the picture with it. */
export function sceneSky(era: EraId): string {
  const top = shade(SCENES[era], SCENE_SHADE)[0] ?? '';
  const counts = new Map<string, number>();
  for (const ch of top) counts.set(ch, (counts.get(ch) ?? 0) + 1);
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0] ?? ['k'];
  return colourOf(best) ?? '#000000';
}

let bannerCache: string | null = null;

/** The Welcome dialog's banner (./scenes.ts), shaded like the wizard's pictures, as a data: URL. */
export function bannerUrl(): string {
  bannerCache ??= `data:image/svg+xml,${encodeURIComponent(gridSvg(shade(BANNER, SCENE_SHADE)))}`;
  return bannerCache;
}

/** Any grid of flat colours as a data: URL for <img src>: the world map's overlay, built as the map changes. */
export function gridUrl(rows: readonly string[]): string {
  return `data:image/svg+xml,${encodeURIComponent(gridSvg(rows))}`;
}

let worldCache: string | null = null;

/** The Network program's world map (./world.ts), drawn flat (it is lit when it is generated), as a data: URL. */
export function worldUrl(): string {
  worldCache ??= gridUrl(WORLD);
  return worldCache;
}

export function isIconId(s: string): s is IconId {
  return Object.hasOwn(ART16, s);
}
