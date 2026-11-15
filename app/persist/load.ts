// Loading a slot (rebuild step 6.3, docs/ARCHITECTURE.md §2.5): the newest generation whose checksum and
// validation pass. A generation that fails is reported and left where it is, never deleted or
// repaired in place; the player may still export it.
import type { Game } from '../../core/index';
import { open, type OpenFailure, type SaveEnvelope } from './envelope';
import { newestFirst, type Generation, type SaveStore } from './store';

export type Candidate = Generation | 'last-chance';

export interface Skipped {
  gen: Candidate;
  savedAt: string;
  failure: OpenFailure;
}

export type LoadOutcome =
  | { ok: true; game: Game; envelope: SaveEnvelope; gen: Candidate; fixes: string[]; skipped: Skipped[] }
  /** none: nothing is stored for the slot. allFailed: something is, and none of it opens. */
  | { ok: false; reason: 'none' | 'allFailed'; skipped: Skipped[] };

const savedAtOf = (text: string): string => {
  try {
    const at = (JSON.parse(text) as { savedAt?: unknown }).savedAt;
    return typeof at === 'string' ? at : '';
  } catch {
    return '';
  }
};

/** `lastChance` is the text the pagehide write left in localStorage, if any (store-local.ts). */
export async function loadBest(store: SaveStore, slot: string, lastChance: string | null = null): Promise<LoadOutcome> {
  const refs = (await store.list()).filter((r) => r.slot === slot);
  const candidates: { gen: Candidate; savedAt: string; text: () => Promise<string | null> }[] = refs.map((r) => ({ gen: r.gen, savedAt: r.savedAt, text: () => store.load(slot, r.gen) }));
  if (lastChance !== null) candidates.push({ gen: 'last-chance', savedAt: savedAtOf(lastChance), text: () => Promise.resolve(lastChance) });
  candidates.sort(newestFirst);

  const skipped: Skipped[] = [];
  for (const c of candidates) {
    const text = await c.text();
    if (text === null) continue;
    const r = open(text);
    if (r.ok) return { ok: true, game: r.game, envelope: r.envelope, gen: c.gen, fixes: r.fixes, skipped };
    skipped.push({ gen: c.gen, savedAt: c.savedAt, failure: r });
  }
  return { ok: false, reason: skipped.length ? 'allFailed' : 'none', skipped };
}
