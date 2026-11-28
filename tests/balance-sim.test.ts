import { describe, expect, it } from 'vitest';
import { deserialize } from '../src/save';
import { createInitialState } from '../src/state';
import { runProfile, runSeed } from '../tools/balance-sim';

describe('balance sim (spec §13)', () => {
  it('runs headless and is deterministic per seed', () => {
    const a = runSeed(3, 40);
    const b = runSeed(3, 40);
    expect(a).toEqual(b);
    expect(a.firstServed).toBeDefined();
    expect(a.gross).toBeGreaterThan(0);
    expect(runSeed(4, 40)).not.toEqual(a);
  }, 60_000); // three 40-day runs: under a second alone, 7 s beside the CPU-heavy parity tests (M84)
});

describe('balance sim v0.9 studio (DESIGN §23.5 M44)', () => {
  it('runs the studio alongside contracts and lives through DDoS attacks', () => {
    // v2.1 (B15): 110 days, not 100. A second game waits for the Data Hall (~day 92), and the MMO's
    // expansions now come first while the next era wants more players, so it ships just after day 100.
    const r = runSeed(1, 110);
    expect(r.firstRelease).toBeDefined();
    expect(r.games).toBeGreaterThanOrEqual(2);
    expect(r.gamesGross).toBeGreaterThan(0);
    expect(r.gamesGross).toBeLessThan(r.gross); // contracts still pay too
    expect(r.dlcs + r.updates).toBeGreaterThan(0);
    expect(r.fans).toBeGreaterThan(0);
    expect(r.events).toBeGreaterThan(0); // v1.0 live events (DESIGN §24.4)
    expect(r.eventSpend).toBeGreaterThan(0);
    expect(r.ddosAttacks).toBeGreaterThan(0);
    expect(r.ddosRepelled).toBeLessThanOrEqual(r.ddosAttacks);
    expect(r.bankruptAt).toBeUndefined();
  }, 60_000);

  it('keeps a running-costs reserve, so it builds Firewalls and repels attacks (B12)', () => {
    const r = runSeed(2, 160);
    expect(r.ddosAttacks).toBeGreaterThan(0);
    expect(r.ddosRepelled).toBeGreaterThan(0);
    expect(r.bankruptAt).toBeUndefined();
  }, 60_000);
});

describe('balance sim with rebirth (DESIGN §13.10, §13.11 M13)', () => {
  // Sell as soon as selling opens (Tier 4, ~day 120-170) to keep the test quick; the last company
  // plays every day, so `days` bounds the run time. v1.0 (M47): 200 days, as holiday build-ups put
  // seed 3's Tier 4 at day 170. v2.0 (M50): 300 days, eras reach the Network (era 4) around day 230.
  const opts = { days: 300, runs: 3, rebirthAt: 0 };
  const BOT_TIMEOUT_MS = 180_000; // whole bot runs: seconds each, much slower beside the CPU-heavy parity tests (tests/parity)

  it('is deterministic per seed with --runs 3', () => {
    const a = runProfile(2, opts);
    expect(a).toHaveLength(3);
    expect(runProfile(2, opts)).toEqual(a);
    expect(a[0]!.soldAt).toBeDefined();
    expect(a[0]!.points).toBeGreaterThan(0);
  }, BOT_TIMEOUT_MS);

  it('run 2 reaches the Network (era 4) faster than run 1, over five seeds', () => {
    // v2.0: one seed can lose a few hours to a bad launch; the skills still pay on average.
    let first = 0;
    let second = 0;
    for (const seed of [1, 2, 3, 4, 5]) {
      const [r1, r2] = runProfile(seed, { ...opts, runs: 2 });
      const t1 = r1!.tierAt[2];
      const t2 = r2!.tierAt[2];
      expect(t1, `seed ${seed} run 1`).toBeDefined();
      expect(t2, `seed ${seed} run 2`).toBeDefined();
      first += t1!;
      second += t2!;
    }
    expect(second).toBeLessThan(first);
  }, 3 * BOT_TIMEOUT_MS); // ten whole companies
});

// The "Getting started" hints and v0.2 tips were retired in M51 (RT3); their save flags stay.
describe('v0.2 tips save flag (DESIGN §13.8)', () => {
  it('older v2 saves without the field still load', () => {
    const raw = structuredClone(createInitialState(5)) as unknown as { flags: Record<string, unknown> };
    delete raw.flags.tipsDismissed;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok && r.state.flags.tipsDismissed).toEqual([]);
  });
});
