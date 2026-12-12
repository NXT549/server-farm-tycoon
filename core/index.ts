// core/: the pure simulation. Commands in, typed events out; no DOM, no Node, no text
// (docs/ARCHITECTURE.md §2.5). It may import only core/ and content/; core/tsconfig.json and the
// lint rules enforce it. This file is the public API: the app, the bot and tests import from here.
import { clone } from './clone';
import type { Game } from './types/index';

export { apply, check, stopped, type ApplyResult, type CommandDef } from './commands/registry';
export { createGame, freshAutomation, freshResearch, newProfile, newWorld, staffStream, type NewWorldOptions } from './create';
export { clusterOf, derive, entityAt, verifyDerived, type Cluster, type Derived, type PlacedServer } from './derived/index';
export { computeMods, effectiveEra, eraDef, type Mods } from './derived/mods';
export { hashState } from './hash';
export { replay, type DayHash, type LogEntry, type ReplayLog, type ReplayLogV1, type ReplayLogV2, type ReplayStart } from './replay';
export { PIPELINE, runTicks, tick, type System, type TickCtx } from './pipeline';
export type * from './types/index';

/** An independent copy (save, undo, tests). The core itself never copies: it mutates the game it owns. */
export function snapshot(g: Game): Game {
  return clone(g);
}
