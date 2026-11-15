// The save store contract (rebuild step 6.3, docs/ARCHITECTURE.md §2.5). Two implementations:
// IndexedDB (store-idb.ts, the real one) and localStorage (store-local.ts, the fallback when
// IndexedDB is blocked, and the pagehide last-chance copy). Both keep the envelope as its JSON text, so
// a save is checked only when it is opened (envelope.open), never when it is listed.
import type { SaveEnvelope, SaveSummary } from './envelope';

/** `auto-0…auto-2` rotate; `manual` is the one the player makes. */
export const GENERATIONS = ['auto-0', 'auto-1', 'auto-2', 'manual'] as const;
export type Generation = (typeof GENERATIONS)[number];
export const AUTO_GENERATIONS = ['auto-0', 'auto-1', 'auto-2'] as const;

/** What the slot list shows, read without parsing the payload. */
export interface SaveRef {
  slot: string;
  gen: Generation;
  /** ISO time the envelope says it was written. */
  savedAt: string;
  name: string;
  summary: SaveSummary;
  bytes: number;
}

export interface SaveStore {
  /** Every generation of every slot, newest first. */
  list(): Promise<SaveRef[]>;
  /** The envelope's JSON text, or null when there is none. */
  load(slot: string, gen: Generation): Promise<string | null>;
  /** Rejects when the write failed (quota, blocked storage): the caller must not pretend it saved. */
  save(slot: string, env: SaveEnvelope, gen: Generation): Promise<void>;
  /** One generation, or every generation of the slot. */
  remove(slot: string, gen?: Generation): Promise<void>;
  /** `settings` and `lastSlot` live here. */
  kvGet(key: string): Promise<unknown>;
  kvSet(key: string, value: unknown): Promise<void>;
}

export const keyOf = (slot: string, gen: Generation): string => `${slot}:${gen}`;

/** Newest first; ties keep their order. */
export const newestFirst = (a: Pick<SaveRef, 'savedAt'>, b: Pick<SaveRef, 'savedAt'>): number => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0);
