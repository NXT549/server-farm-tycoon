// The localStorage save store (rebuild step 6.3): the fallback when IndexedDB is blocked (some private
// windows), and the home of the pagehide last-chance copy, which has to be written synchronously because
// IndexedDB may not flush while a page unloads. Also where the v1.0 save lives (LEGACY_SAVE_KEY), which
// the shell reads once and leaves in place.
import { serialise, type SaveEnvelope } from './envelope';
import { keyOf, newestFirst, GENERATIONS, type Generation, type SaveRef, type SaveStore } from './store';

/** The part of Storage the stores use, so a test can pass a plain object. */
export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const SAVE = 'sft.save:';
const META = 'sft.meta:';
const KV = 'sft.kv:';
const LAST = 'sft.last:';

const keysOf = (s: StorageLike, prefix: string): string[] => {
  const out: string[] = [];
  for (let i = 0; i < s.length; i++) {
    const k = s.key(i);
    if (k?.startsWith(prefix)) out.push(k);
  }
  return out;
};

export class LocalSaveStore implements SaveStore {
  constructor(private readonly storage: StorageLike) {}

  list(): Promise<SaveRef[]> {
    const refs: SaveRef[] = [];
    for (const k of keysOf(this.storage, META)) {
      try {
        refs.push(JSON.parse(this.storage.getItem(k) ?? '') as SaveRef);
      } catch {
        // A meta row nobody can read is not a save.
      }
    }
    return Promise.resolve(refs.sort(newestFirst));
  }

  load(slot: string, gen: Generation): Promise<string | null> {
    return Promise.resolve(this.storage.getItem(SAVE + keyOf(slot, gen)));
  }

  save(slot: string, env: SaveEnvelope, gen: Generation): Promise<void> {
    try {
      const text = serialise(env);
      const ref: SaveRef = { slot, gen, savedAt: env.savedAt, name: env.name, summary: env.summary, bytes: text.length };
      // The save first: if it fails (quota) the old meta still describes the old save.
      this.storage.setItem(SAVE + keyOf(slot, gen), text);
      this.storage.setItem(META + keyOf(slot, gen), JSON.stringify(ref));
      return Promise.resolve();
    } catch (e) {
      return Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
  }

  remove(slot: string, gen?: Generation): Promise<void> {
    for (const g of gen ? [gen] : GENERATIONS) {
      this.storage.removeItem(SAVE + keyOf(slot, g));
      this.storage.removeItem(META + keyOf(slot, g));
    }
    return Promise.resolve();
  }

  kvGet(key: string): Promise<unknown> {
    const raw = this.storage.getItem(KV + key);
    try {
      return Promise.resolve(raw === null ? undefined : (JSON.parse(raw) as unknown));
    } catch {
      return Promise.resolve(undefined);
    }
  }

  kvSet(key: string, value: unknown): Promise<void> {
    try {
      this.storage.setItem(KV + key, JSON.stringify(value));
      return Promise.resolve();
    } catch (e) {
      return Promise.reject(e instanceof Error ? e : new Error(String(e)));
    }
  }
}

/** The envelope text written as the page goes away. Synchronous; false when storage refused it. */
export function writeLastChance(storage: StorageLike, slot: string, text: string): boolean {
  try {
    storage.setItem(LAST + slot, text);
    return true;
  } catch {
    return false;
  }
}

export function readLastChance(storage: StorageLike, slot: string): string | null {
  try {
    return storage.getItem(LAST + slot);
  } catch {
    return null;
  }
}

export function clearLastChance(storage: StorageLike, slot: string): void {
  try {
    storage.removeItem(LAST + slot);
  } catch {
    // nothing to clear
  }
}
