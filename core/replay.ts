// Replay (rebuild steps 5.2 and 7.4, docs/ARCHITECTURE.md Part 3): a command log plays back through
// apply() and tick() with no bot and no UI, and the state hash at every day boundary says whether two
// builds played the same game. It lives in core/ because it is pure and the app's bug report uses the
// same format as tools/replay.ts.
import { BALANCE, type LocationId } from '../content/index';
import { apply } from './commands/registry';
import { clone } from './clone';
import { createGame } from './create';
import { hashState } from './hash';
import { tick } from './pipeline';
import type { Command, Game } from './types/index';

/** A number n is "n ticks played"; an object is a command the core accepted. */
export type LogEntry = number | Command;

/** Version 1: a new game from a seed (what the bot records). */
export interface ReplayLogV1 {
  version: 1;
  seed: number;
  location: LocationId;
  log: LogEntry[];
}

/** The state a version-2 log starts from: what a save's payload holds. */
export interface ReplayStart {
  profile: Game['profile'];
  world: Game['world'];
}

/** The version number of a log that starts from a given state (a bug report). */
export const REPLAY_FROM_STATE = 2;

/** Version 2: from a given state (the app's bug report: the store's base snapshot, then its log). */
export interface ReplayLogV2 {
  version: typeof REPLAY_FROM_STATE;
  start: ReplayStart;
  log: LogEntry[];
}

export type ReplayLog = ReplayLogV1 | ReplayLogV2;

/** One line of a replay: where the game was and the hash of its whole state. */
export interface DayHash {
  /** 1 for the first company of the log. */
  run: number;
  tick: number;
  hash: string;
}

/**
 * Plays `file` and calls `visit` at every day boundary, at a sale, at a founding and at the end, the
 * same moments a golden trace takes a digest. Returns the hashes it visited.
 */
export function replay(file: ReplayLog, visit?: (g: Game, line: DayHash) => void): DayHash[] {
  const g: Game = file.version === 1 ? createGame(file.seed, undefined, { location: file.location }) : clone({ profile: file.start.profile, world: file.start.world });
  const out: DayHash[] = [];
  let run = 1;
  let lastTick = -1;
  const note = (): void => {
    const line = { run, tick: g.world.tick, hash: hashState(g) };
    out.push(line);
    lastTick = line.tick;
    visit?.(g, line);
  };
  for (const entry of file.log) {
    if (typeof entry === 'number') {
      for (let i = 0; i < entry; i++) {
        tick(g);
        if (g.world.tick % BALANCE.time.ticksPerDay === 0) note();
      }
      continue;
    }
    const r = apply(g, entry);
    if (!r.ok) throw new Error(`${entry.t} refused at tick ${g.world.tick}: ${JSON.stringify(r.reason)}`);
    if (entry.t === 'company.sell') note();
    if (entry.t === 'company.found') {
      run += 1;
      note();
    }
  }
  if (g.world.tick !== lastTick) note();
  return out;
}
