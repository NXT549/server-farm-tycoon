// v0.3 rack jobs (DESIGN §14.2): the income of racks that aren't on contracts. Runs in the compute
// step right after contracts (decision T3). Pure.
import { BALANCE } from '../balance';
import { formatMoney } from '../format';
import { rngNext } from '../rng';
import type { GameState, Job } from '../state';
import { clampRep, jobCompute, rackCompute } from './contracts';
import { mods, type Mods } from './modifiers';
import type { TickCtx } from './tick';

const M = BALANCE.mining;
const H = BALANCE.hosting;
const BF = BALANCE.botfarm;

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
function emitJobIncome(d: GameState, ctx: TickCtx, job: Exclude<Job, 'contracts'>, income: number): void {
  const total = jobCompute(d, job, ctx.mods);
  if (income <= 0 || total <= 0) return;
  for (const e of d.entities) {
    if (e.job !== job) continue;
    const c = rackCompute(d, e, ctx.mods);
    if (c > 0) ctx.events.push({ type: 'income', rackId: e.id, amount: (income * c) / total });
  }
}

// ---- Own hosting ----

/** The most users your service can reach: grows with reputation. */
export function hostingCap(s: GameState): number {
  return H.marketCap + s.reputation * H.capPerRep;
}

/** Share of user demand the hosting racks cover this tick (1 when there are no users). */
export function hostingServed(s: GameState, m: Mods = mods(s)): number {
  const demand = s.hosting.users * H.computePerUser;
  return demand > 0 ? Math.min(1, jobCompute(s, 'hosting', m) / demand) : 1;
}

/**
 * Users pay for the share you serve. Fully served, the base grows (a steady inflow plus logistic
 * growth toward the cap); short of compute, users leave in proportion to the shortfall.
 */
function stepHosting(d: GameState, ctx: TickCtx): number {
  const compute = jobCompute(d, 'hosting', ctx.mods);
  const h = d.hosting;
  if (compute <= 0 && h.users <= 0) return 0;
  const f = hostingServed(d, ctx.mods);
  const income = h.users * f * H.payPerUser;
  if (f >= 1) {
    const cap = hostingCap(d);
    h.users = Math.min(cap, h.users + H.inflow + H.growth * h.users * Math.max(0, 1 - h.users / cap));
  } else {
    h.users = Math.max(0, h.users - H.churn * (1 - f) * h.users);
  }
  return income;
}

// ---- Bot farm ----

export function botfarmIncome(s: GameState, m: Mods = mods(s)): number {
  return jobCompute(s, 'botfarm', m) * BF.payPerCompute;
}

/** Chance of a raid at the next day boundary. */
export function raidChance(s: GameState): number {
  return (s.botfarm.suspicion / BF.maxSuspicion) ** 2 * BF.raidChanceMax;
}

/**
 * Suspicion builds with bot compute and decays slowly. At each day boundary a raid may happen:
 * a fine, lost reputation, every bot-farm server seized (failed) and suspicion reset.
 * The roll uses the main RNG only while there is suspicion, so games without a farm are unchanged.
 */
function stepBotfarm(d: GameState, ctx: TickCtx): number {
  const b = d.botfarm;
  const compute = jobCompute(d, 'botfarm', ctx.mods);
  const income = botfarmIncome(d, ctx.mods);
  const before = b.suspicion;
  b.suspicion = Math.min(BF.maxSuspicion, Math.max(0, b.suspicion + BF.suspicionPerCompute * compute - BF.decay));
  for (const at of BF.warnAt) {
    if (before < at && b.suspicion >= at) {
      ctx.events.push({ type: 'toast', level: 'warn', text: `Bot farm suspicion is ${at}%: raids are getting likely` });
    }
  }
  const perDay = BALANCE.time.ticksPerDay;
  if (b.suspicion > 0 && d.tick % perDay === perDay - 1 && rngNext(d.rng) < raidChance(d)) {
    const fine = BF.fineTicks * income;
    d.cash -= fine;
    d.reputation = clampRep(d.reputation - BF.repLoss);
    for (const e of d.entities) {
      if (e.job !== 'botfarm') continue;
      for (const server of e.slots ?? []) {
        if (server && server.status !== 'failed') {
          server.status = 'failed';
          server.timer = 0;
        }
      }
      ctx.events.push({ type: 'serverFailed', rackId: e.id });
    }
    b.suspicion = 0;
    b.raids += 1;
    const text = `Police raid on your bot farm! Fined ${formatMoney(fine)}, −${BF.repLoss} rep, bot servers seized`;
    d.events.log.push({ tick: d.tick, text });
    if (d.events.log.length > BALANCE.events.logSize) d.events.log.shift();
    ctx.events.push({ type: 'toast', level: 'bad', text });
  }
  return income;
}

export function stepWorkloads(d: GameState, ctx: TickCtx): void {
  stepMarket(d, ctx);
  const incomes: [Exclude<Job, 'contracts'>, number][] = [
    ['mining', miningIncome(d, ctx.mods)],
    ['hosting', stepHosting(d, ctx)],
    ['botfarm', stepBotfarm(d, ctx)],
  ];
  for (const [job, income] of incomes) {
    earn(d, income);
    emitJobIncome(d, ctx, job, income);
    d.jobIncome[job] = income;
  }
}
