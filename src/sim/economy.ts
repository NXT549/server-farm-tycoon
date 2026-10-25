// §6.5 running costs and §6.6 stats (uptime, income average, daily reputation, tier-ups).
import { BALANCE } from '../balance';
import { dayOf, formatMoney } from '../format';
import type { GameState } from '../state';
import { clampRep } from './contracts';
import { stepAchievements } from './achievements';
import { stepEnergy } from './energy';
import { stepSiteCosts } from './sites';
import { addExp, stepDiscoveries } from './progression';
import { rackCompute } from './contracts';
import type { TickCtx } from './tick';

export function stepCosts(d: GameState, ctx: TickCtx): void {
  stepEnergy(d, ctx); // v0.8: the electricity bill at the hour's price, after batteries (DESIGN §22)
  stepSiteCosts(d, ctx); // v2.0: remote sites' power (DESIGN §25.5)
  stepLoan(d, ctx);
}

/**
 * v0.7 bank (DESIGN §19.2, BK2): repayShare of everything earned this tick (contract pay, bonuses
 * and job income all add to lifetime earnings) goes to the loan until it's paid. No earnings, no
 * repayment, so the loan alone never pushes cash below $0.
 */
function stepLoan(d: GameState, ctx: TickCtx): void {
  const loan = d.bank.loan;
  if (!loan) return;
  const earned = d.lifetimeEarnings - ctx.earnedAtStart;
  if (earned <= 0) return;
  const pay = Math.min(loan.owed, earned * BALANCE.bank.repayShare);
  d.cash -= pay;
  loan.owed -= pay;
  if (loan.owed <= 0) {
    d.bank.loan = null;
    d.bank.repaid += 1;
    ctx.events.push({ type: 'toast', level: 'info', text: `Loan repaid: the bank is happy to lend again` });
  }
}

export function stepStats(d: GameState, ctx: TickCtx): void {
  const E = BALANCE.economy;

  // Net cash change this tick (purchases happen between ticks, so they're excluded).
  d.incomeHistory.push(d.cash - ctx.cashAtStart);
  if (d.incomeHistory.length > E.incomeAvgTicks) d.incomeHistory.shift();

  // Uptime: a tick counts if every active contract was served (or there were none).
  const tickOk = !ctx.hadContracts || ctx.allServed;
  d.uptimeHistory.push(tickOk);
  if (d.uptimeHistory.length > E.uptimeWindow) d.uptimeHistory.shift();

  // Daily reputation (decision R1): every tick of the day served, with a contract at some point.
  d.day.allServed = d.day.allServed && tickOk;
  d.day.hadContract = d.day.hadContract || ctx.hadContracts;
  const perDay = BALANCE.time.ticksPerDay;
  if (d.tick % perDay === perDay - 1) {
    if (d.day.allServed && d.day.hadContract) {
      d.reputation = clampRep(d.reputation + BALANCE.contracts.repDailyUptime);
      ctx.events.push({ type: 'toast', level: 'info', text: `Perfect uptime today: +${BALANCE.contracts.repDailyUptime} rep` });
    }
    d.day = { allServed: true, hadContract: false };
  }

  // v2.0 experience (DESIGN §25.2): compute delivered this tick, then any tech it taught. Eras move by
  // the player's turning-point act (advanceEra), no longer here.
  let compute = 0;
  for (const e of d.entities) if (e.slots) compute += rackCompute(d, e, ctx.mods);
  addExp(d, 'computeHours', compute);
  stepDiscoveries(d, ctx);
  stepAchievements(d, ctx); // v0.4, DESIGN §16.3

  // §10 bankruptcy: 48 consecutive ticks below $0 ends the game.
  d.negativeCashTicks = d.cash < 0 ? d.negativeCashTicks + 1 : 0;
  if (d.negativeCashTicks >= E.bankruptTicks) {
    d.flags.gameOver = true;
    d.speed = 0;
    ctx.events.push({ type: 'gameOver' });
  }
  // §10 win: $1M lifetime earnings, once per run. The win screen shows once per profile (RB3);
  // later runs get a toast and a "fastest $1M" stat instead.
  if (!d.flags.won && d.lifetimeEarnings >= E.winLifetime) {
    d.flags.won = true;
    const ticks = d.tick + 1;
    const best = d.meta.fastest1MTicks;
    d.meta.fastest1MTicks = best === null ? ticks : Math.min(best, ticks);
    if (d.meta.wonEver) {
      d.flags.keepPlaying = true;
      const days = dayOf(ticks);
      ctx.events.push({
        type: 'toast',
        level: 'info',
        text: `Another ${formatMoney(E.winLifetime)} company, on Day ${days}${best === null || ticks < best ? ' (a new record)' : ''}`,
      });
    } else {
      d.meta.wonEver = true;
      d.speed = 0;
      ctx.events.push({ type: 'won' });
    }
  }
}
