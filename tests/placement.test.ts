import { describe, expect, it } from 'vitest';
import { expandCost, expandRoom, placeEntity, sellEntity, setSpeed } from '../src/actions';
import { BALANCE } from '../src/balance';
import { ACHIEVEMENTS } from '../src/sim/achievements';
import { MAX_TIER } from '../src/sim/modifiers';
import { createInitialState, entityAt, type GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

function ok(r: ReturnType<typeof placeEntity>): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

describe('placement (spec §5)', () => {
  it('places on an empty floor tile and charges the cost', () => {
    const s = deepFreeze(stateWith({}));
    const next = ok(placeEntity(s, 'rack', 2, 3));
    expect(next.cash).toBe(s.cash - BALANCE.entities.rack.cost);
    const rack = entityAt(next, 2, 3);
    expect(rack?.kind).toBe('rack');
    expect(rack?.slots).toEqual([null, null, null, null]);
    expect(s.entities).toHaveLength(0); // input untouched
  });

  it('rejects walls / out-of-room tiles', () => {
    const s = createInitialState(1);
    for (const [x, y] of [[-1, 0], [0, -1], [s.roomCols, 0], [0, s.roomRows], [1.5, 1]]) {
      const r = placeEntity(s, 'fanWall', x!, y!);
      expect(r.ok).toBe(false);
    }
  });

  it('rejects occupied tiles', () => {
    const s = ok(placeEntity(stateWith({}), 'rack', 0, 0));
    const r = placeEntity(s, 'pdu', 0, 0);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/occupied/);
  });

  it('rejects unaffordable items and never takes cash below zero', () => {
    const s = stateWith({ cash: 699 });
    const r = placeEntity(s, 'fanWall', 0, 0);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/Not enough cash/);
    const exact = ok(placeEntity(stateWith({ cash: 700 }), 'fanWall', 0, 0));
    expect(exact.cash).toBe(0);
  });

  it('rejects locked items until era and tech allow them (or unlock-all)', () => {
    const rich = stateWith({ cash: 100_000 });
    expect(placeEntity(rich, 'crac', 0, 0).ok).toBe(false);
    expect(placeEntity(rich, 'ups', 0, 0).ok).toBe(false);
    expect(placeEntity(stateWith({ cash: 100_000, tier: 3 }), 'crac', 0, 0).ok).toBe(false);
    expect(placeEntity(stateWith({ cash: 100_000, tier: 3, tech: ['crac'] }), 'crac', 0, 0).ok).toBe(true);
    const unlocked = structuredClone(rich);
    unlocked.flags.unlockAll = true;
    expect(placeEntity(unlocked, 'crac', 0, 0).ok).toBe(true);
    expect(unlocked.lifetimeEarnings).toBe(0);
  });
});

describe('selling (spec §5)', () => {
  it('refunds 50% of the price', () => {
    const s = ok(placeEntity(stateWith({}), 'pdu', 1, 1));
    const id = entityAt(s, 1, 1)!.id;
    const sold = ok(sellEntity(deepFreeze(s), id));
    expect(sold.cash).toBe(s.cash + BALANCE.entities.pdu.cost / 2);
    expect(sold.entities).toHaveLength(0);
  });

  it('selling a rack also sells its servers at 50% each', () => {
    const s = stateWith({ cash: 0, racks: [{ x: 0, y: 0, servers: ['basic', 'pro', null, 'basic'] }] });
    const id = s.entities[0]!.id;
    const sold = ok(sellEntity(s, id));
    const B = BALANCE;
    expect(sold.cash).toBe((B.entities.rack.cost + 2 * B.servers.basic.cost + B.servers.pro.cost) / 2);
  });

  it('rejects selling something that does not exist', () => {
    expect(sellEntity(createInitialState(1), 999).ok).toBe(false);
  });
});

describe('room expansion (spec §4)', () => {
  it('adds 4 columns, costs $4,000 then ×1.8, and keeps temps aligned', () => {
    let s = stateWith({ tier: 3, cash: 1_000_000 }); // v2.0: the Basement can't be expanded; v2.2: the Data Hall, so the second block fits whole too
    s.temps[1 * s.roomCols + 9] = 40; // tile (9,1)
    expect(expandCost(s)).toBe(4000);
    s = ok(expandRoom(s));
    expect(s.roomCols).toBe(14);
    expect(s.cash).toBe(1_000_000 - 4000);
    expect(s.temps).toHaveLength(14 * s.roomRows);
    expect(s.temps[1 * 14 + 9]).toBe(40);
    expect(s.temps[1 * 14 + 13]).toBe(BALANCE.heat.ambient);
    expect(expandCost(s)).toBe(7200);
  });

  it('stops at 30 columns at the top tier', () => {
    let s = stateWith({ cash: 10_000_000, tier: 6 });
    for (let i = 0; i < 5; i++) s = ok(expandRoom(s));
    expect(s.roomCols).toBe(30);
    expect(expandRoom(s).ok).toBe(false);
  });

  it('requires enough cash', () => {
    expect(expandRoom(stateWith({ cash: 3999 })).ok).toBe(false);
  });

  it('the last expansion grows to the cap when a full block does not fit (regression: Full Floor)', () => {
    const top = BALANCE.progression.eras[MAX_TIER - 1];
    if (!top) throw new Error('no top era');
    const cap = top.roomMaxCols;
    let s = stateWith({ cash: 10_000_000, tier: MAX_TIER });
    s.roomCols = cap - BALANCE.room.expandCols / 2; // e.g. 28: expanded once in the Data Hall
    s.temps = new Array(s.roomCols * s.roomRows).fill(BALANCE.heat.ambient);
    s.expansions = 3;
    const full = Math.round(BALANCE.room.expandBaseCost * BALANCE.room.expandMult ** s.expansions);
    expect(expandCost(s)).toBe(Math.round(full / 2)); // half a block, half the price
    s = ok(expandRoom(s));
    expect(s.roomCols).toBe(cap);
    expect(s.temps).toHaveLength(cap * s.roomRows);
    expect(expandRoom(s).ok).toBe(false);
    expect(ACHIEVEMENTS.find((a) => a.id === 'fullFloor')?.done(s)).toBe(true);
  });
});

describe('speed action', () => {
  it('sets speed and ticks the unpause hint', () => {
    const s = ok(setSpeed(createInitialState(1), 2));
    expect(s.speed).toBe(2);
    expect(s.flags.hints.unpaused).toBe(true);
  });
});
