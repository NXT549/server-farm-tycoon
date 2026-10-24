// M14: bigger racks, rack jobs, crypto mining (DESIGN §14.1, §14.2, §14.4, §14.7).
import { describe, expect, it } from 'vitest';
import { expandRack, sellValue, setRackJob, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, SAVE_VERSION, serialize } from '../src/save';
import { allocate } from '../src/sim/contracts';
import { heatGrid } from '../src/sim/heat';
import { effectiveMining, miningIncome } from '../src/sim/workloads';
import { runTicks, tick } from '../src/sim/tick';
import { createInitialState, type Contract, type GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const S = BALANCE.racks.sizes;
const MI = BALANCE.mining;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

function quiet(s: GameState): GameState {
  s.events.nextAt = 1e9;
  return s;
}

describe('bigger racks (R1)', () => {
  it('grow 4 → 8 → 12 slots with tier and cash checks, keeping the servers', () => {
    const s = stateWith({ cash: 1e6, racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    const id = s.entities[0]!.id;
    expect(expandRack(s, id).ok).toBe(false); // Tier 1
    s.tier = S[0]!.tier as 2;
    const eight = ok(expandRack(deepFreeze(s), id));
    expect(eight.entities[0]!.slots).toHaveLength(S[0]!.slots);
    expect(eight.entities[0]!.slots![0]!.kind).toBe('basic');
    expect(eight.cash).toBe(1e6 - S[0]!.cost);
    expect(expandRack(eight, id).ok).toBe(false); // 12 needs a higher tier
    const twelve = ok(expandRack({ ...eight, tier: S[1]!.tier as 4 }, id));
    expect(twelve.entities[0]!.slots).toHaveLength(S[1]!.slots);
    expect(expandRack(twelve, id).ok).toBe(false); // largest
    expect(expandRack({ ...s, cash: S[0]!.cost - 1 }, id).ok).toBe(false);
  });

  it('refunds half of the size steps when sold', () => {
    const s = stateWith({ tier: 4, cash: 1e6, racks: [{ x: 1, y: 1 }] });
    const id = s.entities[0]!.id;
    const big = ok(expandRack(ok(expandRack(s, id)), id));
    const extra = Math.round(S[0]!.cost * BALANCE.sellRefund) + Math.round(S[1]!.cost * BALANCE.sellRefund);
    expect(sellValue(big, id)).toBe(sellValue(s, id) + extra);
  });

  it('put all their servers\' heat on one tile', () => {
    const s = stateWith({ racks: [{ x: 2, y: 2, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    const rack = s.entities[0]!;
    rack.slots = [...rack.slots!, ...Array.from({ length: 8 }, (_, i) => ({ id: 1000 + i, kind: 'basic' as const, status: 'online' as const, timer: 0, wear: 0 }))];
    expect(heatGrid(s)[2 * s.roomCols + 2]).toBeCloseTo(12 * BALANCE.servers.basic.heat);
  });
});

describe('rack jobs (W1)', () => {
  it('open by tier, reboot running servers, and reject a no-op switch', () => {
    const s = stateWith({ racks: [{ x: 1, y: 1, servers: ['basic', ['basic', 'failed']] }] });
    const id = s.entities[0]!.id;
    expect(setRackJob(s, id, 'mining').ok).toBe(false); // Tier 1
    s.tier = BALANCE.jobs.mining.tier as 2;
    expect(setRackJob(s, id, 'hosting').ok).toBe(false);
    expect(setRackJob(s, id, 'contracts').ok).toBe(false);
    const mining = ok(setRackJob(deepFreeze(s), id, 'mining'));
    const slots = mining.entities[0]!.slots!;
    expect(mining.entities[0]!.job).toBe('mining');
    expect(slots[0]).toMatchObject({ status: 'restarting', timer: BALANCE.power.restartDelay });
    expect(slots[1]!.status).toBe('failed');
  });

  it('contracts only get compute from Contracts racks', () => {
    const s = stateWith({ tier: 2, racks: [{ x: 1, y: 1, servers: ['basic'] }, { x: 3, y: 1, servers: ['basic'] }] });
    s.entities[1]!.job = 'mining';
    expect(allocate(s).available).toBe(BALANCE.servers.basic.compute);
  });

  it('a mining rack makes its tile hotter than a contracts rack', () => {
    const s = stateWith({ racks: [{ x: 1, y: 1, servers: ['basic'] }, { x: 4, y: 1, servers: ['basic'] }] });
    s.entities[1]!.job = 'mining';
    const g = heatGrid(s);
    expect(g[1 * s.roomCols + 4]).toBeCloseTo(g[1 * s.roomCols + 1]! * BALANCE.jobs.mining.heatMult);
  });
});

describe('crypto mining', () => {
  it('pays price × effective compute into cash and lifetime (W2), not reputation', () => {
    const s = quiet(stateWith({ racks: [{ x: 1, y: 1, servers: ['basic'] }] }));
    s.entities[0]!.job = 'mining';
    s.power.draw = 0;
    const next = tick(s).state;
    const expected = next.market.price * effectiveMining(BALANCE.servers.basic.compute);
    expect(next.jobIncome.mining).toBeCloseTo(expected);
    expect(next.lifetimeEarnings).toBeCloseTo(expected);
    expect(next.reputation).toBe(s.reputation);
    expect(miningIncome(next)).toBeCloseTo(expected);
  });

  it('has diminishing returns', () => {
    expect(effectiveMining(0)).toBe(0);
    expect(effectiveMining(MI.softCap)).toBeCloseTo(MI.softCap / 2);
    expect(effectiveMining(2 * MI.softCap) / (2 * MI.softCap)).toBeLessThan(effectiveMining(MI.softCap) / MI.softCap);
  });

  it('price walk is deterministic, bounded, and leaves the main RNG alone', () => {
    const a = runTicks(quiet(stateWith({ seed: 8 })), 500).state;
    const b = runTicks(quiet(stateWith({ seed: 8 })), 500).state;
    expect(a.market).toEqual(b.market);
    expect(a.market.history).toHaveLength(MI.historyLen);
    for (const p of a.market.history) {
      expect(p).toBeGreaterThanOrEqual(MI.min);
      expect(p).toBeLessThanOrEqual(MI.max);
    }
    // Same main RNG as a game whose market never moved.
    const frozen = quiet(stateWith({ seed: 8 }));
    let st = frozen;
    for (let i = 0; i < 50; i++) {
      st = tick(st).state;
      st.market = structuredClone(frozen.market);
    }
    expect(st.rng).toEqual(runTicks(quiet(stateWith({ seed: 8 })), 50).state.rng);
  });

  it('booms and crashes happen at day boundaries', () => {
    let s = quiet(stateWith({ seed: 3 }));
    let jumps = 0;
    for (let t = 0; t < 24 * 200; t++) {
      const before = s.market.price;
      s = tick(s).state;
      const ratio = s.market.price / before;
      if (ratio > 1.3 || ratio < 0.7) {
        jumps++;
        expect(t % BALANCE.time.ticksPerDay).toBe(BALANCE.time.ticksPerDay - 1);
      }
    }
    expect(jumps).toBeGreaterThan(0);
  });
});

describe('save v2 → v3 (SV4)', () => {
  it('gives racks the Contracts job, clients the Web Host type and fresh job state', () => {
    const v3 = stateWith({ seed: 6, racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    const c: Contract = { id: 900, client: 'Old', type: 'web', compute: 10, payPerTick: 5, duration: 50, remaining: 20, satisfaction: 90, acceptedAtTick: 0, spikeTicks: 0 };
    v3.contracts.push(c);
    const raw = structuredClone(v3) as unknown as Record<string, unknown>;
    for (const k of ['market', 'hosting', 'botfarm', 'jobIncome', 'training', 'trading', 'ddos']) delete raw[k];
    raw.saveVersion = 2;
    delete (raw.entities as Record<string, unknown>[])[0]!.job;
    for (const list of ['contracts', 'offers']) for (const x of raw[list] as Record<string, unknown>[]) delete x.type;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.saveVersion).toBe(SAVE_VERSION);
    expect(r.state.entities[0]!.job).toBe('contracts');
    expect(r.state.contracts[0]!.type).toBe('web');
    expect(r.state.offers.every((o) => o.type === 'web')).toBe(true);
    expect(r.state.market).toEqual(createInitialState(6).market);
    expect(runTicks(r.state, 20).state.tick).toBe(r.state.tick + 20);
  });

  it('a current save round-trips', () => {
    const s = runTicks(quiet(stateWith({ seed: 2, tier: 2 })), 40).state;
    const r = deserialize(serialize(s));
    expect(r.ok && r.state).toEqual(s);
  });
});
