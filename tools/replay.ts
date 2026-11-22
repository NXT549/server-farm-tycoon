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
import { replay, type ReplayLog } from '../core/index';

export { replay, type DayHash } from '../core/index';

function main(): void {
  const path = process.argv[2];
  if (!path) throw new Error('usage: tsx tools/replay.ts <log.json> [--last]');
  const file = JSON.parse(readFileSync(path, 'utf8')) as ReplayLog;
  if (file.version !== 1 && file.version !== 2) throw new Error(`unknown log version ${String((file as { version: unknown }).version)}`);
  const lines = replay(file);
  const shown = process.argv.includes('--last') ? lines.slice(-1) : lines;
  for (const l of shown) console.log(`run ${l.run}  day ${(l.tick / BALANCE.time.ticksPerDay).toFixed(0).padStart(4)}  tick ${String(l.tick).padStart(8)}  ${l.hash}`);
}

if ((process.argv[1] ?? '').split(String.fromCharCode(92)).join('/').endsWith('tools/replay.ts')) main();
