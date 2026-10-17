// v0.3 rack jobs (DESIGN §14.2): the income of racks that aren't on contracts. Runs in the compute
// step right after contracts (decision T3). Pure.
import { BALANCE } from '../balance';
import { rngNext } from '../rng';
import type { GameState } from '../state';
import { jobCompute, rackCompute } from './contracts';
import { mods, type Mods } from './modifiers';
import type { TickCtx } from './tick';

const M = BALANCE.mining;

/** Diminishing returns on mining: effective = c / (1 + c / softCap). */
export function effectiveMining(compute: number): number {
  return compute / (1 + compute / M.softCap);
}

/** $ per tick the mining racks make at the current price. */
export function miningIncome(s: GameState, m: Mods = mods(s)): number {
  return s.market.price * effectiveMining(jobCompute(s, 'mining', m));
}

/**
 * Coin price walk on the market's own RNG stream, so mining never shifts the main game's randomness.
 * Each tick: revert toward base and wobble; at each day boundary a chance of a boom or a crash.
 */
export function stepMarket(d: GameState, ctx: TickCtx): void {
  const mk = d.market;
  let price = mk.price + M.reversion * (M.base - mk.price) + mk.price * M.volatility * (2 * rngNext(mk.rng) - 1);
  const perDay = BALANCE.time.ticksPerDay;
  if (d.tick % perDay === perDay - 1) {
    const roll = rngNext(mk.rng);
    if (roll < M.boomChance) {
      price *= M.boomMult;
      if (jobCompute(d, 'mining', ctx.mods) > 0) ctx.events.push({ type: 'toast', level: 'info', text: 'Crypto boom! The coin price jumped' });
    } else if (roll < M.boomChance + M.crashChance) {
      price *= M.crashMult;
      if (jobCompute(d, 'mining', ctx.mods) > 0) ctx.events.push({ type: 'toast', level: 'warn', text: 'Crypto crash! The coin price halved' });
    }
  }
  mk.price = Math.min(M.max, Math.max(M.min, price));
  mk.history.push(mk.price);
  if (mk.history.length > M.historyLen) mk.history.shift();
}

/** Credits job income (all of it counts as lifetime earnings: decision W2). */
function earn(d: GameState, amount: number): void {
  d.cash += amount;
  d.lifetimeEarnings += amount;
}

/** Floating "+$" text per rack doing `job`, split by its share of that job's compute. */
function emitJobIncome(d: GameState, ctx: TickCtx, job: 'mining', income: number): void {
  const total = jobCompute(d, job, ctx.mods);
  if (income <= 0 || total <= 0) return;
  for (const e of d.entities) {
    if (e.job !== job) continue;
    const c = rackCompute(d, e, ctx.mods);
    if (c > 0) ctx.events.push({ type: 'income', rackId: e.id, amount: (income * c) / total });
  }
}

export function stepWorkloads(d: GameState, ctx: TickCtx): void {
  stepMarket(d, ctx);
  const mining = miningIncome(d, ctx.mods);
  earn(d, mining);
  emitJobIncome(d, ctx, 'mining', mining);
  d.jobIncome.mining = mining;
}
