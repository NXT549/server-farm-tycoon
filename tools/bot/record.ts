// Records what the bot does as a command log (rebuild step 5.2): every command the core accepted and
// how many ticks passed between them. tools/replay.ts plays such a log back with no bot, so a log is
// the whole game: same seed + same log = same game (DESIGN §1, hard rule 2).
import type { LocationId } from '../../content/index';
import type { Command } from '../../core/index';
import { runProfile } from './play';
import type { BotOptions } from './types';

/** A number n is "n ticks played"; an object is a command the core accepted. */
export type LogEntry = number | Command;

export interface ReplayLog {
  version: 1;
  seed: number;
  location: LocationId;
  log: LogEntry[];
}

/** Plays a profile with the bot and returns what it did. */
export function recordLog(seed: number, opts: BotOptions): ReplayLog {
  const log: LogEntry[] = [];
  runProfile(seed, {
    ...opts,
    watch: {
      ...opts.watch,
      command(c, g) {
        log.push(c);
        opts.watch?.command?.(c, g);
      },
      // A swap whose second half failed: the bot restored the state, so those commands never happened.
      rolledBack(n) {
        log.length -= n;
        opts.watch?.rolledBack?.(n);
      },
      tick(g) {
        const tail = log[log.length - 1];
        if (typeof tail === 'number') log[log.length - 1] = tail + 1;
        else log.push(1);
        opts.watch?.tick?.(g);
      },
    },
  });
  return { version: 1, seed, location: opts.location ?? 'hometown', log };
}
