// M15: own hosting and bot farm (DESIGN §14.2, §14.7).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/balance';
import { hostingCap, raidChance } from '../src/sim/workloads';
import { runTicks, tick } from '../src/sim/tick';
import { type GameState, type Job, type ServerKind } from '../src/state';
import { stateWith } from './helpers';

const H = BALANCE.hosting;
const BF = BALANCE.botfarm;

/** A quiet Tier 3 state with one rack of `n` online servers doing `job`, and plenty of power. */
function farm(job: Job, n: number, kind: ServerKind = 'basic', seed = 1): GameState {
  const s = stateWith({ seed, tier: 3, racks: [{ x: 2, y: 2, servers: Array.from({ length: n }, () => kind) }] });
  s.entities[0]!.job = job;
  s.entities.push({ id: s.nextId++, kind: 'substation', x: 8, y: 5 });
  // Keep heat out of the picture: these tests are about income.
  s.entities.push({ id: s.nextId++, kind: 'crac', x: 2, y: 3 }, { id: s.nextId++, kind: 'crac', x: 3, y: 2 });
  s.events.nextAt = 1e9;
  return s;
}

describe('own hosting', () => {
  it('launches from zero and grows while fully served', () => {
    let s = farm('hosting', 4);
    s = tick(s).state;
    expect(s.hosting.users).toBeCloseTo(H.inflow);
    s = runTicks(s, 100).state;
    expect(s.hosting.users).toBeGreaterThan(100 * H.inflow);
    expect(s.jobIncome.hosting).toBeGreaterThan(0);
  });

  it('pays per served user, into lifetime but not reputation', () => {
    const s = farm('hosting', 4);
    s.hosting.users = 200; // needs 20 compute; 4 basics give 40
    s.power.draw = 0;
    const next = tick(s).state;
    expect(next.jobIncome.hosting).toBeCloseTo(200 * H.payPerUser);
    expect(next.lifetimeEarnings).toBeCloseTo(next.jobIncome.hosting + next.jobIncome.mining);
    expect(next.reputation).toBe(s.reputation);
  });

  it('churns users in proportion to the shortfall, and pays only for the served share', () => {
    const s = farm('hosting', 1); // 10 compute
    s.hosting.users = 400; // needs 40: 25% served
    const next = tick(s).state;
    expect(next.jobIncome.hosting).toBeCloseTo(400 * 0.25 * H.payPerUser);
    expect(next.hosting.users).toBeCloseTo(400 - H.churn * 0.75 * 400);
  });

  it('never grows past a cap that rises with reputation', () => {
    const s = farm('hosting', 4, 'blade');
    s.reputation = 20;
    s.hosting.users = hostingCap(s) - 0.5;
    expect(runTicks(s, 50).state.hosting.users).toBeCloseTo(hostingCap(s));
    expect(hostingCap({ ...s, reputation: 60 })).toBe(H.marketCap + 60 * H.capPerRep);
  });
});

describe('bot farm', () => {
  it('pays the most per compute and builds suspicion; it decays once the farm stops', () => {
    const s = farm('botfarm', 4);
    const next = tick(s).state;
    expect(next.jobIncome.botfarm).toBeCloseTo(40 * BF.payPerCompute);
    expect(next.botfarm.suspicion).toBeCloseTo(40 * BF.suspicionPerCompute - BF.decay);
    const stopped = { ...next, entities: next.entities.map((e) => (e.job === 'botfarm' ? { ...e, job: 'contracts' as const } : e)) };
    stopped.botfarm = { ...stopped.botfarm, suspicion: 10 };
    expect(tick(stopped).state.botfarm.suspicion).toBeCloseTo(10 - BF.decay);
  });

  it('even a small farm (one 2-server rack) builds suspicion (M20)', () => {
    const s = runTicks(farm('botfarm', 2), 48).state;
    expect(s.botfarm.suspicion).toBeGreaterThan(0);
  });

  it('raid chance is (suspicion / max)² × raidChanceMax', () => {
    const s = farm('botfarm', 1);
    s.botfarm.suspicion = 50;
    expect(raidChance(s)).toBeCloseTo(0.25 * BF.raidChanceMax);
  });

  it('raids only at the day boundary: fine, reputation, seized servers, reset suspicion', () => {
    let raided: GameState | null = null;
    for (let seed = 1; seed <= 40 && !raided; seed++) {
      const s = farm('botfarm', 4, 'basic', seed);
      s.botfarm.suspicion = BF.maxSuspicion;
      s.tick = BALANCE.time.ticksPerDay - 2;
      const mid = tick(s).state; // not a day boundary: no raid
      expect(mid.botfarm.raids).toBe(0);
      const end = tick(mid);
      if (end.state.botfarm.raids === 1) {
        raided = end.state;
        expect(end.events.some((e) => e.type === 'toast' && e.text.startsWith('Police raid'))).toBe(true);
        expect(end.state.reputation).toBe(mid.reputation - BF.repLoss);
        expect(end.state.botfarm.suspicion).toBe(0);
        expect(end.state.entities[0]!.slots!.every((sv) => sv === null || sv.status === 'failed')).toBe(true);
        const fine = BF.fineTicks * end.state.jobIncome.botfarm;
        expect(fine).toBeGreaterThan(0);
        expect(end.state.events.log.at(-1)?.text).toMatch(/Police raid/);
      }
    }
    expect(raided).not.toBeNull();
  });

  it('a game without a bot farm never builds suspicion or gets raided', () => {
    const plain = stateWith({ seed: 4, racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    plain.events.nextAt = 1e9;
    const a = runTicks(plain, 48).state;
    expect(a.botfarm).toEqual({ suspicion: 0, raids: 0 });
  });
});
