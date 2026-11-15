// Shared by the command parity tests (rebuild Phase 4). Two sources of cases:
//  - replayGolden: every action the bot took in a recorded golden game, with the state before it and
//    the legacy result (accepted or refused), in the order it was played;
//  - sampleDays: daily states of a few bot runs, for actions the bot never takes or rarely refuses.
// checkCommand runs the core command on the same state and holds it to the legacy outcome.
import { readFileSync } from 'node:fs';
import { expect } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { apply, hashState, verifyDerived, type ApplyResult, type Command, type Game, type Reason } from '../../core/index';
import * as actions from '../../src/actions';
import { foundStudio } from '../../src/sim/studio';
import { tick } from '../../src/sim/tick';
import { createInitialState, type GameState, type Speed } from '../../src/state';
import { SCENARIOS, logFile, type LogEntry, type Scenario } from '../../tools/golden-record';
import { botDays, withoutDropped } from './helpers';

type Action = (s: GameState, ...args: unknown[]) => actions.ActionResult;
const TABLE = actions as unknown as Record<string, Action>;

/** The golden games, by `${name}-s${seed}`. */
export const GOLDEN = Object.fromEntries(SCENARIOS.map((sc) => [`${sc.name}-s${sc.seed}`, sc])) as Record<string, Scenario>;

/**
 * Replays a golden game through the legacy actions and tick(). For every logged action whose name is
 * in `names` (all when omitted) calls visit with the state before it and what the legacy action
 * returned on it. Refused actions are visited too: the log records them.
 */
export function replayGolden(sc: Scenario, visit: (name: string, args: unknown[], before: GameState, result: actions.ActionResult) => void, names?: ReadonlySet<string>): void {
  const log = JSON.parse(readFileSync(logFile(sc), 'utf8')) as LogEntry[];
  let s = foundStudio(createInitialState(sc.seed, undefined, [], sc.location ?? 'hometown'));
  for (const entry of log) {
    if (typeof entry === 'number') {
      for (let i = 0; i < entry; i++) s = tick(s).state;
      continue;
    }
    const [name, rawArgs] = entry;
    if (name === '~') {
      const patch = rawArgs as { speed: Speed; keepPlaying: boolean };
      s = { ...s, speed: patch.speed, flags: { ...s.flags, keepPlaying: patch.keepPlaying } };
      continue;
    }
    const fn = TABLE[name];
    if (!fn) throw new Error(`unknown action ${name}`);
    const args = rawArgs as unknown[];
    const result = fn(s, ...args);
    if (!names || names.has(name)) visit(name, args, s, result);
    if (result.ok) s = result.state;
  }
}

const daysCache = new Map<string, GameState[]>();

/**
 * Daily states (every `every`th day) of four bot runs: Hometown seed 1 for 420 days (all six eras),
 * the Desert seed 3, a borrowing Metro seed 5, and a three-company rebirth loop on seed 2.
 * Cached per test file.
 */
export function sampleDays(every = 1): GameState[] {
  const key = String(every);
  const cached = daysCache.get(key);
  if (cached) return cached;
  const all = [
    ...botDays(1, { days: 420 }),
    ...botDays(3, { days: 300, location: 'desert' }),
    ...botDays(5, { days: 240, location: 'metro', loans: true }),
    ...botDays(2, { days: 500, runs: 3, rebirthAt: 300_000 }),
  ].filter((_, i) => i % every === 0);
  daysCache.set(key, all);
  return all;
}

export interface Checked {
  /** The core's result. */
  result: ApplyResult;
  /** The game after the core command (unchanged when refused). */
  game: Game;
}

/**
 * Applies `command` to the legacy state `before` converted, and holds it to the legacy outcome:
 * accepted → the same state after (bar the fields the rebuild drops) and a sound Derived cache;
 * refused → refused too, and the game untouched. Returns the core's result for the caller to check
 * events and reason codes.
 */
export function checkCommand(before: GameState, legacy: actions.ActionResult, command: Command, at: string): Checked {
  const game = fromLegacy(before);
  const hashBefore = hashState(game);
  const result = apply(game, command);
  if (legacy.ok) {
    expect(result.ok ? null : result.reason, `${at}: the core refused what the legacy accepted`).toBeNull();
    expect(toLegacy(game), at).toEqual(withoutDropped(legacy.state));
    expect(verifyDerived(game), `${at}: Derived is stale (a missing touchLayout/touchTopology/touchMods)`).toEqual([]);
  } else {
    expect(result.ok, `${at}: the core accepted what the legacy refused ("${legacy.reason}")`).toBe(false);
    expect(hashState(game), `${at}: a refused command changed the game`).toBe(hashBefore);
  }
  return { result, game };
}

/** The reason of a refused result (throws if it was accepted). */
export function reasonOf(r: ApplyResult): Reason {
  if (r.ok) throw new Error('expected a refusal');
  return r.reason;
}
