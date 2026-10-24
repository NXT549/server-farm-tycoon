// Shared pieces of the coach overlay (first-run tutorial, DESIGN §20, and feature guides, §21.2):
// one step's shape and the helpers that find where on screen it points.
import type { Game } from '../game';
import type { Entity, GameState } from '../state';
import { T } from './art';
import { tileToScreen } from './canvas';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CoachStep {
  title: string;
  /** HTML (callers escape anything that isn't their own markup). */
  body: (s: GameState) => string;
  /** Where the spotlight goes: the first candidate that's on screen. None = a centred card. */
  target?: (game: Game) => Rect | null;
  /** Point the hand at the target. */
  hand?: boolean;
  /** A button in the scrolling side panel to bring into view once. */
  scrollTo?: string;
  /** Runs once when the step appears (open the right tab, select the rack…). */
  enter?: (game: Game) => void;
  /** First-run tutorial only: the Next button's label; none = an action step. */
  next?: string;
}

/** The first matching element that's visible, as a rect. */
export function el(selector: string): Rect | null {
  for (const node of document.querySelectorAll<HTMLElement>(selector)) {
    const r = node.getBoundingClientRect();
    if (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight) return { x: r.left, y: r.top, w: r.width, h: r.height };
  }
  return null;
}

export function first(...candidates: (() => Rect | null)[]): Rect | null {
  for (const c of candidates) {
    const r = c();
    if (r) return r;
  }
  return null;
}

/** A floor tile's rect on screen. */
export function tileRect(game: Game, x: number, y: number): Rect | null {
  const canvas = document.getElementById('room');
  if (!canvas) return null;
  const c = canvas.getBoundingClientRect();
  const p = tileToScreen(game, x, y);
  const size = T * game.ui.camera.zoom;
  return { x: c.left + p.x, y: c.top + p.y, w: size, h: size };
}

/** The first rack matching `pick` (hottest first when `byHeat`), as a tile rect. */
export function rackRect(game: Game, pick: (e: Entity) => boolean = () => true, byHeat = false): Rect | null {
  const s = game.state;
  const racks = s.entities.filter((e) => e.slots && pick(e));
  if (byHeat) racks.sort((a, b) => (s.temps[b.y * s.roomCols + b.x] ?? 0) - (s.temps[a.y * s.roomCols + a.x] ?? 0));
  const rack = racks[0];
  return rack ? tileRect(game, rack.x, rack.y) : null;
}

/** Selects the first rack (optionally one matching `pick`) and opens the Info tab. */
export function selectRack(game: Game, pick: (e: Entity) => boolean = () => true): void {
  const rack = game.state.entities.find((e) => e.slots && pick(e));
  if (rack) game.ui.selectedId = rack.id;
  game.ui.tab = 'info';
  game.ui.buildKind = null;
}
