// Rebuild step 5.2 (docs/ARCHITECTURE.md): the replay tool plays a recorded command log with no bot and
// lands on every digest of the golden trace. The log goes through JSON on the way, as a bug report would.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toLegacy } from '../../app/persist/legacy/adapter';
import { SCENARIOS, digestOf, traceFile, type Digest, type Scenario } from '../../tools/golden-record';
import { recordLog, type ReplayLog } from '../../tools/bot/record';
import { replay } from '../../tools/replay';

const TIMEOUT_MS = 900_000;
const read = (path: string): string => readFileSync(path, 'utf8').split('\r\n').join('\n');
const without = ({ hash: _hash, ...rest }: Digest): Omit<Digest, 'hash'> => rest;
const named = (name: string, seed: number): Scenario => {
  const sc = SCENARIOS.find((x) => x.name === name && x.seed === seed);
  if (!sc) throw new Error(`no scenario ${name} seed ${seed}`);
  return sc;
};

describe('replay tool', () => {
  for (const [name, seed] of [['bot-400d', 1], ['bot-rebirth', 1], ['bot-loans', 1], ['bot-noEnergy', 1], ['bot-location-metro', 1]] as const) {
    it(`replays ${name} seed ${seed} to the golden digests`, { timeout: TIMEOUT_MS }, () => {
      const sc = named(name, seed);
      const recorded = recordLog(sc.seed, { days: sc.days, runs: sc.runs ?? 1, rebirthAt: sc.rebirthAt ?? Infinity, location: sc.location ?? 'hometown', loans: sc.loans ?? false, noEnergy: sc.noEnergy ?? false });
      const file = JSON.parse(JSON.stringify(recorded)) as ReplayLog;
      const digests: Digest[] = [];
      const first = replay(file, (g, line) => digests.push(digestOf(toLegacy(g), line.run)));
      const want = (JSON.parse(read(traceFile(sc))) as { digests: Digest[] }).digests;
      expect(digests.length).toBe(want.length);
      for (let i = 0; i < want.length; i++) {
        const w = want[i];
        const d = digests[i];
        if (!w || !d) throw new Error('missing digest');
        expect(without(d), `digest ${i} (run ${w.run}, tick ${w.tick})`).toEqual(without(w));
      }
      // Replaying twice gives the same hashes: the log, not the process, is the game.
      expect(replay(file)).toEqual(first);
    });
  }
});
