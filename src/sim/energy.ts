// v0.8 energy (DESIGN §22): time-of-use electricity prices, Battery Banks and Rooftop Solar. Runs
// inside the running-costs step (stepCosts), so the tick order is unchanged (hard rule 6). Billing
// only (EN1): nothing here changes power.draw or capacity, so it can never trip a server or cover
// an overload.
import { BALANCE } from '../balance';
import type { GameState } from '../state';
import { effectiveTier, mods, type Mods } from './modifiers';
import type { TickCtx } from './tick';

export type TariffBand = 'flat' | 'night' | 'day' | 'peak';

export function hourOf(tick: number): number {
  return tick % BALANCE.time.ticksPerDay;
}

/** Time-of-use prices start at tariffFromTier; below it every hour costs the flat rate (identity rule). */
export function tariffOn(s: GameState): boolean {
  return effectiveTier(s) >= BALANCE.energy.tariffFromTier;
}

export function tariffBand(s: GameState, tick: number = s.tick): TariffBand {
  if (!tariffOn(s)) return 'flat';
  const E = BALANCE.energy;
  const hour = hourOf(tick);
  if (hour < E.nightUntil) return 'night';
  if (hour >= E.peakFrom && hour < E.peakUntil) return 'peak';
  return 'day';
}

export function bandMult(band: TariffBand): number {
  return band === 'night' ? BALANCE.energy.nightMult : band === 'peak' ? BALANCE.energy.peakMult : 1;
}

export function tariffMult(s: GameState, tick: number = s.tick): number {
  return bandMult(tariffBand(s, tick));
}

/** $ per watt per tick before the tariff: Energy Deal, Solar Subsidies and the location. */
export function electricityRate(m: Mods): number {
  return BALANCE.power.electricityPerW * m.electricityMult;
}

/** Share of noon sunshine at `hour` (0–1): a sine arch from sunrise to sunset, 0 at night (§22.4). */
export function daylight(hour: number): number {
  const { sunrise, sunset } = BALANCE.energy;
  if (hour <= sunrise || hour >= sunset) return 0;
  return Math.sin((Math.PI * (hour - sunrise)) / (sunset - sunrise));
}

/** Rooftop Solar output in W at `tick` (0 with no panels). */
export function solarW(s: GameState, m: Mods = mods(s), tick: number = s.tick): number {
  return m.solarPeakW * daylight(hourOf(tick));
}

export function batteryCount(s: GameState): number {
  return s.entities.filter((e) => e.kind === 'battery').length;
}

/** Wh every Battery Bank holds together (they share one pool). */
export function batteryCapacity(s: GameState): number {
  return batteryCount(s) * BALANCE.energy.battery.storeWh;
}

export type BatteryMode = 'charging' | 'discharging' | 'idle';

export function batteryMode(s: GameState): BatteryMode {
  const w = s.energy.batteryW;
  return w < 0 ? 'charging' : w > 0 ? 'discharging' : 'idle';
}

/**
 * The bill for this tick (DESIGN §22.2, §22.4). In order: solar covers the load and its surplus
 * charges the batteries (the rest is wasted, never sold); at peak the batteries cover what's left
 * up to their rate and what they hold; at night they charge from spare grid capacity at the night
 * price. Charging loses efficiency on the way in. The rest of the load is bought at the tariff.
 */
export function stepEnergy(d: GameState, ctx: TickCtx): void {
  const B = BALANCE.energy.battery;
  const band = tariffBand(d);
  const price = electricityRate(ctx.mods) * bandMult(band);
  const load = d.power.draw;
  const capacity = batteryCapacity(d);
  let rate = batteryCount(d) * B.rateW;
  let stored = Math.min(d.energy.stored, capacity);
  const sun = solarW(d, ctx.mods);
  let grid = Math.max(0, load - sun);
  let batteryW = 0;

  const surplus = Math.max(0, sun - load);
  const fromSun = Math.min(surplus, rate, (capacity - stored) / B.efficiency);
  if (fromSun > 0) {
    stored += fromSun * B.efficiency;
    rate -= fromSun;
    batteryW -= fromSun;
  }

  if (band === 'peak' && load > 0) d.exp.peakTariffHours += 1; // teaches Battery Banks (DESIGN §25.2)
  if (band === 'peak') {
    const out = Math.min(rate, stored, grid);
    stored -= out;
    grid -= out;
    batteryW += out;
  } else if (band === 'night') {
    const spare = Math.max(0, d.power.capacity - load);
    const charge = Math.min(rate, (capacity - stored) / B.efficiency, spare);
    stored += charge * B.efficiency;
    grid += charge;
    batteryW -= charge;
  }

  const bill = grid * price;
  d.cash -= bill;
  d.energy.stored = stored;
  d.energy.gridW = grid;
  d.energy.solarW = sun;
  d.energy.batteryW = batteryW;
  d.energy.priceMult = bandMult(band);
  d.energy.lastBill = bill;
  d.energy.saved += load * price - bill;
}
