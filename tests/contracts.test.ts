import { describe, expect, it } from 'vitest';
import { acceptOffer, cancelContract, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { allocate, contractSlots, generateOffer } from '../src/sim/contracts';
import { runTicks, tick } from '../src/sim/tick';
import { createInitialState, type Contract, type GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const C = BALANCE.contracts;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

function addContract(s: GameState, c: Partial<Contract> & { compute: number }): Contract {
  const contract: Contract = {
    id: s.nextId++,
    client: `Client ${s.nextId}`,
    payPerTick: 10,
    duration: 100,
    remaining: 100,
    satisfaction: 100,
    acceptedAtTick: 0,
    spikeTicks: 0,
    ...c,
  };
  s.contracts.push(contract);
  return contract;
}

const ELEC = BALANCE.power.electricityPerW;
const BASIC_W = BALANCE.servers.basic.watts;

/** n basic servers online, spread over racks, plus a PDU (no draw) so mains tuning can't trip them. */
function withServers(n: number, extra: Parameters<typeof stateWith>[0] = {}): GameState {
  const racks = [];
  for (let i = 0; i < n; i += 4) racks.push({ x: i / 4, y: 0, servers: new Array(Math.min(4, n - i)).fill('basic') });
  const s = stateWith({ ...extra, racks, entities: [{ kind: 'pdu', x: 9, y: 5 }] });
  s.events.nextAt = 1e9; // keep random events out of these tests
  return s;
}

describe('offers board (spec §7)', () => {
  it('starts with the guaranteed Local Dental Clinic offer plus two generated offers', () => {
    const s = createInitialState(5);
    expect(s.offers).toHaveLength(3);
    expect(s.offers[0]).toMatchObject({ client: 'Local Dental Clinic', compute: 10, payPerTick: 7, duration: 96 });
    for (const o of s.offers.slice(1)) expect(o.client).not.toBe('Local Dental Clinic');
  });

  it('generates offers within the spec bounds', () => {
    for (const rep of [0, 10, 55, 100]) {
      const s = createInitialState(rep + 1);
      s.reputation = rep;
      const max = C.maxComputeBase + rep * C.maxComputePerRep;
      for (let i = 0; i < 300; i++) {
        const o = generateOffer(s);
        expect(o.compute % 5).toBe(0);
        expect(o.compute).toBeGreaterThanOrEqual(5);
        expect(o.compute).toBeLessThanOrEqual(Math.max(5, Math.floor(max / 5) * 5));
        expect(o.compute).toBeGreaterThanOrEqual(Math.max(5, Math.floor((0.3 * max) / 5) * 5));
        expect(o.payPerTick / o.compute).toBeGreaterThanOrEqual(C.rateMin - 0.01);
        expect(o.payPerTick / o.compute).toBeLessThanOrEqual(C.rateMax + 0.01);
        expect(o.duration).toBeGreaterThanOrEqual(72);
        expect(o.duration).toBeLessThanOrEqual(240);
        expect(o.client.length).toBeGreaterThan(3);
      }
    }
  });

  it('replaces unaccepted offers every 12 ticks', () => {
    const s = createInitialState(3);
    const before = s.offers.map((o) => o.id);
    const at11 = runTicks(s, 11).state;
    expect(at11.offers.map((o) => o.id)).toEqual(before);
    const at12 = tick(at11).state; // the 12th tick refreshes
    expect(at12.offers).toHaveLength(3);
    expect(at12.offers.some((o) => before.includes(o.id))).toBe(false);
    expect(at12.offersRefreshAt - at12.tick).toBe(12);
    const at24 = runTicks(at12, 12).state;
    expect(at24.offers.some((o) => at12.offers.some((p) => p.id === o.id))).toBe(false);
  });
});

describe('accepting and slots (spec §7)', () => {
  it('moves an offer into active contracts at full satisfaction', () => {
    const s = deepFreeze(createInitialState(1));
    const next = ok(acceptOffer(s, s.offers[0]!.id));
    expect(next.offers).toHaveLength(2);
    expect(next.contracts[0]).toMatchObject({ client: 'Local Dental Clinic', remaining: 96, satisfaction: C.startSatisfaction });
    expect(next.flags.hints.accepted).toBe(true);
  });

  it('allows 2 contracts at start, +1 per slotsPerLifetime of lifetime earnings, capped at 8', () => {
    let s = createInitialState(1);
    s = ok(acceptOffer(s, s.offers[0]!.id));
    s = ok(acceptOffer(s, s.offers[0]!.id));
    expect(acceptOffer(s, s.offers[0]!.id).ok).toBe(false);
    s.lifetimeEarnings = C.slotsPerLifetime;
    expect(contractSlots(s)).toBe(3);
    expect(acceptOffer(s, s.offers[0]!.id).ok).toBe(true);
    s.lifetimeEarnings = 10_000_000;
    expect(contractSlots(s)).toBe(8);
  });
});

describe('allocation (spec §6.4)', () => {
  it('serves oldest first, skips a contract it cannot fully serve, and continues', () => {
    const s = withServers(2); // 20 compute
    const a = addContract(s, { compute: 15, acceptedAtTick: 0 });
    const b = addContract(s, { compute: 10, acceptedAtTick: 1 });
    const c = addContract(s, { compute: 5, acceptedAtTick: 2 });
    const alloc = allocate(s);
    expect(alloc.servedIds).toEqual([a.id, c.id]);
    expect(alloc.used).toBe(20);
    expect(b.id).not.toBe(a.id);
  });

  it('partial service counts as not served', () => {
    const s = withServers(1); // 10 compute
    addContract(s, { compute: 15 });
    expect(allocate(s).servedIds).toEqual([]);
  });
});

describe('payouts and satisfaction (spec §6.4)', () => {
  it('served: pays the rate and +2 satisfaction (max 100); not served: pays nothing and −5', () => {
    const s = withServers(1, { cash: 1000 });
    const served = addContract(s, { compute: 10, payPerTick: 7, satisfaction: 90, acceptedAtTick: 0 });
    const unserved = addContract(s, { compute: 10, payPerTick: 9, satisfaction: 90, acceptedAtTick: 1 });
    const next = tick(deepFreeze(s)).state;
    const elec = BASIC_W * ELEC;
    expect(next.cash).toBeCloseTo(1000 + 7 - elec, 6);
    expect(next.lifetimeEarnings).toBeCloseTo(7, 6);
    expect(next.contracts.find((c) => c.id === served.id)!.satisfaction).toBe(92);
    expect(next.contracts.find((c) => c.id === unserved.id)!.satisfaction).toBe(85);
    expect(next.contracts.every((c) => c.remaining === 99)).toBe(true);
    const capped = withServers(1);
    addContract(capped, { compute: 10, satisfaction: 99 });
    expect(tick(capped).state.contracts[0]!.satisfaction).toBe(100);
  });

  it('completion pays a 10-tick bonus and the completion reputation', () => {
    const s = withServers(1, { cash: 0 });
    addContract(s, { compute: 10, payPerTick: 7, remaining: 1 });
    const next = tick(s).state;
    expect(next.contracts).toHaveLength(0);
    expect(next.contractsCompleted).toBe(1);
    expect(next.reputation).toBe(10 + C.repCompleted);
    expect(next.lifetimeEarnings).toBeCloseTo(7 + 70, 6);
    expect(next.cash).toBeCloseTo(7 + 70 - BASIC_W * ELEC, 6);
  });

  it('satisfaction hitting 0 cancels: 5-tick penalty and −8 reputation, lifetime untouched', () => {
    const s = withServers(0, { cash: 100 });
    addContract(s, { compute: 10, payPerTick: 8, satisfaction: 5 });
    const next = tick(s).state;
    expect(next.contracts).toHaveLength(0);
    expect(next.cash).toBeCloseTo(100 - 40, 6);
    expect(next.reputation).toBe(2);
    expect(next.lifetimeEarnings).toBe(0);
  });

  it('cancellation beats completion in the same tick (decision C5)', () => {
    const s = withServers(0, { cash: 0 });
    addContract(s, { compute: 10, payPerTick: 8, satisfaction: 5, remaining: 1 });
    const next = tick(s).state;
    expect(next.contractsCompleted).toBe(0);
    expect(next.cash).toBeCloseTo(-40, 6);
  });

  it('reputation never drops below 0', () => {
    const s = withServers(0);
    s.reputation = 3;
    addContract(s, { compute: 10, satisfaction: 5 });
    expect(tick(s).state.reputation).toBe(0);
  });

  it('manual cancel costs the same penalty but only 4 reputation', () => {
    const s = withServers(0, { cash: 100 });
    const c = addContract(s, { compute: 10, payPerTick: 8 });
    const next = ok(cancelContract(deepFreeze(s), c.id));
    expect(next.contracts).toHaveLength(0);
    expect(next.cash).toBe(60);
    expect(next.reputation).toBe(6);
  });

  it('a restarting server leaves its contract unserved for exactly 2 ticks', () => {
    const s = stateWith({ racks: [{ x: 0, y: 0, servers: [['basic', 'tripped']] }] });
    addContract(s, { compute: 10, satisfaction: 50 });
    const t1 = tick(s).state; // recovery starts: restarting
    const t2 = tick(t1).state;
    const t3 = tick(t2).state; // online again
    expect([t1, t2, t3].map((x) => x.contracts[0]!.satisfaction)).toEqual([45, 40, 42]);
  });
});

describe('running costs and stats (spec §6.5, §6.6, §7)', () => {
  it('charges draw × electricityPerW per tick, which can push cash negative', () => {
    const s = withServers(4, { cash: 0 });
    const next = tick(s).state;
    expect(next.cash).toBeCloseTo(-4 * BASIC_W * ELEC, 6);
  });

  it('tracks uptime over 24 ticks (100% with no contracts)', () => {
    const idle = runTicks(withServers(0), 30).state;
    expect(idle.uptimeHistory).toHaveLength(24);
    expect(idle.uptimeHistory.every(Boolean)).toBe(true);
    const s = withServers(0);
    addContract(s, { compute: 10, satisfaction: 100 });
    const down = runTicks(s, 3).state;
    expect(down.uptimeHistory.filter((x) => !x)).toHaveLength(3);
  });

  it('net income history is the 6-tick window of cash changes', () => {
    const s = withServers(1, { cash: 0 });
    addContract(s, { compute: 10, payPerTick: 7, remaining: 50 });
    const next = runTicks(s, 8).state;
    expect(next.incomeHistory).toHaveLength(6);
    for (const v of next.incomeHistory) expect(v).toBeCloseTo(7 - BASIC_W * ELEC, 6);
  });

  it('daily reputation for a full day at 100% uptime with a contract (decision R1)', () => {
    const s = withServers(1);
    addContract(s, { compute: 10, remaining: 200 });
    const day = runTicks(s, 24).state;
    expect(day.reputation).toBe(10 + C.repDailyUptime);
    const bad = withServers(1);
    addContract(bad, { compute: 10, remaining: 200, acceptedAtTick: 0 });
    addContract(bad, { compute: 10, remaining: 2, acceptedAtTick: 1, satisfaction: 100 }); // unserved for 2 ticks
    const badDay = runTicks(bad, 24).state;
    // The short contract still completes (+3, spec §7) but the day had unserved ticks: no daily +1.
    expect(badDay.reputation).toBe(10 + C.repCompleted);
    // No contract all day: no bonus
    expect(runTicks(withServers(1), 24).state.reputation).toBe(10);
  });

  it('announces unlocks once when lifetime earnings cross a threshold', () => {
    const s = withServers(1);
    s.lifetimeEarnings = 10_000;
    const r = tick(s);
    expect(r.events.filter((e) => e.type === 'unlocked').map((e) => e.type === 'unlocked' && e.what)).toEqual(['UPS']);
    expect(tick(r.state).events.some((e) => e.type === 'unlocked')).toBe(false);
  });
});
