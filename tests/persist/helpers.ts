// Shared by the persistence tests: real mid-game states from the bot, and a small seeded random source.
import { hashState, snapshot, type Game } from '../../core/index';
import { runProfile } from '../../tools/bot/play';

/** A copy of the bot's game every `every` days (copies; nothing aliases the live game). */
export function botStates(seed: number, days: number, every: number, extra: { location?: 'hometown' | 'nordic' | 'desert' | 'metro'; loans?: boolean } = {}): Game[] {
  const out: Game[] = [];
  let day = 0;
  runProfile(seed, {
    days,
    runs: 1,
    rebirthAt: Infinity,
    ...extra,
    trace: (g) => {
      day += 1;
      if (day % every === 0) out.push(snapshot(g));
    },
  });
  return out;
}

export { hashState };

/** mulberry32: a seeded generator for the fuzz tests, so a failure reproduces. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
