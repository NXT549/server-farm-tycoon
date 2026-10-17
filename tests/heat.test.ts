import { describe, expect, it } from 'vitest';
import { placeEntity, repairServer, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { coolingGrid, stepFailures } from '../src/sim/heat';
import { runTicks, tick, type TickCtx } from '../src/sim/tick';
import { type GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const H = BALANCE.heat;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

/** Rack with 4 basic servers at (4,2) plus optional fan walls; returns its settled temperature. */
function settle(fans: [number, number][]): number {
  const s = stateWith({
    racks: [{ x: 4, y: 2, servers: ['basic', 'basic', 'basic', 'basic'] }],
    // A PDU far away so all four servers stay powered whatever mains is tuned to.
    entities: [{ kind: 'pdu' as const, x: 9, y: 5 }, ...fans.map(([x, y]) => ({ kind: 'fanWall' as const, x, y }))],
  });
  // Keep servers from failing so the test measures steady state.
  s.flags.unlockAll = true;
  let state = s;
  for (let i = 0; i < 400; i++) {
    state = tick(state).state;
    for (const e of state.entities) for (const sv of e.slots ?? []) if (sv) sv.status = 'online';
  }
  return state.temps[2 * state.roomCols + 4]!;
}

describe('heat sanity check (spec §6.2, decision H1)', () => {
  it('4 basic servers with no cooling creep past critical', () => {
    expect(settle([])).toBeGreaterThan(H.crit);
  });
  it('one fan wall keeps them around warning', () => {
    const t = settle([[5, 2]]);
    expect(t).toBeGreaterThan(H.warn - 3);
    expect(t).toBeLessThan(H.warn + 3);
  });
  it('two fan walls keep them comfortably below warning', () => {
    expect(settle([[5, 2], [4, 3]])).toBeLessThan(H.warn - 3);
  });
});

describe('cooling', () => {
  it('covers the radius (3×3 fan, 5×5 CRAC) and stacks', () => {
    const s = stateWith({
      entities: [
        { kind: 'fanWall', x: 2, y: 2 },
        { kind: 'fanWall', x: 3, y: 2 },
        { kind: 'crac', x: 7, y: 2 },
      ],
    });
    const g = coolingGrid(s);
    const at = (x: number, y: number) => g[y * s.roomCols + x];
    expect(at(2, 2)).toBe(12); // both fans
    expect(at(1, 1)).toBe(6);
    expect(at(0, 2)).toBe(0);
    expect(at(5, 0)).toBe(20); // CRAC radius 2
    expect(at(4, 2)).toBe(6); // only the second fan
  });

  it('empty rooms stay at ambient and walls do not leak heat', () => {
    const s = runTicks(stateWith({}), 50).state;
    for (const t of s.temps) expect(t).toBeCloseTo(H.ambient, 6);
  });
});

describe('failures (spec §6.3)', () => {
  const ctx = (): TickCtx => ({ events: [], cashAtStart: 0, allServed: true, hadContracts: false });

  it('only happen on rack tiles above critical', () => {
    const cool = stateWith({ racks: [{ x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    cool.temps[0] = H.crit; // not above
    for (let i = 0; i < 500; i++) stepFailures(cool, ctx());
    expect(cool.entities[0]!.slots!.every((sv) => sv?.status === 'online')).toBe(true);

    const hot = stateWith({ seed: 3, racks: [{ x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    hot.temps[0] = H.crit + 1;
    const c = ctx();
    for (let i = 0; i < 500; i++) stepFailures(hot, c);
    expect(hot.entities[0]!.slots!.every((sv) => sv?.status === 'failed')).toBe(true);
    expect(c.events.some((e) => e.type === 'serverFailed')).toBe(true);
  });

  it('failed servers produce no heat and draw no power', () => {
    const s = stateWith({ racks: [{ x: 4, y: 2, servers: [['basic', 'failed'], ['basic', 'failed']] }] });
    const next = runTicks(s, 50).state;
    expect(next.temps[2 * next.roomCols + 4]).toBeCloseTo(H.ambient, 6);
    expect(next.power.draw).toBe(0);
  });
});

describe('repairs (spec §6.3)', () => {
  it('costs 25% of the price and takes exactly 3 ticks', () => {
    const s = stateWith({ cash: 1000, racks: [{ x: 0, y: 0, servers: [['basic', 'failed']] }] });
    const rackId = s.entities[0]!.id;
    let r = ok(repairServer(deepFreeze(s), rackId, 0));
    expect(r.cash).toBe(1000 - 150);
    expect(r.entities[0]!.slots![0]!.status).toBe('repairing');
    r = tick(r).state;
    r = tick(r).state;
    expect(r.entities[0]!.slots![0]!.status).toBe('repairing');
    r = tick(r).state;
    expect(r.entities[0]!.slots![0]!.status).toBe('online');
  });

  it("can't start without enough cash, or on a working server", () => {
    const poor = stateWith({ cash: 149, racks: [{ x: 0, y: 0, servers: [['basic', 'failed']] }] });
    expect(repairServer(poor, poor.entities[0]!.id, 0).ok).toBe(false);
    const fine = stateWith({ cash: 1000, racks: [{ x: 0, y: 0, servers: ['basic'] }] });
    expect(repairServer(fine, fine.entities[0]!.id, 0).ok).toBe(false);
  });
});

describe('unlocks (spec §5)', () => {
  it('CRAC at $15k, UPS at $10k, or everything with debug unlock', () => {
    expect(placeEntity(stateWith({ cash: 9e9, lifetime: 14_999 }), 'crac', 0, 0).ok).toBe(false);
    expect(placeEntity(stateWith({ cash: 9e9, lifetime: 15_000 }), 'crac', 0, 0).ok).toBe(true);
    expect(placeEntity(stateWith({ cash: 9e9, lifetime: 10_000 }), 'ups', 0, 0).ok).toBe(true);
  });
});
