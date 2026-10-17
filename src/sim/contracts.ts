// §6.4 Compute & contracts, §7 offers/reputation/slots.
import { BALANCE } from '../balance';
import { generateClientName } from '../entities';
import { formatMoney } from '../format';
import { rngInt, rngRange } from '../rng';
import { rackJob, type Contract, type GameState, type Job, type Offer } from '../state';
import { effectivePay, mods, serverStats, type Mods } from './modifiers';
import type { TickCtx } from './tick';

const C = BALANCE.contracts;

export function clampRep(rep: number): number {
  return Math.min(C.repMax, Math.max(C.repMin, rep));
}

/** Active-contract slots come from the company tier (decision U2, replacing §7's lifetime curve). */
export function contractSlots(s: GameState): number {
  return mods(s).slots;
}

/** Compute a contract needs this tick (Traffic Spike ×1.5, rounded up: decision C4). */
export function contractNeed(c: Contract): number {
  return c.spikeTicks > 0 ? Math.ceil(c.compute * BALANCE.events.spike.mult) : c.compute;
}

/** Online compute of one rack (Overclocking applies). */
export function rackCompute(s: GameState, e: GameState['entities'][number], m: Mods = mods(s)): number {
  let total = 0;
  for (const server of e.slots ?? []) if (server?.status === 'online') total += serverStats(s, server.kind, m).compute;
  return total;
}

/** Online compute of every rack doing `job` (DESIGN §14.2). */
export function jobCompute(s: GameState, job: Job, m: Mods = mods(s)): number {
  let total = 0;
  for (const e of s.entities) if (e.slots && rackJob(e) === job) total += rackCompute(s, e, m);
  return total;
}

/** Compute available to contracts: only racks on the Contracts job. */
export function onlineCompute(s: GameState, m: Mods = mods(s)): number {
  return jobCompute(s, 'contracts', m);
}

export interface Allocation {
  available: number;
  used: number;
  servedIds: number[];
}

/**
 * Oldest contract first; a contract is served only if it gets its full requirement, and
 * allocation skips one it can't serve and carries on to younger ones (decision C1). Read-only.
 */
export function allocate(s: GameState, m: Mods = mods(s)): Allocation {
  const available = onlineCompute(s, m);
  let left = available;
  const servedIds: number[] = [];
  const ordered = [...s.contracts].sort((a, b) => a.acceptedAtTick - b.acceptedAtTick || a.id - b.id);
  for (const c of ordered) {
    const need = contractNeed(c);
    if (left >= need) {
      left -= need;
      servedIds.push(c.id);
    }
  }
  return { available, used: available - left, servedIds };
}

export function firstOffer(d: GameState): Offer {
  const f = C.first;
  return { id: d.nextId++, client: f.client, type: 'web', compute: f.compute, payPerTick: f.payPerTick, duration: f.duration };
}

/** §7 generated offer, scaled by the tier's offer scale (U2). Consumes RNG; only call on a draft. */
export function generateOffer(d: GameState): Offer {
  const max = (C.maxComputeBase + Math.round(d.reputation) * C.maxComputePerRep) * mods(d).offerScale;
  const raw = rngRange(d.rng, C.minComputeFrac * max, max);
  const ceiling = Math.max(C.computeStep, Math.floor(max / C.computeStep) * C.computeStep);
  const compute = Math.min(ceiling, Math.max(C.computeStep, Math.round(raw / C.computeStep) * C.computeStep));
  const payPerTick = Math.round(compute * rngRange(d.rng, C.rateMin, C.rateMax) * 100) / 100;
  const duration = rngInt(d.rng, C.durationMin, C.durationMax);
  return { id: d.nextId++, client: generateClientName(d.rng), type: 'web', compute, payPerTick, duration };
}

export function stepContracts(d: GameState, ctx: TickCtx): void {
  const m = ctx.mods;
  const alloc = allocate(d, m);
  const served = new Set(alloc.servedIds);
  let income = 0;

  for (const c of d.contracts) {
    if (served.has(c.id)) {
      // Pay multipliers apply at payout, so active contracts benefit straight away (DESIGN §13.4).
      const pay = effectivePay(d, c, m);
      d.cash += pay;
      d.lifetimeEarnings += pay;
      income += pay;
      c.satisfaction = Math.min(C.satMax, c.satisfaction + C.satServed);
    } else {
      const before = c.satisfaction;
      c.satisfaction -= m.satUnserved;
      if (before > C.unhappyAt && c.satisfaction <= C.unhappyAt && c.satisfaction > 0) {
        ctx.events.push({ type: 'toast', level: 'warn', text: `${c.client} is unhappy: their contract isn't being served` });
      }
    }
  }
  ctx.allServed = served.size === d.contracts.length;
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
