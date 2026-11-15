// Schema migrations for the envelope (rebuild step 6.1, docs/ARCHITECTURE.md §2.5). A save written at
// schema n is brought to the current one by migrations[n], migrations[n + 1], … Each takes the
// payload (`{ profile, world }`, unvalidated) and returns the next schema's. Schema 13 is the first;
// saves older than the envelope are v1–v12 legacy states and go through persist/legacy instead.
/** The first schema the envelope was written at; legacy saves come before it. */
export const FIRST_SCHEMA = 13;
export const SCHEMA = 13;

export type Migration = (payload: unknown) => unknown;

/** Keyed by the schema a migration reads: migrations[13] turns a schema-13 payload into schema 14. */
export const MIGRATIONS: Record<number, Migration> = {};

/** Runs the chain from `from` to `to`. Throws when a step is missing (a build bug, not a bad save). */
export function migrate(payload: unknown, from: number, to: number = SCHEMA, table: Record<number, Migration> = MIGRATIONS): unknown {
  let at = payload;
  for (let n = from; n < to; n++) {
    const step = table[n];
    if (!step) throw new Error(`no migration from schema ${n}`);
    at = step(at);
  }
  return at;
}
