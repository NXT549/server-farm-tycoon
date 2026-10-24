// v0.8 energy (DESIGN §22): time-of-use electricity prices and Battery Banks. Runs inside the
// running-costs step (stepCosts), so the tick order is unchanged (hard rule 6). Billing only (EN1):
// nothing here changes power.draw or capacity, so it can never trip a server or cover an overload.
import { BALANCE } from '../balance';
import type { GameState } from '../state';
import { effectiveTier, type Mods } from './modifiers';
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
 * The bill for this tick (DESIGN §22.2). In order: at peak the batteries cover the load up to their
 * rate and what they hold; at night they charge from spare grid capacity at the night price, with
 * efficiency lost on the way in. The rest of the load is bought at the tariff.
 */
export function stepEnergy(d: GameState, ctx: TickCtx): void {
  const B = BALANCE.energy.battery;
  const band = tariffBand(d);
  const price = electricityRate(ctx.mods) * bandMult(band);
  const load = d.power.draw;
  const capacity = batteryCapacity(d);
  const rate = batteryCount(d) * B.rateW;
  let stored = Math.min(d.energy.stored, capacity);
  let grid = load;
  let batteryW = 0;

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
  d.energy.solarW = 0;
  d.energy.batteryW = batteryW;
  d.energy.priceMult = bandMult(band);
  d.energy.lastBill = bill;
  d.energy.saved += load * price - bill;
}
