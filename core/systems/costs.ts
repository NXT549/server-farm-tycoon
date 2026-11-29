// Tick step 5, running costs (spec §6.5). Four parts in a fixed order: HQ's electricity at the
// hour's price after solar and batteries, then the remote sites' power (both in the hour's bill),
// then Research's salaries (M94), then the loan instalment from this tick's earnings. Ported from src/sim/economy.ts (stepCosts),
// src/sim/energy.ts (stepEnergy) and src/sim/sites.ts (stepSiteCosts).
import { BALANCE } from '../../content/index';
import { addExp } from '../ops/exp';
import type { System, TickCtx } from '../pipeline';
import { bandMult, batteryCapacity, batteryCount, electricityRate, solarW, tariffBand } from '../queries/energy';
import { payroll } from '../queries/research';
import { siteCostPerHour } from '../queries/sites';
import type { Game } from '../types/index';

/**
 * The bill for this tick (decisions EN1–EN3). Solar covers the load and its surplus charges the
 * batteries (the rest is wasted, never sold); at peak the batteries cover what's left up to their
 * rate and what they hold; at night they charge from spare capacity at the night price, losing
 * efficiency on the way in. The rest of the load is bought at the tariff.
 */
function stepEnergy(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const B = BALANCE.energy.battery;
  const band = tariffBand(w);
  const price = electricityRate(ctx.mods) * bandMult(band);
  const load = w.power.draw;
  const capacity = batteryCapacity(g);
  let rate = batteryCount(g) * B.rateW;
  let stored = Math.min(w.energy.stored, capacity);
  const sun = solarW(w, ctx.mods);
  let grid = Math.max(0, load - sun);
  let batteryW = 0;

  const surplus = Math.max(0, sun - load);
  const fromSun = Math.min(surplus, rate, (capacity - stored) / B.efficiency);
  if (fromSun > 0) {
    stored += fromSun * B.efficiency;
    rate -= fromSun;
    batteryW -= fromSun;
  }

  if (band === 'peak' && load > 0) addExp(w, 'peakTariffHours', 1); // teaches Battery Banks
  if (band === 'peak') {
    const out = Math.min(rate, stored, grid);
    stored -= out;
    grid -= out;
    batteryW += out;
  } else if (band === 'night') {
    const spare = Math.max(0, w.power.capacity - load);
    const charge = Math.min(rate, (capacity - stored) / B.efficiency, spare);
    stored += charge * B.efficiency;
    grid += charge;
    batteryW -= charge;
  }

  const bill = grid * price;
  w.cash -= bill;
  w.energy.stored = stored;
  w.energy.last = { gridW: grid, solarW: sun, batteryW, priceMult: bandMult(band), bill };
  w.energy.saved += load * price - bill;
}

/** The sites' power joins the hour's bill, so anything budgeting from it (the autopilots' reserve) counts it. */
function stepSiteCosts(g: Game, ctx: TickCtx): void {
  const w = g.world;
  let bill = 0;
  for (const site of w.sites) bill += siteCostPerHour(w, site, ctx.mods);
  w.cash -= bill;
  w.energy.last.bill += bill;
}

/** Research's staff are paid by the hour, with the bills (M94, DESIGN §27.8.2; TK2: after the sites' power). */
function stepSalaries(g: Game): void {
  const w = g.world;
  if (w.research.staff.length) w.cash -= payroll(w);
}

/**
 * The bank (decision BK2): repayShare of everything earned this tick goes to the loan until it's
 * paid. No earnings, no repayment, so the loan alone never pushes cash below $0.
 */
function stepLoan(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const loan = w.bank.loan;
  if (!loan) return;
  const earned = w.lifetimeEarnings - ctx.earnedAtStart;
  if (earned <= 0) return;
  const pay = Math.min(loan.owed, earned * BALANCE.bank.repayShare);
  w.cash -= pay;
  loan.owed -= pay;
  if (loan.owed <= 0) {
    w.bank.loan = null;
    w.bank.repaid += 1;
    ctx.events.push({ t: 'loan.repaid' });
  }
}

export const costs: System = {
  name: 'costs',
  step(g, ctx) {
    stepEnergy(g, ctx);
    stepSiteCosts(g, ctx);
    stepSalaries(g);
    stepLoan(g, ctx);
  },
};
