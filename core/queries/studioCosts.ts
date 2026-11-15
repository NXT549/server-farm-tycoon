// What the studio's commands cost (decisions GS2–GS3): a new game's budget and a DLC's or update's
// work and budget. Read by the commands and, later, by the Studio tab. Ported from src/actions.ts
// (projectCost, contentSpec).
import { BALANCE, type GameSize } from '../../content/index';
import type { LiveGame } from '../types/index';

/** The content a live game can get: a paid DLC or a free update. */
export type ContentKind = 'dlc' | 'update';

/** What starting a game of `size` costs (Bulk Purchasing doesn't apply: it's the dev budget). */
export function projectCost(size: GameSize): number {
  return BALANCE.studio.sizes[size].cost;
}

/** What a DLC or update for `game` needs: work and budget as shares of its size. */
export function contentSpec(game: Pick<LiveGame, 'size'>, kind: ContentKind): { need: number; cost: number } {
  const size = BALANCE.studio.sizes[game.size];
  const frac = BALANCE.studio[kind];
  return { need: Math.round(size.work * frac.workFrac), cost: Math.round(size.cost * frac.costFrac) };
}
