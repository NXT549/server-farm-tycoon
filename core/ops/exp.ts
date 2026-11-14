// Experience counters: incremented where the thing happens; they teach tech and meet era goals
// (decision RT1). Discovery itself runs in the stats step.
import type { ExpId } from '../../content/index';
import type { World } from '../types/index';

export function addExp(w: World, id: ExpId, amount: number): void {
  if (amount > 0) w.progress.exp[id] += amount;
}

/** For counters that record a peak (players online). */
export function notePeak(w: World, id: ExpId, value: number): void {
  if (value > w.progress.exp[id]) w.progress.exp[id] = value;
}
