// Energy, read-only (decisions EN1–EN3): time-of-use prices, Rooftop Solar and the shared battery
// pool. Billing only: nothing here changes draw or capacity. Ported from src/sim/energy.ts.
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import { effectiveEra, type Mods } from '../derived/mods';
import type { Game, World } from '../types/index';

const E = BALANCE.energy;

export type TariffBand = 'flat' | 'night' | 'day' | 'peak';

export function hourOf(tick: number): number {
  return tick % BALANCE.time.ticksPerDay;
}

/** Time-of-use prices start in their era; before it every hour costs the flat rate (identity rule). */
export function tariffOn(w: World): boolean {
  return effectiveEra(w) >= E.tariffFromTier;
}

export function tariffBand(w: World, tick: number = w.tick): TariffBand {
  if (!tariffOn(w)) return 'flat';
  const hour = hourOf(tick);
  if (hour < E.nightUntil) return 'night';
  if (hour >= E.peakFrom && hour < E.peakUntil) return 'peak';
  return 'day';
}

export function bandMult(band: TariffBand): number {
  return band === 'night' ? E.nightMult : band === 'peak' ? E.peakMult : 1;
}

export function tariffMult(w: World, tick: number = w.tick): number {
  return bandMult(tariffBand(w, tick));
}

/** $ per watt per tick before the tariff: Energy Deal, Solar Subsidies, the location, the Grow course. */
export function electricityRate(m: Mods): number {
  return BALANCE.power.electricityPerW * m.electricityMult;
}

/** Share of noon sunshine at `hour` (0–1): a sine arch from sunrise to sunset, 0 at night. */
export function daylight(hour: number): number {
  const { sunrise, sunset } = E;
  if (hour <= sunrise || hour >= sunset) return 0;
  return Math.sin((Math.PI * (hour - sunrise)) / (sunset - sunrise));
}

/** Rooftop Solar output in W at `tick` (0 with no panels). */
export function solarW(w: World, m: Mods, tick: number = w.tick): number {
  return m.solarPeakW * daylight(hourOf(tick));
}

export function batteryCount(g: Game): number {
  let n = 0;
  for (const e of derive(g).entities) if (e.kind === 'battery') n++;
  return n;
}

/** Wh every Battery Bank holds together (they share one pool). */
export function batteryCapacity(g: Game): number {
  return batteryCount(g) * E.battery.storeWh;
}

export type BatteryMode = 'charging' | 'discharging' | 'idle';

export function batteryMode(w: World): BatteryMode {
  const b = w.energy.last.batteryW;
  return b < 0 ? 'charging' : b > 0 ? 'discharging' : 'idle';
}
