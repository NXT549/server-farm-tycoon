// v0.7 locations (DESIGN §19.1): ambient air, electricity, contract pay and DDoS by location.
import { describe, expect, it } from 'vitest';
import { expandRoom, foundCompany, locationError, sellCompany, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize, SAVE_VERSION } from '../src/save';
import { filteredStrength } from '../src/sim/ddos';
import { electricityRate } from '../src/sim/energy';
import { ambientOf, effectivePay, mods } from '../src/sim/modifiers';
import { runTicks } from '../src/sim/tick';
import { createInitialState, LOCATION_IDS, type GameState, type LocationId } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const L = BALANCE.locations;
const H = BALANCE.heat;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

function at(location: LocationId, s: GameState = stateWith({ seed: 5 })): GameState {
  return { ...s, location };
}

function sold(): GameState {
  const s = stateWith({ seed: 21, tier: BALANCE.rebirth.minTier as 4, lifetime: 100_000, racks: [{ x: 1, y: 1, servers: ['basic'] }] });
  s.reputation = 60;
  s.contractsCompleted = 30;
  return ok(sellCompany(s));
}

describe('location modifiers', () => {
  it('Hometown is the identity: v0.6 numbers exactly', () => {
    const s = createInitialState(9);
    expect(s.location).toBe('hometown');
    const m = mods(s);
    expect(m.ambient).toBe(H.ambient);
    expect(m.electricityMult).toBe(1);
    expect(m.payMult).toBe(1);
    expect(m.ddosMult).toBe(1);
    expect(s.temps.every((t) => t === H.ambient)).toBe(true);
  });

  it('scales electricity, contract pay and DDoS strength', () => {
    for (const id of LOCATION_IDS) {
      const s = at(id);
      expect(electricityRate(mods(s))).toBeCloseTo(BALANCE.power.electricityPerW * L[id].electricityMult);
      expect(effectivePay(s, { payPerTick: 10 })).toBeCloseTo(10 * L[id].payMult);
      expect(filteredStrength(100, mods(s))).toBeCloseTo(100 * L[id].ddosMult);
    }
  });

  it('a room settles around its own air: Nordic cooler, Desert hotter than Hometown', () => {
    const settle = (id: LocationId) => {
      const s = createInitialState(4, undefined, [], id);
      const placed = stateWith({ seed: 4, racks: [{ x: 2, y: 2, servers: ['basic', 'basic'] }] });
      const room = { ...placed, location: id, temps: s.temps.slice() };
      const after = runTicks(room, 120).state;
      return after.temps[2 * after.roomCols + 2] ?? NaN;
    };
    const home = settle('hometown');
    expect(settle('nordic')).toBeCloseTo(home + L.nordic.ambientDelta, 0);
    expect(settle('desert')).toBeCloseTo(home + L.desert.ambientDelta, 0);
  });

  it('new floor from a room expansion starts at the location air temperature', () => {
    const s = at('nordic', stateWith({ tier: 2, cash: 1e6 }));
    s.temps = s.temps.map(() => ambientOf(s));
    const after = ok(expandRoom(deepFreeze(s)));
    expect(after.temps.every((t) => t === ambientOf(s))).toBe(true);
  });
});

describe('founding at a location', () => {
  it('a new game starts in Hometown; founding after a sale may pick any location', () => {
    expect(createInitialState(1).location).toBe('hometown');
    for (const id of LOCATION_IDS) expect(locationError(id)).toBeNull();
    expect(locationError('mars' as LocationId)).toBe('Unknown location');
  });

  it('the new company is at the chosen location, its room at that air, and the profile remembers it', () => {
    const next = ok(foundCompany(deepFreeze(sold()), 'desert'));
    expect(next.location).toBe('desert');
    expect(next.temps.every((t) => t === H.ambient + L.desert.ambientDelta)).toBe(true);
    expect(next.meta.locations).toEqual(['hometown', 'desert']);
    const again = ok(foundCompany(ok(sellCompany({ ...next, tier: BALANCE.rebirth.minTier as 4, lifetimeEarnings: 100_000 })), 'desert'));
    expect(again.meta.locations).toEqual(['hometown', 'desert']);
  });

  it('defaults to Hometown', () => {
    expect(ok(foundCompany(sold())).location).toBe('hometown');
  });
});

describe('save v7', () => {
  it('migrates a v6 save to Hometown', () => {
    const s = stateWith({ seed: 8, racks: [{ x: 2, y: 2, servers: ['basic'] }] });
    const raw = JSON.parse(serialize(s)) as Record<string, unknown> & { meta: Record<string, unknown> };
    raw.saveVersion = 6;
    delete raw.location;
    delete raw.meta.locations;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.saveVersion).toBe(SAVE_VERSION);
    expect(r.state.location).toBe('hometown');
    expect(r.state.meta.locations).toEqual(['hometown']);
  });

  it('round-trips a Desert company', () => {
    const s = createInitialState(3, undefined, [], 'desert');
    const r = deserialize(serialize(s));
    expect(r.ok && r.state).toEqual(s);
  });
});
