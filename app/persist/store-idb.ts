// The IndexedDB save store (rebuild step 6.3): database `sft`, version 1, object store `saves` keyed
// `${slot}:${generation}` and object store `kv` for settings. The factory is a parameter so tests can
// give it a fake one.
import { serialise, type SaveEnvelope } from './envelope';
import { GENERATIONS, keyOf, newestFirst, type Generation, type SaveRef, type SaveStore } from './store';

export const DB_NAME = 'sft';
export const DB_VERSION = 1;
const SAVES = 'saves';
const KV = 'kv';

interface Row extends SaveRef {
  key: string;
  text: string;
}

const done = <T>(req: IDBRequest<T>): Promise<T> =>
  new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed'));
  });

/** Resolves when the transaction has committed, which is when a write is really on disk. */
const committed = (tx: IDBTransaction): Promise<void> =>
  new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error ?? new Error('IndexedDB transaction aborted'));
  });

export class IdbSaveStore implements SaveStore {
  private db: Promise<IDBDatabase> | null = null;

  constructor(private readonly factory: IDBFactory) {}

  private open(): Promise<IDBDatabase> {
    this.db ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = this.factory.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SAVES)) db.createObjectStore(SAVES, { keyPath: 'key' });
        if (!db.objectStoreNames.contains(KV)) db.createObjectStore(KV);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB could not open'));
      req.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'));
    });
    // A failed open is not cached: the next call tries again.
    this.db.catch(() => {
      this.db = null;
    });
    return this.db;
  }

  async list(): Promise<SaveRef[]> {
    const db = await this.open();
    const rows = await done<Row[]>(db.transaction(SAVES).objectStore(SAVES).getAll());
    return rows.map(({ key: _key, text: _text, ...ref }) => ref).sort(newestFirst);
  }

  async load(slot: string, gen: Generation): Promise<string | null> {
    const db = await this.open();
    const row = await done<Row | undefined>(db.transaction(SAVES).objectStore(SAVES).get(keyOf(slot, gen)));
    return row?.text ?? null;
  }

  async save(slot: string, env: SaveEnvelope, gen: Generation): Promise<void> {
    const db = await this.open();
    const text = serialise(env);
    const row: Row = { key: keyOf(slot, gen), slot, gen, savedAt: env.savedAt, name: env.name, summary: env.summary, bytes: text.length, text };
    const tx = db.transaction(SAVES, 'readwrite');
    tx.objectStore(SAVES).put(row);
    await committed(tx);
  }

  async remove(slot: string, gen?: Generation): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(SAVES, 'readwrite');
    const store = tx.objectStore(SAVES);
    for (const g of gen ? [gen] : GENERATIONS) store.delete(keyOf(slot, g));
    await committed(tx);
  }

  async kvGet(key: string): Promise<unknown> {
    const db = await this.open();
    return done(db.transaction(KV).objectStore(KV).get(key));
  }

  async kvSet(key: string, value: unknown): Promise<void> {
    const db = await this.open();
    const tx = db.transaction(KV, 'readwrite');
    tx.objectStore(KV).put(value, key);
    await committed(tx);
  }

  close(): void {
    void this.db?.then((db) => db.close());
    this.db = null;
  }
}
