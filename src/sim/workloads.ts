// v0.3 rack jobs (DESIGN §14.2): the income of racks that aren't on contracts. Runs in the compute
// step right after contracts (decision T3). Pure.
import { BALANCE } from '../balance';
import { formatMoney } from '../format';
import { rngNext } from '../rng';
import { hasUps, rackJob, type GameState, type Job } from '../state';
import { clampRep, jobCompute, rackCompute } from './contracts';
import { ddosFactor, noteDdos } from './ddos';
import { mods, type Mods } from './modifiers';
import type { TickCtx } from './tick';

const M = BALANCE.mining;
const H = BALANCE.hosting;
const BF = BALANCE.botfarm;
const SC = BALANCE.science;
const TR = BALANCE.training;
const TD = BALANCE.trading;

/** Diminishing returns: effective = c / (1 + c / softCap). */
export function softCapped(compute: number, softCap: number): number {
  return compute / (1 + compute / softCap);
}

export function effectiveMining(compute: number): number {
  return softCapped(compute, M.softCap);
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
/** Hosting compute after any DDoS leak. */
export function hostingCompute(s: GameState, m: Mods = mods(s)): number {
  return jobCompute(s, 'hosting', m) * ddosFactor(s, m);
}

export function hostingServed(s: GameState, m: Mods = mods(s)): number {
  const demand = s.hosting.users * H.computePerUser;
  return demand > 0 ? Math.min(1, hostingCompute(s, m) / demand) : 1;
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
    const fine = BF.fineTicks * income * ctx.mods.raidFineMult; // Insurance (DESIGN §17.2)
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

// ---- Science Grid (DESIGN §15.1) ----

/** Reputation the Science Grid racks earn per tick (decision W3). */
export function scienceRep(s: GameState, m: Mods = mods(s)): number {
  return SC.repPerCompute * softCapped(jobCompute(s, 'science', m), SC.softCap);
}

function stepScience(d: GameState, ctx: TickCtx): number {
  const eff = softCapped(jobCompute(d, 'science', ctx.mods), SC.softCap);
  if (eff <= 0) return 0;
  d.reputation = clampRep(d.reputation + SC.repPerCompute * eff);
  return eff * SC.payPerCompute;
}

// ---- AI Training ----

/** Size of training run number `runs` (0-based), in compute-hours. */
export function trainingTarget(runs: number): number {
  return Math.round(TR.runBase * Math.min(TR.runMaxMult, 1 + TR.runGrowth * runs));
}

export function trainingPayout(target: number): number {
  return target * TR.payPerCompute;
}

/** Progress the training racks add per tick (soft cap). */
export function trainingRate(s: GameState, m: Mods = mods(s)): number {
  return softCapped(jobCompute(s, 'training', m), TR.softCap);
}

/**
 * One run at a time. Progress is saved at every 25% checkpoint. If training compute drops below last
 * tick's (a server tripped, failed, was sold or moved to another job), the run crashes back to the
 * last checkpoint. A finished run pays its lump sum and the next one is bigger.
 */
function stepTraining(d: GameState, ctx: TickCtx): number {
  const t = d.training;
  const compute = jobCompute(d, 'training', ctx.mods);
  if (compute < t.lastCompute && t.progress > t.checkpoint) {
    t.progress = t.checkpoint;
    const pct = Math.round((100 * t.checkpoint) / t.target);
    ctx.events.push({ type: 'toast', level: 'warn', text: `AI training crashed (a training server went offline): rolled back to the ${pct}% checkpoint` });
  }
  t.lastCompute = compute;
  const rate = softCapped(compute, TR.softCap);
  if (rate <= 0) return 0;
  t.progress += rate;
  const step = t.target * TR.checkpointFrac;
  t.checkpoint = Math.max(t.checkpoint, Math.min(t.target, Math.floor(t.progress / step) * step));
  if (t.progress < t.target) return 0;
  const pay = trainingPayout(t.target);
  const overflow = t.progress - t.target;
  t.runs += 1;
  t.target = trainingTarget(t.runs);
  t.progress = Math.min(overflow, t.target * TR.checkpointFrac);
  t.checkpoint = 0;
  ctx.events.push({ type: 'toast', level: 'info', text: `AI training run complete: +${formatMoney(pay)}` });
  return pay;
}

// ---- HFT Trading ----

export function tradingMult(streak: number): number {
  return 1 + ((TD.maxMult - 1) * Math.min(streak, TD.streakFull)) / TD.streakFull;
}

/** Every trading-rack server is online, a UPS is in the room and no DDoS traffic gets through. */
export function tradingHealthy(s: GameState, m: Mods = mods(s)): boolean {
  if (!hasUps(s) || ddosFactor(s, m) < 1) return false;
  return s.entities.every((e) => rackJob(e) !== 'trading' || (e.slots ?? []).every((x) => !x || x.status === 'online'));
}

/** $ this tick at the current streak (no UPS, no pay). */
export function tradingIncome(s: GameState, m: Mods = mods(s)): number {
  if (!hasUps(s)) return 0;
  const mult = tradingHealthy(s, m) ? tradingMult(s.trading.streak) : 1;
  return softCapped(jobCompute(s, 'trading', m) * ddosFactor(s, m), TD.softCap) * TD.basePerCompute * mult;
}

/** Pays at the current streak, then the streak grows if everything stayed up, or resets. */
function stepTrading(d: GameState, ctx: TickCtx): number {
  const tr = d.trading;
  if (jobCompute(d, 'trading', ctx.mods) <= 0) {
    tr.streak = 0;
    return 0;
  }
  const income = tradingIncome(d, ctx.mods);
  if (tradingHealthy(d, ctx.mods)) {
    tr.streak += 1;
  } else {
    if (tr.streak >= TD.lostToastAt) {
      const why = !hasUps(d) ? 'HFT Trading needs a UPS: the streak is lost' : ddosFactor(d, ctx.mods) < 1 ? 'HFT streak lost: DDoS traffic got through' : 'HFT streak lost: a trading server went offline';
      ctx.events.push({ type: 'toast', level: 'warn', text: why });
    }
    tr.streak = 0;
  }
  return income;
}

export function stepWorkloads(d: GameState, ctx: TickCtx): void {
  noteDdos(d, ctx);
  stepMarket(d, ctx);
  const incomes: [Exclude<Job, 'contracts'>, number][] = [
    ['mining', miningIncome(d, ctx.mods)],
    ['hosting', stepHosting(d, ctx)],
    ['botfarm', stepBotfarm(d, ctx)],
    ['science', stepScience(d, ctx)],
    ['training', stepTraining(d, ctx)],
    ['trading', stepTrading(d, ctx)],
  ];
  for (const [job, raw] of incomes) {
    const income = raw * ctx.mods.jobPayMult; // Venture Fund (DESIGN §17.2)
    earn(d, income);
    emitJobIncome(d, ctx, job, income);
    d.jobIncome[job] = income;
  }
}
