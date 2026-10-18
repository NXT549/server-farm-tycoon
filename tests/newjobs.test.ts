// M17: DDoS Shield, Science Grid, AI Training and HFT Trading jobs (DESIGN §15.1, §15.5).
import { describe, expect, it } from 'vitest';
import { setRackJob, setRackJobError } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, SAVE_VERSION, serialize } from '../src/save';
import { heatGrid } from '../src/sim/heat';
import { runTicks, tick } from '../src/sim/tick';
import { scienceRep, softCapped, trainingPayout, trainingTarget, tradingMult } from '../src/sim/workloads';
import { createInitialState, type GameState, type Job, type ServerKind, type ServerStatus, type Tier } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const SC = BALANCE.science;
const TR = BALANCE.training;
const TD = BALANCE.trading;

/** A quiet state with one rack of `n` online servers doing `job`, plenty of power and cooling. */
function farm(job: Job, n: number, opts: { kind?: ServerKind; tier?: Tier; ups?: boolean; seed?: number } = {}): GameState {
  const kind = opts.kind ?? 'basic';
  const s = stateWith({ seed: opts.seed ?? 1, tier: opts.tier ?? 5, racks: [{ x: 2, y: 2, servers: Array.from({ length: n }, () => kind) }] });
  s.entities[0]!.job = job;
  s.entities.push({ id: s.nextId++, kind: 'substation', x: 8, y: 5 });
  s.entities.push({ id: s.nextId++, kind: 'crac', x: 2, y: 3 }, { id: s.nextId++, kind: 'crac', x: 3, y: 2 });
  if (opts.ups ?? true) s.entities.push({ id: s.nextId++, kind: 'ups', x: 9, y: 0 });
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  return s;
}

function setStatus(s: GameState, status: ServerStatus): GameState {
  const d = structuredClone(s);
  const slot = d.entities[0]!.slots![0]!;
  slot.status = status;
  return d;
}

describe('job tiers', () => {
  const cases: [Job, number][] = [
    ['shield', 2],
    ['science', 3],
    ['training', 4],
    ['trading', 5],
  ];
  for (const [job, tier] of cases) {
    it(`${job} opens at Tier ${tier}`, () => {
      const below = farm('contracts', 1, { tier: (tier - 1) as Tier });
      expect(setRackJobError(below, below.entities[0]!.id, job)).toMatch(/Reach/);
      const at = farm('contracts', 1, { tier: tier as Tier });
      expect(setRackJobError(at, at.entities[0]!.id, job)).toBeNull();
    });
  }

  it('HFT Trading needs a UPS', () => {
    const s = farm('contracts', 1, { ups: false });
    expect(setRackJobError(s, s.entities[0]!.id, 'trading')).toMatch(/UPS/);
    expect(setRackJob(s, s.entities[0]!.id, 'trading').ok).toBe(false);
  });
});

describe('DDoS Shield', () => {
  it('earns nothing and serves no contracts', () => {
    const s = farm('shield', 4, { tier: 2 });
    const next = tick(s).state;
    expect(next.lifetimeEarnings).toBe(0);
    expect(Object.values(next.jobIncome).every((v) => v === 0)).toBe(true);
  });
});

describe('Science Grid', () => {
  it('earns reputation and a small grant, with diminishing returns', () => {
    const s = farm('science', 4, { tier: 3 });
    const c = 4 * BALANCE.servers.basic.compute;
    const eff = softCapped(c, SC.softCap);
    expect(scienceRep(s)).toBeCloseTo(SC.repPerCompute * eff);
    const next = tick(deepFreeze(s)).state;
    expect(next.reputation).toBeCloseTo(s.reputation + SC.repPerCompute * eff);
    expect(next.jobIncome.science).toBeCloseTo(eff * SC.payPerCompute);
    expect(next.lifetimeEarnings).toBeCloseTo(eff * SC.payPerCompute);
    // Doubling the compute gives less than double the reputation.
    expect(softCapped(2 * c, SC.softCap)).toBeLessThan(2 * eff);
  });

  it('never pushes reputation past the maximum', () => {
    const s = farm('science', 4, { tier: 3, kind: 'pro' });
    s.reputation = BALANCE.contracts.repMax;
    expect(tick(s).state.reputation).toBe(BALANCE.contracts.repMax);
  });
});

describe('AI Training', () => {
  it('pays the run as a lump sum when it finishes, then starts a bigger run', () => {
    let s = farm('training', 4, { tier: 4, kind: 'pro' });
    const rate = softCapped(4 * BALANCE.servers.pro.compute, TR.softCap);
    s = tick(s).state;
    expect(s.training.progress).toBeCloseTo(rate);
    expect(s.jobIncome.training).toBe(0);
    let paid = 0;
    for (let i = 0; i < 100 && s.training.runs === 0; i++) {
      s = tick(s).state;
      paid += s.jobIncome.training;
    }
    expect(paid).toBeCloseTo(trainingPayout(trainingTarget(0)));
    expect(s.training.runs).toBe(1);
    expect(s.training.target).toBe(trainingTarget(1));
    expect(trainingTarget(1)).toBeGreaterThan(trainingTarget(0));
    expect(trainingTarget(1000)).toBe(Math.round(TR.runBase * TR.runMaxMult));
  });

  it('a server going offline rolls progress back to the last checkpoint', () => {
    let s = farm('training', 4, { tier: 4, kind: 'pro' });
    const step = s.training.target * TR.checkpointFrac;
    while (s.training.progress < step * 1.5) s = tick(s).state;
    expect(s.training.checkpoint).toBe(step);
    const crashed = tick(setStatus(s, 'tripped'));
    // Rolled back to the checkpoint, then this tick's progress from the remaining servers.
    expect(crashed.state.training.progress).toBeLessThan(s.training.progress);
    expect(crashed.state.training.progress).toBeGreaterThanOrEqual(step);
    expect(crashed.events.some((e) => e.type === 'toast' && /rolled back/.test(e.text))).toBe(true);
    // Staying down doesn't roll back again.
    const still = tick(crashed.state).state;
    expect(still.training.progress).toBeGreaterThan(crashed.state.training.progress);
  });

  it('a job switch reboot does not crash the run', () => {
    const s = farm('contracts', 4, { tier: 4, kind: 'pro' });
    const r = setRackJob(s, s.entities[0]!.id, 'training');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const out = runTicks(r.state, 4);
    expect(out.events.some((e) => e.type === 'toast' && /rolled back/.test(e.text))).toBe(false);
    expect(out.state.training.progress).toBeGreaterThan(0);
  });

  it('runs 50% hotter', () => {
    const s = farm('training', 4, { tier: 4 });
    const c = farm('contracts', 4, { tier: 4 });
    const i = 2 * s.roomCols + 2;
    expect(heatGrid(s)[i]).toBeCloseTo(heatGrid(c)[i]! * BALANCE.jobs.training.heatMult);
  });
});

describe('HFT Trading', () => {
  it('pay climbs with the uptime streak and caps at maxMult', () => {
    let s = farm('trading', 4, { kind: 'pro' });
    const eff = softCapped(4 * BALANCE.servers.pro.compute, TD.softCap);
    s = tick(s).state;
    expect(s.jobIncome.trading).toBeCloseTo(eff * TD.basePerCompute);
    expect(s.trading.streak).toBe(1);
    s = runTicks(s, TD.streakFull + 10).state;
    expect(tradingMult(s.trading.streak)).toBe(TD.maxMult);
    expect(s.jobIncome.trading).toBeCloseTo(eff * TD.basePerCompute * TD.maxMult);
  });

  it('any trading server that is not online resets the streak', () => {
    const s = runTicks(farm('trading', 4, { kind: 'pro' }), 20).state;
    expect(s.trading.streak).toBe(20);
    const out = tick(setStatus(s, 'failed'));
    expect(out.state.trading.streak).toBe(0);
    expect(out.events.some((e) => e.type === 'toast' && /streak lost/.test(e.text))).toBe(true);
  });

  it('pays nothing without a UPS', () => {
    const s = runTicks(farm('trading', 4, { kind: 'pro' }), 5).state;
    const noUps = structuredClone(s);
    noUps.entities = noUps.entities.filter((e) => e.kind !== 'ups');
    const next = tick(noUps).state;
    expect(next.jobIncome.trading).toBe(0);
    expect(next.trading.streak).toBe(0);
  });
});

describe('save v3 → v4 (SV5)', () => {
  it('adds the training, trading and ddos blocks and the filtering upgrade', () => {
    const s = stateWith({ seed: 4, tier: 3 });
    const raw = structuredClone(s) as unknown as Record<string, unknown>;
    for (const k of ['training', 'trading', 'ddos']) delete raw[k];
    delete (raw.upgrades as Record<string, unknown>).filtering;
    for (const k of ['shield', 'science', 'training', 'trading']) delete (raw.jobIncome as Record<string, unknown>)[k];
    raw.saveVersion = 3;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const fresh = createInitialState(4);
    expect(r.state.saveVersion).toBe(SAVE_VERSION);
    expect(r.state.training).toEqual(fresh.training);
    expect(r.state.trading).toEqual(fresh.trading);
    expect(r.state.ddos).toEqual(fresh.ddos);
    expect(r.state.upgrades.filtering).toBe(0);
    expect(r.state.jobIncome.trading).toBe(0);
    expect(runTicks(r.state, 30).state.tick).toBe(r.state.tick + 30);
  });

  it('a v4 save with the new jobs running round-trips', () => {
    const s = runTicks(farm('training', 4, { tier: 4, kind: 'pro' }), 12).state;
    const r = deserialize(serialize(s));
    expect(r.ok && r.state).toEqual(s);
  });
});
