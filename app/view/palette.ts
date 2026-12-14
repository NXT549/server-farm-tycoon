// Colours the panels use for things that are not in the stylesheet: a server's pip by status, and a cluster's dot
// (rebuild step 8.4). Ported from src/render/canvas.ts (PIP_COLORS) and src/render/art.ts (clusterColor, hash2).
// The canvas draws with the same cluster colours in Phase 9, so a cluster is one colour everywhere.
import type { ClientType, EraId, ServerStatus } from '../../content/index';

export const PIP_COLORS: Record<ServerStatus | 'empty', string> = {
  empty: '#0b0f14',
  online: 'var(--ok)',
  tripped: '#6e7681',
  restarting: '#6e7681',
  failed: 'var(--bad)',
  repairing: 'var(--warn)',
};

/**
 * A client type's badge (DESIGN §28.2.4, §30.1): the type's name in its hue on a faint wash of it, so six types read
 * apart on the console's dark panels (M117; V21 put white text on the 16 VGA colours). A Record, so a client type
 * can't ship without one: until M109 (V23) the colours were stylesheet classes, and Game Servers and AI Training,
 * which had none, were drawn white on the list's white.
 */
export const CLIENT_COLOUR: Record<ClientType, string> = {
  web: '#58a6ff',
  game: '#3fb950',
  streaming: '#bc8cff',
  research: '#39c5cf',
  fintech: '#e3b341',
  ai: '#ff7b72',
};

/**
 * Each era's accent (DESIGN §30.1): the same colours as `#app[data-era]` in app/styles/tokens.css, for what is drawn
 * outside the stylesheet (the era pictures and, from M119, the room). A test keeps the two lists the same.
 */
export const ERA_ACCENT: Readonly<Record<EraId, string>> = { 1: '#f5a524', 2: '#ff7849', 3: '#22c3ee', 4: '#8b7cf6', 5: '#2dd4bf', 6: '#f472b6' };

/** The badge's wash and edge: its hue at about 15% and 35% (two-digit hex alpha). */
export const BADGE_WASH = '26';
export const BADGE_EDGE = '59';

const CLUSTER_COLORS = ['#58a6ff', '#3fb950', '#e3b341', '#bc8cff', '#ff7b72', '#39c5cf', '#f778ba', '#d29922'] as const;
const FALLBACK = '#58a6ff';

/** A stable hash of two integers: the cluster's colour must not change from run to run. */
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/** The colour of a cluster, by its id (the lowest rack in it). */
export function clusterColor(id: number): string {
  return CLUSTER_COLORS[hash2(id, 7) % CLUSTER_COLORS.length] ?? FALLBACK;
}
