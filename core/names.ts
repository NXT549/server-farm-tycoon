// Generated names. They are drawn with the seeded RNG and stored in the World, so the number and
// order of draws here is part of "same seed, same game" (ported from src/entities.ts).
import { BALANCE, NAMES, type ClientType } from '../content/index';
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

/** A stable pick from a list by the company's seed, without touching any RNG stream. */
export function bySeed<T>(list: readonly T[], seed: number, salt: number): T {
  const i = (Math.imul(seed ^ salt, NAMES.SEED_PICK.hash) >>> 0) % list.length;
  const item = list[i];
  if (item === undefined) throw new Error('empty list');
  return item;
}
