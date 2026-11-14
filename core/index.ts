// core/: the pure simulation. Commands in, typed events out; no DOM, no Node, no text
// (docs/ARCHITECTURE.md §2.5). It may import only core/ and content/; core/tsconfig.json and the
// lint rules enforce it. apply, check, tick, snapshot and hashState land in rebuild step 2.4.
export { createGame, newProfile, newWorld, type NewWorldOptions } from './create';
export { computeMods, effectiveEra, eraDef, type Mods } from './derived/mods';
export type * from './types/index';
