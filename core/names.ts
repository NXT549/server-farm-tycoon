// Generated names. They are drawn with the seeded RNG and stored in the World, so the number and
// order of draws here is part of "same seed, same game" (ported from src/entities.ts).
import { BALANCE, NAMES, type ClientType, type Genre } from '../content/index';
import { rngNext, rngPick, type RngState } from './rng';

/** e.g. "Redland Bay Plumbing", "PixelForge Studios", "Nimbus Labs". Three or four draws. */
export function generateClientName(rng: RngState, type: ClientType = 'web'): string {
  const style = rngNext(rng);
  const business = rngPick(rng, type === 'web' ? NAMES.BUSINESSES : NAMES.TYPE_BUSINESSES[type]);
  const N = BALANCE.names;
  if (style < N.placeShare) return `${rngPick(rng, NAMES.PLACES)} ${business}`;
  if (style < N.placeShare + N.prefixShare) return `${rngPick(rng, NAMES.PREFIXES)}${rngPick(rng, NAMES.SUFFIXES)} ${business}`;
  return `${rngPick(rng, NAMES.SOLO)} ${business}`;
}

/** e.g. "Neon Rally" or "Ember Chronicles". Two draws. */
export function generateGameTitle(rng: RngState, genre: Genre): string {
  return `${rngPick(rng, NAMES.TITLE_A[genre])} ${rngPick(rng, NAMES.TITLE_B[genre])}`;
}

/** "Neon Rally" → "Neon Rally 2", "Neon Rally 2" → "Neon Rally 3". */
export function sequelTitle(title: string): string {
  const m = /^(.*) (\d+)$/.exec(title);
  return m ? `${m[1]} ${Number(m[2]) + 1}` : `${title} 2`;
}

/** A DLC subtitle, e.g. "Season Two". One draw. */
export function dlcName(rng: RngState): string {
  return rngPick(rng, NAMES.DLC_NAMES);
}

/** A stable pick from a list by the company's seed, without touching any RNG stream. */
export function bySeed<T>(list: readonly T[], seed: number, salt: number): T {
  const i = (Math.imul(seed ^ salt, NAMES.SEED_PICK.hash) >>> 0) % list.length;
  const item = list[i];
  if (item === undefined) throw new Error('empty list');
  return item;
}
