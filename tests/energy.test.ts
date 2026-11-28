// v0.8 energy (DESIGN §22): time-of-use prices and Battery Banks. Billing only (EN1).
import { describe, expect, it } from 'vitest';
import { placeEntity, sellEntity, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize, SAVE_VERSION } from '../src/save';
import { batteryCapacity, daylight, electricityRate, solarW, stepEnergy, tariffBand, tariffMult } from '../src/sim/energy';
import { mods } from '../src/sim/modifiers';
import { runTicks, tick, type TickCtx } from '../src/sim/tick';
import { LOCATION_IDS, type GameState, type Tier } from '../src/state';
import { ACHIEVEMENTS } from '../src/sim/achievements';
import { deepFreeze, stateWith } from './helpers';

const E = BALANCE.energy;
const BAT = E.battery;
const DAY = BALANCE.time.ticksPerDay;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** A state at `hour` of day 2 with `batteries` Battery Banks and the given draw and capacity. */
function at(hour: number, opts: { tier?: Tier; batteries?: number; draw?: number; capacity?: number; stored?: number } = {}): GameState {
  const s = stateWith({ tier: opts.tier ?? (E.tariffFromTier as Tier), entities: Array.from({ length: opts.batteries ?? 0 }, (_, i) => ({ kind: 'battery' as const, x: i, y: 5 })) });
  s.tick = DAY + hour;
  s.power.draw = opts.draw ?? 2000;
  s.power.capacity = opts.capacity ?? 10_000;
  s.energy.stored = opts.stored ?? 0;
  return s;
}

/** Runs only the energy step on a copy (the rest of the tick would move cash too). */
function bill(s: GameState): GameState {
  const d = structuredClone(s);
  const ctx: TickCtx = { events: [], mods: mods(d), cashAtStart: d.cash, earnedAtStart: d.lifetimeEarnings, allServed: true, hadContracts: false };
  stepEnergy(d, ctx);
  return d;
}

const rate = (s: GameState) => electricityRate(mods(s));

describe('time-of-use prices', () => {
  it('Tier 1 pays the flat rate at every hour (identity rule)', () => {
    for (let h = 0; h < DAY; h++) {
      const s = at(h, { tier: 1 });
      expect(tariffBand(s)).toBe('flat');
      const d = bill(s);
      expect(d.energy.lastBill).toBeCloseTo(s.power.draw * BALANCE.power.electricityPerW);
      expect(s.cash - d.cash).toBeCloseTo(d.energy.lastBill);
      expect(d.energy.saved).toBe(0);
    }
  });

  it('from tariffFromTier: night, day and peak prices by the hour', () => {
    const tier = E.tariffFromTier as Tier;
    expect(tariffBand(at(0, { tier }))).toBe('night');
    expect(tariffBand(at(E.nightUntil - 1, { tier }))).toBe('night');
    expect(tariffBand(at(E.nightUntil, { tier }))).toBe('day');
    expect(tariffBand(at(E.peakFrom, { tier }))).toBe('peak');
    expect(tariffBand(at(E.peakUntil - 1, { tier }))).toBe('peak');
    expect(tariffBand(at(E.peakUntil, { tier }))).toBe('day');
    const peak = at(E.peakFrom, { tier });
    expect(bill(peak).energy.lastBill).toBeCloseTo(peak.power.draw * rate(peak) * E.peakMult);
    const night = at(0, { tier });
    expect(bill(night).energy.lastBill).toBeCloseTo(night.power.draw * rate(night) * E.nightMult);
  });

  it('a day averages within 3% of the flat price', () => {
    const s = at(0);
    let sum = 0;
    for (let h = 0; h < DAY; h++) sum += tariffMult(s, h);
    expect(Math.abs(sum / DAY - 1)).toBeLessThan(0.03);
  });
});

describe('Battery Banks', () => {
  it('charge only at night, from spare capacity, at up to their rate, losing efficiency', () => {
    const d = bill(at(1, { batteries: 1, draw: 2000, capacity: 10_000 }));
    expect(d.energy.batteryW).toBe(-BAT.rateW);
    expect(d.energy.stored).toBeCloseTo(BAT.rateW * BAT.efficiency);
    expect(d.energy.gridW).toBe(2000 + BAT.rateW);
    expect(d.power.draw).toBe(2000); // billing only: draw is untouched
    // Only spare capacity: 500W free means 500W of charging.
    const tight = bill(at(1, { batteries: 1, draw: 9_500, capacity: 10_000 }));
    expect(tight.energy.batteryW).toBe(-500);
    // Overloaded rooms don't charge at all.
    expect(bill(at(1, { batteries: 1, draw: 12_000, capacity: 10_000 })).energy.batteryW).toBe(0);
    // Not during the day.
    expect(bill(at(12, { batteries: 1 })).energy.batteryW).toBe(0);
  });

  it('stop charging when full', () => {
    const almost = BAT.storeWh - 100;
    const d = bill(at(2, { batteries: 1, stored: almost }));
    expect(d.energy.stored).toBeCloseTo(BAT.storeWh);
    expect(-d.energy.batteryW).toBeCloseTo(100 / BAT.efficiency);
  });

  it('discharge only at peak, capped by rate, what they hold and the load', () => {
    const s = at(E.peakFrom, { batteries: 1, draw: 5000, stored: BAT.storeWh });
    const d = bill(s);
    expect(d.energy.batteryW).toBe(BAT.rateW);
    expect(d.energy.gridW).toBe(5000 - BAT.rateW);
    expect(d.energy.lastBill).toBeCloseTo((5000 - BAT.rateW) * rate(s) * E.peakMult);
    expect(d.energy.saved).toBeCloseTo(BAT.rateW * rate(s) * E.peakMult);
    expect(bill(at(E.peakFrom, { batteries: 1, draw: 5000, stored: 400 })).energy.batteryW).toBe(400);
    expect(bill(at(E.peakFrom, { batteries: 1, draw: 1000, stored: BAT.storeWh })).energy.batteryW).toBe(1000);
    expect(bill(at(12, { batteries: 1, stored: BAT.storeWh })).energy.batteryW).toBe(0);
  });

  it('hours on the peak price with a load count as experience (they teach Battery Banks, RT1)', () => {
    const peak = at(E.peakFrom, { draw: 1000 });
    expect(bill(peak).exp.peakTariffHours).toBe(peak.exp.peakTariffHours + 1);
    const day = at(12, { draw: 1000 });
    expect(bill(day).exp.peakTariffHours).toBe(day.exp.peakTariffHours);
    const idle = at(E.peakFrom, { draw: 0 });
    expect(bill(idle).exp.peakTariffHours).toBe(idle.exp.peakTariffHours);
  });

  it('share one pool: two batteries hold and move twice as much', () => {
    const s = at(1, { batteries: 2, draw: 0, capacity: 20_000 });
    expect(batteryCapacity(s)).toBe(2 * BAT.storeWh);
    expect(bill(s).energy.batteryW).toBe(-2 * BAT.rateW);
  });

  it('selling one caps the pool at what is left', () => {
    const s = at(1, { batteries: 2, stored: 2 * BAT.storeWh });
    const id = s.entities.find((e) => e.kind === 'battery')?.id ?? -1;
    const after = ok(sellEntity(deepFreeze(s), id));
    expect(after.energy.stored).toBe(BAT.storeWh);
  });

  it('need their tech (learned from the peak price), then place like anything else (DESIGN §25.2)', () => {
    const s = stateWith({ tier: BALANCE.tech.battery.era as Tier, cash: 100_000 });
    expect(placeEntity(s, 'battery', 0, 0).ok).toBe(false);
    s.tech.push('battery');
    const placed = ok(placeEntity(deepFreeze(s), 'battery', 0, 0));
    expect(placed.entities.some((e) => e.kind === 'battery')).toBe(true);
    expect(placed.power.draw).toBe(0);
    expect(placed.exp.batteries).toBe(s.exp.batteries + 1); // teaches Rooftop Solar (RT1)
  });

  it('a battery in use saves money against the tariff once its first fill is spent, and stays deterministic', () => {
    const s = stateWith({ tier: E.tariffFromTier as Tier, cash: 50_000, racks: [{ x: 1, y: 1, servers: ['basic', 'basic', 'basic', 'basic'] }], entities: [{ kind: 'battery', x: 3, y: 1 }, { kind: 'pdu', x: 4, y: 1 }] });
    // The first night fills the whole battery but this small room uses only part of it at peak, so give it three days.
    const a = runTicks(deepFreeze(s), 3 * DAY).state;
    const b = runTicks(s, 3 * DAY).state;
    expect(a.energy).toEqual(b.energy);
    expect(a.cash).toBe(b.cash);
    expect(a.energy.saved).toBeGreaterThan(0);
    // The battery never changes the power numbers the trip rules use.
    const one = tick(s).state;
    expect(one.power.draw).toBe(4 * BALANCE.servers.basic.watts);
  });
});

describe('save v8', () => {
  it('round-trips the energy pool', () => {
    const s = at(1, { batteries: 1, stored: 1234 });
    const r = deserialize(serialize(s));
    expect(r.ok && r.state.energy.stored).toBe(1234);
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(8);
  });

  it('migrates a v7 save with an empty pool', () => {
    const s = stateWith({});
    const { energy: _drop, ...rest } = s;
    const r = deserialize(JSON.stringify({ ...rest, saveVersion: 7 }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.saveVersion).toBe(SAVE_VERSION);
    expect(r.state.energy).toEqual({ stored: 0, gridW: 0, solarW: 0, batteryW: 0, priceMult: 1, lastBill: 0, saved: 0 });
  });
});

describe('Rooftop Solar', () => {
  const U = BALANCE.upgrades.solar;
  const withSolar = (s: GameState, level: number): GameState => ({ ...s, upgrades: { ...s.upgrades, solar: level } });

  it('level 0 makes nothing (identity rule)', () => {
    expect(mods(stateWith({})).solarPeakW).toBe(0);
    expect(bill(at(12)).energy.solarW).toBe(0);
  });

  it('follows the sun: nothing at night, the full level at noon, an arch in between', () => {
    const noon = (E.sunrise + E.sunset) / 2;
    expect(daylight(E.sunrise)).toBe(0);
    expect(daylight(E.sunset)).toBe(0);
    expect(daylight(2)).toBe(0);
    expect(daylight(noon)).toBeCloseTo(1);
    expect(daylight(noon - 3)).toBeCloseTo(daylight(noon + 3));
    const s = withSolar(at(noon), 2);
    expect(solarW(s)).toBeCloseTo(2 * U.perLevel);
    expect(solarW(withSolar(at(1), 5))).toBe(0);
  });

  it('powers the room first, so the grid bill drops', () => {
    const s = withSolar(at(12, { draw: 5000 }), 2);
    const d = bill(s);
    expect(d.energy.solarW).toBeCloseTo(2 * U.perLevel);
    expect(d.energy.gridW).toBeCloseTo(5000 - 2 * U.perLevel);
    expect(d.energy.lastBill).toBeCloseTo((5000 - 2 * U.perLevel) * rate(s));
    expect(d.energy.saved).toBeCloseTo(2 * U.perLevel * rate(s));
  });

  it('spare sun charges the batteries with efficiency; the rest is wasted, never paid out', () => {
    const s = withSolar(at(12, { batteries: 1, draw: 1000 }), 5);
    const d = bill(s);
    const spare = 5 * U.perLevel - 1000;
    const into = Math.min(spare, BAT.rateW);
    expect(d.energy.gridW).toBe(0);
    expect(d.energy.lastBill).toBe(0);
    expect(d.energy.batteryW).toBeCloseTo(-into);
    expect(d.energy.stored).toBeCloseTo(into * BAT.efficiency);
    expect(s.cash - d.cash).toBe(0); // no money back for the wasted part
  });

  it('works at Tier 1 too, before time-of-use prices', () => {
    const s = withSolar(at(12, { tier: 1, draw: 3000 }), 1);
    expect(bill(s).energy.lastBill).toBeCloseTo((3000 - U.perLevel) * BALANCE.power.electricityPerW);
  });

  it('scales with the location', () => {
    for (const id of LOCATION_IDS) {
      const s = { ...withSolar(stateWith({}), 1), location: id };
      expect(mods(s).solarPeakW).toBeCloseTo(U.perLevel * BALANCE.locations[id].solarMult);
    }
    expect(BALANCE.locations.desert.solarMult).toBeGreaterThan(BALANCE.locations.hometown.solarMult);
    expect(BALANCE.locations.nordic.solarMult).toBeLessThan(BALANCE.locations.metro.solarMult);
  });

  it('a save from M39 without the solar upgrade loads at level 0', () => {
    const s = stateWith({});
    const { solar: _drop, ...upgrades } = s.upgrades;
    const r = deserialize(JSON.stringify({ ...s, upgrades }));
    expect(r.ok && r.state.upgrades.solar).toBe(0);
  });
});

describe('Off the Grid achievement', () => {
  const def = ACHIEVEMENTS.find((a) => a.id === 'offTheGrid');
  const W = BALANCE.achievements.offGridW;

  it('needs the threshold draw with no grid power bought', () => {
    expect(def).toBeDefined();
    const s = stateWith({});
    s.power.draw = W;
    s.energy.gridW = 0;
    expect(def?.done(s)).toBe(true);
    s.energy.gridW = 50;
    expect(def?.done(s)).toBe(false);
    s.energy.gridW = 0;
    s.power.draw = W - 1;
    expect(def?.done(s)).toBe(false);
  });

  it('unlocks in a real tick when solar covers a big room at noon', () => {
    const s = stateWith({ tier: 2, racks: [0, 1, 2, 3, 4].map((x) => ({ x: x * 2, y: 1, servers: ['basic', 'basic', 'basic', 'basic'] as const })), entities: [{ kind: 'pdu', x: 1, y: 3 }, { kind: 'pdu', x: 3, y: 3 }] });
    s.upgrades.solar = BALANCE.upgrades.solar.max;
    s.tick = DAY + 11;
    const after = tick(s).state;
    expect(after.power.draw).toBeGreaterThanOrEqual(W);
    expect(after.meta.achievements).toContain('offTheGrid');
  });
});
