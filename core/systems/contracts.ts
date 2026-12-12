// Tick step 4a, clients (spec §6.4, §7; V22, DESIGN §28.2). Each client is served at its host (allocate) and paid
// for the share served; full service raises satisfaction, anything less lowers it by its type's strictness. Every
// contract counts down served or not; a cancellation beats a completion in the same tick (decision C5), and a
// happy one that completes offers to renew. The anchor never ends: it grows while it is served and shrinks while it
// lags (DESIGN §28.2.2). Then the offer board: renewals leave it when their time is up, and it refreshes on its
// clock (C3). Ported from src/sim/contracts.ts (stepContracts) and reshaped by V22.
import { BALANCE } from '../../content/index';
import type { Mods } from '../derived/mods';
import { addExp } from '../ops/exp';
import { generateOffer, offerCeiling } from '../ops/offers';
import type { TickCtx } from '../pipeline';
import { nextHoliday } from '../queries/calendar';
import { allocate, anchorCap, anchorPayPerTick, clampRep, effectivePay, placeOf, rackCompute, renewals } from '../queries/contracts';
import type { Contract, Game, Offer } from '../types/index';

const C = BALANCE.contracts;
const CT = BALANCE.clientTypes;
const A = C.anchor;
const R = C.renew;
const DAY = BALANCE.time.ticksPerDay;
/** Pay is rounded to cents. */
const CENTS = 100;

/** Splits each cluster's income across its holders by their online compute, for the floating "+$". */
function emitIncome(g: Game, ctx: TickCtx, byCluster: Record<number, number>, m: Mods): void {
  for (const [key, amount] of Object.entries(byCluster)) {
    if (amount <= 0) continue;
    const place = placeOf(g, Number(key));
    if (place?.kind !== 'cluster') continue;
    let total = 0;
    for (const id of place.cluster.racks) {
      const e = g.world.entities[id];
      if (e) total += rackCompute(e, m);
    }
    if (total <= 0) continue;
    for (const id of place.cluster.racks) {
      const e = g.world.entities[id];
      const compute = e ? rackCompute(e, m) : 0;
      if (compute > 0) ctx.events.push({ t: 'income', rack: id, amount: (amount * compute) / total });
    }
  }
}

/** Your friend's MMO after its hour: growth toward its cap while served, churn while it lags (DESIGN §28.2.2). */
function stepAnchor(g: Game, c: Contract, f: number, m: Mods): void {
  const w = g.world;
  const cap = anchorCap(w, m);
  if (f >= 1) {
    if (c.compute < cap) c.compute += (cap - c.compute) * A.growth;
  } else {
    c.compute = Math.max(A.min, c.compute - c.compute * A.churn * (1 - f));
  }
  c.payPerTick = anchorPayPerTick(w, c.compute);
  // Your friend can't afford to move: an unhappy MMO costs you reputation instead of leaving.
  if (c.satisfaction < C.unhappyAt) w.reputation = clampRep(w.reputation - A.repLossPerHour);
  c.satisfaction = Math.max(0, c.satisfaction);
}

/** A client who ended happy offers to stay, bigger and for a little more (DESIGN §28.2.3). */
function postRenewal(g: Game, ctx: TickCtx, c: Contract): void {
  const w = g.world;
  const m = ctx.mods;
  // A renewal grows, but never past the board (decision CL2): at most R.cap × the largest offer of its type now (a
  // client already bigger keeps its size), at R.pay × its rate up to R.pay × the best fresh rate for its type. Without
  // the caps a client that never left grew ×R.growth and paid ×R.pay more with every term, for ever.
  const step = (x: number): number => Math.round(x / C.computeStep) * C.computeStep;
  const cap = Math.max(c.compute, step(R.cap * offerCeiling(w, m, c.type)));
  const compute = Math.max(C.computeStep, Math.min(cap, step(c.compute * R.growth)));
  const rate = Math.min(c.payPerTick / c.compute, C.rateMax * CT[c.type].rate * m.offerPayMult) * R.pay;
  // A running Account Manager negotiates the renewal (DESIGN §28.3): renewPayMult.
  const payPerTick = Math.round(compute * rate * m.renewPayMult * CENTS) / CENTS;
  const offer: Offer = { id: w.nextId++, client: c.client, type: c.type, compute, payPerTick, duration: c.duration, renewal: { host: c.host, until: w.tick + 1 + R.keepHours } };
  w.contracts.offers.push(offer);
  ctx.events.push({ t: 'contract.renewal', offer: offer.id, client: c.client });
}

/** A warning warnDays ahead of a holiday, and a notice when it begins: web and streaming traffic peaks (V22). */
export function stepHolidays(g: Game, ctx: TickCtx): void {
  const next = nextHoliday(g.world.tick);
  const until = next.startsAt - (g.world.tick + 1);
  if (until === BALANCE.calendar.warnDays * DAY) ctx.events.push({ t: 'holiday.soon', id: next.id, inDays: BALANCE.calendar.warnDays, mult: BALANCE.calendar.holidayMult });
  else if (until === 0) ctx.events.push({ t: 'holiday.started', id: next.id, days: BALANCE.calendar.holidays[next.id].days });
}

export function stepContracts(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const m = ctx.mods;
  const alloc = allocate(g, m);
  let income = 0;
  const byCluster: Record<number, number> = {};

  for (const c of w.contracts.active) {
    const f = alloc.fraction[c.id] ?? 0;
    const pay = effectivePay(c, m, w) * f;
    w.cash += pay;
    w.lifetimeEarnings += pay;
    income += pay;
    const place = placeOf(g, c.host);
    if (place?.kind === 'cluster' && pay > 0) byCluster[place.key] = (byCluster[place.key] ?? 0) + pay;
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

  if (income > 0) emitIncome(g, ctx, byCluster, m);
  w.stats.income.contracts = income;
  // The load served at once is what moves you on (DESIGN §28.4).
  if (alloc.load > w.progress.exp.peakLoad) w.progress.exp.peakLoad = alloc.load;

  const keep: Contract[] = [];
  for (const c of w.contracts.active) {
    if (c.anchor) {
      stepAnchor(g, c, alloc.fraction[c.id] ?? 0, m);
      keep.push(c);
      continue;
    }
    c.remaining -= 1;
    if (c.satisfaction <= 0) {
      const penalty = C.cancelPenaltyTicks * effectivePay(c, m, w);
      w.cash -= penalty;
      w.reputation = clampRep(w.reputation - C.repCancelled);
      ctx.events.push({ t: 'contract.cancelled', contract: c.id, client: c.client, penalty, rep: C.repCancelled });
    } else if (c.remaining <= 0) {
      const bonus = C.completeBonusTicks * effectivePay(c, m, w);
      w.cash += bonus;
      w.lifetimeEarnings += bonus;
      w.reputation = clampRep(w.reputation + C.repCompleted);
      w.contracts.completed += 1;
      addExp(w, 'contracts', 1);
      ctx.events.push({ t: 'contract.completed', contract: c.id, client: c.client, bonus, rep: C.repCompleted });
      if (c.satisfaction >= R.at) postRenewal(g, ctx, c);
    } else {
      keep.push(c);
    }
  }
  w.contracts.active = keep;

  // refreshAt is a tick count: the refresh lands in the tick that brings the clock to it. Renewals keep their own time.
  const elapsed = w.tick + 1;
  w.contracts.offers = w.contracts.offers.filter((o) => !o.renewal || elapsed < o.renewal.until);
  if (elapsed >= w.contracts.refreshAt) {
    const kept = renewals(w);
    w.contracts.offers = [...Array.from({ length: C.offersShown }, () => generateOffer(w, m)), ...kept];
    w.contracts.refreshAt = elapsed + C.refreshEvery;
  }
}
