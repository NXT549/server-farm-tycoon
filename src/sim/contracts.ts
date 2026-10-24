// §6.4 Compute & contracts, §7 offers/reputation/slots.
import { BALANCE } from '../balance';
import { generateClientName } from '../entities';
import { formatMoney } from '../format';
import { rngInt, rngNext, rngRange } from '../rng';
import { rackJob, type ClientType, type Contract, type GameState, type Job, type Offer } from '../state';
import { ddosFactor } from './ddos';
import { effectiveTier } from './modifiers';
import { effectivePay, mods, placedStats, type Mods } from './modifiers';
import type { TickCtx } from './tick';

const C = BALANCE.contracts;

export function clampRep(rep: number): number {
  return Math.min(C.repMax, Math.max(C.repMin, rep));
}

/** Active-contract slots come from the company tier (decision U2, replacing §7's lifetime curve). */
export function contractSlots(s: GameState): number {
  return mods(s).slots;
}

const CT = BALANCE.clientTypes;
const ST = BALANCE.streaming;

/** Streaming demand multiplier for an hour of the day (DESIGN §14.3). */
export function streamingMult(hour: number): number {
  if (hour >= ST.eveningFrom) return ST.eveningMult;
  if (hour < ST.nightUntil) return ST.nightMult;
  return 1;
}

/**
 * Compute a contract needs at `tick`: Traffic Spike ×1.5 (decision C4) and Streaming's hour-of-day
 * demand, rounded up.
 */
export function contractNeed(c: Contract, tick: number): number {
  let mult = c.spikeTicks > 0 ? BALANCE.events.spike.mult : 1;
  if (c.type === 'streaming') mult *= streamingMult(tick % BALANCE.time.ticksPerDay);
  return mult === 1 ? c.compute : Math.ceil(c.compute * mult);
}

/** Online compute of one rack for its job (Overclocking and the rack's build apply, DESIGN §17.1). */
export function rackCompute(s: GameState, e: GameState['entities'][number], m: Mods = mods(s)): number {
  let total = 0;
  for (const server of e.slots ?? []) if (server?.status === 'online') total += placedStats(s, server.kind, e, m).compute;
  return total;
}

/** Online compute of every rack doing `job` (DESIGN §14.2). */
export function jobCompute(s: GameState, job: Job, m: Mods = mods(s)): number {
  let total = 0;
  // v0.9: a rack on a studio task (DESIGN §23.1) does no job.
  for (const e of s.entities) if (e.slots && !e.task && rackJob(e) === job) total += rackCompute(s, e, m);
  return total;
}

/** Compute available to contracts: only racks on the Contracts job. */
export function onlineCompute(s: GameState, m: Mods = mods(s)): number {
  return jobCompute(s, 'contracts', m);
}

export interface Allocation {
  available: number;
  used: number;
  /** Contracts that got everything they need this tick. */
  servedIds: number[];
  /** Share of its need each contract got this tick (0–1), by id. */
  fraction: Record<number, number>;
}

/**
 * Partial service (decision C7, replacing C1's all-or-nothing): oldest first, each contract takes
 * what it needs or whatever is left. Research Batch clients are flexible, so they come after
 * everyone else and take the spare. Read-only.
 */
export function allocate(s: GameState, m: Mods = mods(s)): Allocation {
  // A leaking DDoS attack knocks out a share of public compute (DESIGN §15.2).
  const available = onlineCompute(s, m) * ddosFactor(s, m);
  let left = available;
  const servedIds: number[] = [];
  const fraction: Record<number, number> = {};
  const flexible = (c: Contract) => (CT[c.type].strictness === 0 ? 1 : 0);
  const ordered = [...s.contracts].sort((a, b) => flexible(a) - flexible(b) || a.acceptedAtTick - b.acceptedAtTick || a.id - b.id);
  for (const c of ordered) {
    const need = contractNeed(c, s.tick);
    const give = Math.min(need, left);
    left -= give;
    const f = need > 0 ? give / need : 1;
    fraction[c.id] = f;
    if (f >= 1) servedIds.push(c.id);
  }
  return { available, used: available - left, servedIds, fraction };
}

/** Client types open at the company's tier (DESIGN §14.3). */
export function openClientTypes(s: GameState): ClientType[] {
  const tier = effectiveTier(s);
  return (Object.keys(CT) as ClientType[]).filter((t) => CT[t].tier <= tier);
}

/** Weighted pick of an open type. Uses no RNG when only one type is open, so Tier 1 is unchanged. */
function pickClientType(d: GameState): ClientType {
  const open = openClientTypes(d);
  if (open.length <= 1) return open[0] ?? 'web';
  const total = open.reduce((a, t) => a + CT[t].weight, 0);
  let roll = rngNext(d.rng) * total;
  for (const t of open) {
    roll -= CT[t].weight;
    if (roll < 0) return t;
  }
  return open[open.length - 1] ?? 'web';
}

export function firstOffer(d: GameState): Offer {
  const f = C.first;
  return { id: d.nextId++, client: f.client, type: 'web', compute: f.compute, payPerTick: f.payPerTick, duration: f.duration };
}

/** §7 generated offer, scaled by the tier's offer scale (U2). Consumes RNG; only call on a draft. */
export function generateOffer(d: GameState): Offer {
  const type = pickClientType(d);
  const max = (C.maxComputeBase + Math.round(d.reputation) * C.maxComputePerRep) * mods(d).offerScale;
  const raw = rngRange(d.rng, C.minComputeFrac * max, max);
  const ceiling = Math.max(C.computeStep, Math.floor(max / C.computeStep) * C.computeStep);
  const compute = Math.min(ceiling, Math.max(C.computeStep, Math.round(raw / C.computeStep) * C.computeStep));
  const payPerTick = Math.round(compute * rngRange(d.rng, C.rateMin, C.rateMax) * CT[type].rate * 100) / 100;
  const duration = rngInt(d.rng, C.durationMin, C.durationMax);
  return { id: d.nextId++, client: generateClientName(d.rng, type), type, compute, payPerTick, duration };
}

export function stepContracts(d: GameState, ctx: TickCtx): void {
  const m = ctx.mods;
  const alloc = allocate(d, m);
  let income = 0;

  for (const c of d.contracts) {
    const f = alloc.fraction[c.id] ?? 0;
    // Paid for the share served (C7). Pay multipliers apply at payout (DESIGN §13.4).
    const pay = effectivePay(d, c, m) * f;
    d.cash += pay;
    d.lifetimeEarnings += pay;
    income += pay;
    if (f >= 1) {
      c.satisfaction = Math.min(C.satMax, c.satisfaction + C.satServed);
    } else {
      const before = c.satisfaction;
      c.satisfaction -= m.satUnserved * (1 - f) * CT[c.type].strictness;
      if (before > C.unhappyAt && c.satisfaction <= C.unhappyAt && c.satisfaction > 0) {
        ctx.events.push({ type: 'toast', level: 'warn', text: `${c.client} is unhappy: their contract isn't being fully served` });
      }
    }
  }
  // Uptime and the daily bonus count only full service (DESIGN §14.3).
  ctx.allServed = alloc.servedIds.length === d.contracts.length;
  ctx.hadContracts = d.contracts.length > 0;

  if (income > 0) emitIncome(d, ctx, income, m);
  d.jobIncome.contracts = income;

  // Every active contract counts down, served or not (§6.4). Cancellation beats completion (decision C5).
  const keep: Contract[] = [];
  for (const c of d.contracts) {
    c.remaining -= 1;
    if (c.satisfaction <= 0) {
      const penalty = C.cancelPenaltyTicks * effectivePay(d, c, m);
      d.cash -= penalty;
      d.reputation = clampRep(d.reputation - C.repCancelled);
      ctx.events.push({ type: 'toast', level: 'bad', text: `${c.client} cancelled: −${formatMoney(penalty)}, −${C.repCancelled} rep` });
    } else if (c.remaining <= 0) {
      const bonus = C.completeBonusTicks * effectivePay(d, c, m);
      d.cash += bonus;
      d.lifetimeEarnings += bonus;
      d.reputation = clampRep(d.reputation + C.repCompleted);
      d.contractsCompleted += 1;
      ctx.events.push({ type: 'toast', level: 'info', text: `${c.client} contract complete: +${formatMoney(bonus)} bonus, +${C.repCompleted} rep` });
    } else {
      keep.push(c);
    }
  }
  d.contracts = keep;

  // Offers board: every 12 ticks, unaccepted offers expire and the board refills (§7, decision C3).
  // offersRefreshAt is a tick count: the refresh lands in the tick that brings the clock to it.
  const elapsed = d.tick + 1;
  if (elapsed >= d.offersRefreshAt) {
    d.offers = Array.from({ length: C.offersShown }, () => generateOffer(d));
    d.offersRefreshAt = elapsed + C.refreshEvery;
  }
}

/** Splits this tick's income across racks by their online compute, for floating "+$" text. */
function emitIncome(d: GameState, ctx: TickCtx, income: number, m: Mods): void {
  const total = onlineCompute(d, m);
  if (total <= 0) return;
  for (const e of d.entities) {
    if (rackJob(e) !== 'contracts') continue;
    const compute = rackCompute(d, e, m);
    if (compute > 0) ctx.events.push({ type: 'income', rackId: e.id, amount: (income * compute) / total });
  }
}
