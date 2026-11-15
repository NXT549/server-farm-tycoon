// Rebuild step 5.1 (docs/ARCHITECTURE.md): the balance bot ported onto the core plays the golden games
// the legacy bot recorded. At every day boundary (and at a sale, a founding and the end) the core's
// state, written back to the legacy shape, must give the recorded digest: same cash, same RNG streams,
// same ids. `hash` is left out: it hashes the fields the rebuild drops (toasts, hints), which the
// recording holds and the core does not. Everything else in the digest must be equal.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toLegacy } from '../../app/persist/legacy/adapter';
import type { Game } from '../../core/index';
import { BALANCE } from '../../src/balance';
import { SCENARIOS, digestOf, traceFile, type Digest, type Scenario } from '../../tools/golden-record';
import { runProfile } from '../../tools/bot/play';
import type { BotOptions } from '../../tools/bot/types';

const TIMEOUT_MS = 1_800_000;
const read = (path: string): string => readFileSync(path, 'utf8').split('\r\n').join('\n');
const without = ({ hash: _hash, ...rest }: Digest): Omit<Digest, 'hash'> => rest;

/** The digests the ported bot passes through, in the order the recorder takes them. */
export function botDigests(sc: Scenario): Digest[] {
  const out: Digest[] = [];
  let run = 1;
  let last: Game | null = null;
  let lastDigestTick = -1;
  const digest = (g: Game): void => {
    out.push(digestOf(toLegacy(g), run));
    lastDigestTick = g.world.tick;
  };
  const opts: BotOptions = {
    days: sc.days,
    runs: sc.runs ?? 1,
    rebirthAt: sc.rebirthAt ?? Infinity,
    location: sc.location ?? 'hometown',
    loans: sc.loans ?? false,
    noEnergy: sc.noEnergy ?? false,
    watch: {
      tick(g) {
        last = g;
        if (g.world.tick % BALANCE.time.ticksPerDay === 0) digest(g);
      },
      sold(g) {
        digest(g);
      },
      founded(g) {
        run += 1;
        lastDigestTick = -1;
        digest(g);
      },
    },
  };
  runProfile(sc.seed, opts);
  if (last && (last as Game).world.tick !== lastDigestTick) digest(last);
  return out;
}

describe('the bot on the core reproduces the golden traces', () => {
  for (const sc of SCENARIOS.filter((x) => x.kind === 'bot')) {
    it(`${sc.name} seed ${sc.seed}`, { timeout: TIMEOUT_MS }, () => {
      const recorded = (JSON.parse(read(traceFile(sc))) as { digests: Digest[] }).digests;
      const got = botDigests(sc);
      expect(got.length).toBe(recorded.length);
      for (let i = 0; i < recorded.length; i++) {
        const want = recorded[i];
        const have = got[i];
        if (!want || !have) throw new Error('missing digest');
        expect(without(have), `digest ${i} (run ${want.run}, tick ${want.tick})`).toEqual(without(want));
      }
    });
  }
});
