// Founder's Calls answered by this company (decision FC1), and what lasting answers change.
// Ported from src/sim/story.ts; the calls themselves are ported with the events step (3.9).
import { BALANCE } from '../../content/index';
import type { World } from '../types/index';

/** The choice made on a call, or null if it was never answered. */
export function callAnswered(w: World, id: string): number | null {
  const choice = w.story.answers[id];
  return choice === undefined ? null : Number(choice);
}

/** The green pledge keeps every site cheaper for good. */
export function pledgeMult(w: World): number {
  return callAnswered(w, 'pledge') === 0 ? BALANCE.story.pledgeMult : 1;
}
