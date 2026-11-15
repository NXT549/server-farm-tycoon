import { describe, expect, it } from 'vitest';
import { dismissHints, dismissTip, foundCompany, sellCompany } from '../src/actions';
import { deserialize } from '../src/save';
import { createInitialState, type GameState } from '../src/state';
import { runProfile, runSeed } from '../tools/balance-sim';
import { stateWith } from './helpers';

describe('balance sim (spec §13)', () => {
  it('runs headless and is deterministic per seed', () => {
    const a = runSeed(3, 40);
    const b = runSeed(3, 40);
    expect(a).toEqual(b);
    expect(a.firstServed).toBeDefined();
    expect(a.gross).toBeGreaterThan(0);
    expect(runSeed(4, 40)).not.toEqual(a);
  });
});

describe('balance sim v0.9 studio (DESIGN §23.5 M44)', () => {
  it('runs the studio alongside contracts and lives through DDoS attacks', () => {
    const r = runSeed(1, 100);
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

describe('first-run hints (spec §9)', () => {
  it('can be dismissed', () => {
    const r = dismissHints(createInitialState(1));
    expect(r.ok && r.state.flags.hintsDismissed).toBe(true);
  });
});

describe('v0.2 tips (DESIGN §13.8)', () => {
  function ok(r: ReturnType<typeof dismissTip>): GameState {
    if (!r.ok) throw new Error(r.reason);
    return r.state;
  }

  it('close once, stay closed, and carry over to the next company', () => {
    let s = ok(dismissTip(stateWith({ tier: 4, lifetime: 100_000 }), 'progress'));
    expect(s.flags.tipsDismissed).toEqual(['progress']);
    expect(ok(dismissTip(s, 'progress'))).toBe(s);
    const sold = sellCompany(s);
    if (!sold.ok) throw new Error(sold.reason);
    s = ok(foundCompany(sold.state));
    expect(s.flags.tipsDismissed).toEqual(['progress']);
  });

  it('older v2 saves without the field still load', () => {
    const raw = structuredClone(createInitialState(5)) as unknown as { flags: Record<string, unknown> };
    delete raw.flags.tipsDismissed;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok && r.state.flags.tipsDismissed).toEqual([]);
  });
});
