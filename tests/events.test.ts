import { describe, expect, it } from 'vitest';
import { debugTriggerEvent, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { heatwaveActive } from '../src/sim/heat';
import { triggerEvent } from '../src/sim/events';
import { runTicks, tick } from '../src/sim/tick';
import { createInitialState, type Contract, type GameState, type SimEvent } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const EV = BALANCE.events;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

function addContract(s: GameState, compute: number): Contract {
  const c: Contract = { id: s.nextId++, client: 'Acme', type: 'web', compute, payPerTick: 10, duration: 500, remaining: 500, satisfaction: 100, acceptedAtTick: 0, spikeTicks: 0 };
  s.contracts.push(c);
  return c;
}

/** Pushes the scheduler far away so only the event under test runs. */
function quiet(s: GameState): GameState {
  s.events.nextAt = 1e9;
  return s;
}

describe('event schedule (spec §8, decision E3)', () => {
  it('first event lands 48–96 ticks after Day 3 begins, then every 48–96 ticks', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const s = createInitialState(seed);
      expect(s.events.nextAt).toBeGreaterThanOrEqual(96);
      expect(s.events.nextAt).toBeLessThanOrEqual(144);
    }
    let s = stateWith({ seed: 7 });
    const fired: number[] = [];
    for (let i = 0; i < 1200; i++) {
      const before = s.events.log.length;
      s = tick(s).state;
      if (s.events.log.length > before || s.events.log.length === EV.logSize) {
        if (s.events.log.length > before) fired.push(s.tick);
      }
    }
    expect(fired[0]).toBeGreaterThanOrEqual(96);
    for (let i = 1; i < fired.length; i++) {
      expect(fired[i]! - fired[i - 1]!).toBeGreaterThanOrEqual(EV.gapMin);
      expect(fired[i]! - fired[i - 1]!).toBeLessThanOrEqual(EV.gapMax);
    }
  });

  it('keeps only the last 20 log entries', () => {
    const s = stateWith({});
    const events: SimEvent[] = [];
    for (let i = 0; i < 30; i++) triggerEvent(s, 'heatwave', events);
    expect(s.events.log).toHaveLength(20);
    expect(events.filter((e) => e.type === 'toast')).toHaveLength(30);
  });
});

describe('heatwave', () => {
  it('applies server heat ×1.3 for exactly 24 ticks and does not stack', () => {
    let s = ok(debugTriggerEvent(quiet(stateWith({})), 'heatwave'));
    let active = 0;
    for (let i = 0; i < 40; i++) {
      if (heatwaveActive(s)) active++;
      s = tick(s).state;
    }
    expect(active).toBe(EV.heatwave.ticks);
    const twice = ok(debugTriggerEvent(ok(debugTriggerEvent(quiet(stateWith({})), 'heatwave')), 'heatwave'));
    expect(twice.events.active).toHaveLength(1);
  });

  it('raises temperatures', () => {
    const base = quiet(stateWith({ racks: [{ x: 4, y: 2, servers: ['basic', 'basic'] }] }));
    const normal = runTicks(base, 20).state.temps[2 * 10 + 4]!;
    const hot = runTicks(ok(debugTriggerEvent(base, 'heatwave')), 20).state.temps[2 * 10 + 4]!;
    expect(hot).toBeGreaterThan(normal + 1);
  });
});

describe('power flicker', () => {
  it('trips every server for exactly 2 ticks', () => {
    const s = quiet(stateWith({ racks: [{ x: 0, y: 0, servers: ['basic'] }] }));
    addContract(s, 10);
    let st = ok(debugTriggerEvent(deepFreeze(s), 'flicker'));
    expect(st.entities[0]!.slots![0]!.status).toBe('tripped');
    expect(st.exp.flickers).toBe(s.exp.flickers + 1); // teaches the UPS (RT1)
    const sats: number[] = [];
    for (let i = 0; i < 3; i++) {
      st = tick(st).state;
      sats.push(st.contracts[0]!.satisfaction);
    }
    expect(sats).toEqual([95, 90, 92]); // unserved, unserved, served
  });

  it('is absorbed by owning a UPS', () => {
    const s = quiet(stateWith({ racks: [{ x: 0, y: 0, servers: ['basic'] }], entities: [{ kind: 'ups', x: 3, y: 3 }] }));
    const r = debugTriggerEvent(s, 'flicker');
    expect(r.ok && r.warning).toMatch(/UPS absorbed/);
    expect(ok(r).entities[0]!.slots![0]!.status).toBe('online');
    expect(ok(r).exp.flickers).toBe(s.exp.flickers); // an absorbed flicker teaches nothing
  });
});

describe('traffic spike', () => {
  it('needs ×1.5 compute (rounded up) on one contract for exactly 12 ticks', () => {
    const s = quiet(stateWith({ racks: [{ x: 0, y: 0, servers: ['basic'] }] })); // 10 compute
    addContract(s, 10);
    let st = ok(debugTriggerEvent(s, 'spike'));
    expect(st.contracts[0]!.spikeTicks).toBe(12);
    let unserved = 0;
    for (let i = 0; i < 20; i++) {
      const before = st.contracts[0]!.satisfaction;
      st = tick(st).state;
      if (st.contracts[0]!.satisfaction < before) unserved++;
    }
    expect(unserved).toBe(EV.spike.ticks); // needs 15, only 10 available
  });

  it('rerolls to another event when there are no contracts (decision E2)', () => {
    const s = quiet(stateWith({}));
    const events: SimEvent[] = [];
    triggerEvent(s, 'spike', events);
    expect(s.events.log[0]!.text).not.toMatch(/Traffic spike/);
  });
});
