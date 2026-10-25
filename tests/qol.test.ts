// M22: quality-of-life actions (DESIGN §16.1, §16.4).
import { describe, expect, it } from 'vitest';
import { fillRack, fillRackError, fillRackPlan, repairAll, repairAllCost, repairCost } from '../src/actions';
import { BALANCE } from '../src/balance';
import { priceOf } from '../src/sim/modifiers';
import { type GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const B = BALANCE.servers.basic;

function ok(r: ReturnType<typeof fillRack>): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

describe('fillRack', () => {
  it('fills only the empty slots, left to right, and is pure', () => {
    const s = deepFreeze(stateWith({ cash: 10_000, racks: [{ x: 1, y: 1, servers: [null, 'basic', null, null] }] }));
    const plan = fillRackPlan(s, s.entities[0]!.id, 'basic');
    expect(plan).toEqual({ count: 3, cost: 3 * priceOf(s, 'basic') });
    const d = ok(fillRack(s, s.entities[0]!.id, 'basic'));
    const slots = d.entities[0]!.slots!;
    expect(slots.every((x) => x?.kind === 'basic')).toBe(true);
    expect(slots[1]!.id).toBe(s.entities[0]!.slots![1]!.id); // the existing server is untouched
    expect(d.cash).toBe(s.cash - plan.cost);
  });

  it('stops when the cash runs out', () => {
    const s = stateWith({ cash: 2 * B.cost + 10, racks: [{ x: 1, y: 1 }] });
    const d = ok(fillRack(s, s.entities[0]!.id, 'basic'));
    expect(d.entities[0]!.slots!.filter((x) => x).length).toBe(2);
    expect(d.cash).toBe(10);
  });

  it('servers that do not fit the power wait tripped (N1)', () => {
    const fit = Math.floor(BALANCE.progression.eras[0].mainsW / B.watts);
    const s = stateWith({ cash: 50_000, racks: [{ x: 1, y: 1 }] });
    s.entities[0]!.slots = new Array(fit + 2).fill(null);
    const r = fillRack(s, s.entities[0]!.id, 'basic');
    expect(r.ok && r.warning).toMatch(/waiting for power/);
    if (!r.ok) return;
    const statuses = r.state.entities[0]!.slots!.map((x) => x?.status);
    expect(statuses.filter((x) => x === 'online').length).toBe(fit);
    expect(statuses.filter((x) => x === 'tripped').length).toBe(2);
  });

  it('refuses a full rack, a locked kind and no cash', () => {
    const full = stateWith({ cash: 10_000, racks: [{ x: 1, y: 1, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    expect(fillRackError(full, full.entities[0]!.id, 'basic')).toMatch(/full/);
    const s = stateWith({ cash: 100_000, racks: [{ x: 1, y: 1 }] });
    expect(fillRackError(s, s.entities[0]!.id, 'pro')).toMatch(/Pro Server/);
    const poor = stateWith({ cash: 10, racks: [{ x: 1, y: 1 }] });
    expect(fillRack(poor, poor.entities[0]!.id, 'basic').ok).toBe(false);
  });
});

describe('repairAll', () => {
  it('repairs every failed server, lowest id first, while cash lasts', () => {
    const s = stateWith({
      cash: 0,
      racks: [
        { x: 1, y: 1, servers: [['basic', 'failed'], 'basic', ['basic', 'failed']] },
        { x: 3, y: 1, servers: [['basic', 'failed']] },
      ],
    });
    const each = repairCost(s, 'basic');
    expect(repairAllCost(s)).toBe(3 * each);
    s.cash = 2 * each + 1;
    const r = repairAll(deepFreeze(s));
    expect(r.ok && r.warning).toMatch(/Repaired 2 of 3/);
    if (!r.ok) return;
    const st = (rack: number, slot: number) => r.state.entities[rack]!.slots![slot]!.status;
    expect(st(0, 0)).toBe('repairing');
    expect(st(0, 2)).toBe('repairing');
    expect(st(1, 0)).toBe('failed'); // highest id: no cash left for it
    expect(r.state.cash).toBe(1);
  });

  it('refuses when nothing is failed or nothing is affordable', () => {
    const none = stateWith({ cash: 10_000, racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    expect(repairAll(none).ok).toBe(false);
    const poor = stateWith({ cash: 0, racks: [{ x: 1, y: 1, servers: [['basic', 'failed']] }] });
    expect(repairAll(poor).ok).toBe(false);
  });
});
