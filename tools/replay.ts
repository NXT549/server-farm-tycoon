// Replays a command log with no bot (rebuild step 5.2, docs/ARCHITECTURE.md Part 3): the same
// commands, in the same order, through apply() and tick(), printing a hash of the state at every day
// boundary. Two builds that print the same hashes played the same game; the first line that differs
// is the day a change started to matter.
//
//   npx tsx tools/replay.ts game.json            print "run day tick hash" per day
//   npx tsx tools/replay.ts game.json --last     print only the final line
//
// The log is what tools/bot/record.ts writes (see ReplayLog). Imports only the core.
import { readFileSync } from 'node:fs';
import { BALANCE } from '../content/index';
import { apply, createGame, hashState, tick, type Game } from '../core/index';
import type { ReplayLog } from './bot/record';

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
  const g = createGame(file.seed, undefined, { location: file.location });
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

function main(): void {
  const path = process.argv[2];
  if (!path) throw new Error('usage: tsx tools/replay.ts <log.json> [--last]');
  const file = JSON.parse(readFileSync(path, 'utf8')) as ReplayLog;
  if (file.version !== 1) throw new Error(`unknown log version ${String(file.version)}`);
  const lines = replay(file);
  const shown = process.argv.includes('--last') ? lines.slice(-1) : lines;
  for (const l of shown) console.log(`run ${l.run}  day ${(l.tick / BALANCE.time.ticksPerDay).toFixed(0).padStart(4)}  tick ${String(l.tick).padStart(8)}  ${l.hash}`);
}

if ((process.argv[1] ?? '').split(String.fromCharCode(92)).join('/').endsWith('tools/replay.ts')) main();
