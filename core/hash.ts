// A fingerprint of the whole game: same seed + same commands = same hash (docs/ARCHITECTURE.md §2.1,
// principle 2). FNV-1a 32 over a canonical walk of the Profile and the World: object keys are visited
// in sorted order, so two games that are equal hash equal however they were built or loaded.
// world.rev is skipped: it says what to recompute, not what the game is.
import type { Game } from './types/index';

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function mix(h: number, text: string): number {
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return h;
}

function walk(h: number, value: unknown, skip: string | null): number {
  if (value === null || value === undefined) return mix(h, 'n');
  if (typeof value === 'number') return mix(h, `#${Object.is(value, -0) ? 0 : value};`);
  if (typeof value === 'string') return mix(h, `"${value.length}:${value}`);
  if (typeof value === 'boolean') return mix(h, value ? 't' : 'f');
  if (Array.isArray(value)) {
    h = mix(h, `[${value.length}`);
    for (const item of value) h = walk(h, item, null);
    return h;
  }
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>;
    h = mix(h, '{');
    for (const key of Object.keys(record).sort()) {
      // An absent key and a key holding undefined are the same game (JSON drops the latter).
      if (key === skip || record[key] === undefined) continue;
      h = walk(mix(h, `${key}=`), record[key], null);
    }
    return mix(h, '}');
  }
  throw new Error(`Unhashable ${typeof value} in the game state`);
}

/** 8 hex characters. */
export function hashState(g: Game): string {
  let h = walk(FNV_OFFSET, g.profile, null);
  h = walk(h, g.world, 'rev');
  return (h >>> 0).toString(16).padStart(8, '0');
}
