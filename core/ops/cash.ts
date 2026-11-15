// Money in. Earnings raise cash and lifetime earnings together (decision W2); spending only lowers cash.
import type { World } from '../types/index';

export function earn(w: World, amount: number): void {
  w.cash += amount;
  w.lifetimeEarnings += amount;
}
