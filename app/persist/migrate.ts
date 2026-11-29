// Schema migrations for the envelope (rebuild step 6.1, docs/ARCHITECTURE.md §2.5). A save written at
// schema n is brought to the current one by migrations[n], migrations[n + 1], … Each takes the
// payload (`{ profile, world }`, unvalidated) and returns the next schema's. Schema 13 is the first;
// saves older than the envelope are v1–v12 legacy states and go through persist/legacy instead.
import { freshResearch, staffStream } from '../../core/index';

/** The first schema the envelope was written at; legacy saves come before it. */
export const FIRST_SCHEMA = 13;
/** 14: Research (M94, DESIGN §27.8.2). 15: tune-ups (M95, §27.8.3). 16: projects on the globe (M96, §27.8.4). */
export const SCHEMA = 16;

export type Migration = (payload: unknown) => unknown;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * 13 → 14, Research: a company saved before it starts Research as a new company does (you on the Hardware
 * queue, no staff, every queue idle), with the staff stream seeded from the company's own seed. A payload too
 * broken to read is passed on as it is, for reconcile to name what is wrong.
 */
function addResearch(payload: unknown): unknown {
  if (!isObject(payload) || !isObject(payload.world)) return payload;
  const world = payload.world;
  const rng = isObject(world.rng) ? world.rng : {};
  const seed = typeof world.seed === 'number' ? world.seed : 0;
  return {
    ...payload,
    world: { ...world, research: world.research ?? freshResearch(), rng: { ...rng, staff: rng.staff ?? staffStream(seed) } },
  };
}

/**
 * 14 → 15, tune-ups: a holder's `tuned` is optional (a holder with no tune-up running has none), so every
 * schema-14 save is already a schema-15 one. The number moves so a save says which shape it holds.
 */
const addTuneUps: Migration = (payload) => payload;

/** 15 → 16, projects on the globe: a company saved before them has built none and is building none. */
function addProjects(payload: unknown): unknown {
  if (!isObject(payload) || !isObject(payload.world)) return payload;
  return { ...payload, world: { ...payload.world, infra: payload.world.infra ?? { built: [], building: null } } };
}

/** Keyed by the schema a migration reads: migrations[13] turns a schema-13 payload into schema 14. */
export const MIGRATIONS: Record<number, Migration> = { 13: addResearch, 14: addTuneUps, 15: addProjects };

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
