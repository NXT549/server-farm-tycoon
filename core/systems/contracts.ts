// Tick step 4a, contracts (spec §6.4, §7). Each contract is paid for the share served; full service
// raises satisfaction, anything less lowers it by the client type's strictness. Every contract counts
// down served or not; a cancellation beats a completion in the same tick (decision C5). Then the offer
// board refreshes on its clock (C3). Ported from src/sim/contracts.ts (stepContracts).
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import { generateOffer } from '../ops/offers';
import type { TickCtx } from '../pipeline';
import { allocate, clampRep, effectivePay, onlineCompute, rackCompute } from '../queries/contracts';
import { rackRole } from '../queries/stats';
import type { Contract, Game } from '../types/index';

const C = BALANCE.contracts;
const CT = BALANCE.clientTypes;

/** Splits this tick's income across contract racks by their online compute, for the floating "+$". */
function emitIncome(g: Game, ctx: TickCtx, income: number, m: Mods): void {
  const total = onlineCompute(g, m);
  if (total <= 0) return;
  for (const e of derive(g).holders) {
    if (rackRole(e) !== 'contracts') continue;
    const compute = rackCompute(e, m);
    if (compute > 0) ctx.events.push({ t: 'income', rack: e.id, amount: (income * compute) / total });
  }
}

export function stepContracts(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const m = ctx.mods;
  const alloc = allocate(g, m);
  let income = 0;

  for (const c of w.contracts.active) {
    const f = alloc.fraction[c.id] ?? 0;
    const pay = effectivePay(c, m) * f;
    w.cash += pay;
    w.lifetimeEarnings += pay;
    income += pay;
    if (f >= 1) {
      c.satisfaction = Math.min(C.satMax, c.satisfaction + C.satServed);
    } else {
      const before = c.satisfaction;
      c.satisfaction -= m.satUnserved * (1 - f) * CT[c.type].strictness;
      if (before > C.unhappyAt && c.satisfaction <= C.unhappyAt && c.satisfaction > 0) ctx.events.push({ t: 'contract.unhappy', contract: c.id, client: c.client });
    }
  }
  // Uptime and the daily bonus count only full service.
  ctx.allServed = alloc.servedIds.length === w.contracts.active.length;
  ctx.hadContracts = w.contracts.active.length > 0;

  if (income > 0) emitIncome(g, ctx, income, m);
  w.stats.income.contracts = income;

  const keep: Contract[] = [];
  for (const c of w.contracts.active) {
    c.remaining -= 1;
    if (c.satisfaction <= 0) {
      const penalty = C.cancelPenaltyTicks * effectivePay(c, m);
      w.cash -= penalty;
      w.reputation = clampRep(w.reputation - C.repCancelled);
      ctx.events.push({ t: 'contract.cancelled', contract: c.id, client: c.client, penalty, rep: C.repCancelled });
    } else if (c.remaining <= 0) {
      const bonus = C.completeBonusTicks * effectivePay(c, m);
      w.cash += bonus;
      w.lifetimeEarnings += bonus;
      w.reputation = clampRep(w.reputation + C.repCompleted);
      w.contracts.completed += 1;
      ctx.events.push({ t: 'contract.completed', contract: c.id, client: c.client, bonus, rep: C.repCompleted });
    } else {
      keep.push(c);
    }
  }
  w.contracts.active = keep;

  // refreshAt is a tick count: the refresh lands in the tick that brings the clock to it.
  const elapsed = w.tick + 1;
  if (elapsed >= w.contracts.refreshAt) {
    w.contracts.offers = Array.from({ length: C.offersShown }, () => generateOffer(w));
    w.contracts.refreshAt = elapsed + C.refreshEvery;
  }
}
