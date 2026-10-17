// §6.5 running costs and §6.6 stats (uptime, income average, daily reputation, tier-ups).
import { BALANCE } from '../balance';
import type { GameState } from '../state';
import { clampRep } from './contracts';
import type { Mods } from './modifiers';
import { stepTierUp } from './progression';
import type { TickCtx } from './tick';

export function stepCosts(d: GameState, ctx: TickCtx): void {
  d.cash -= d.power.draw * electricityRate(ctx.mods);
}

/** $ per watt per tick after Energy Deal. */
export function electricityRate(m: Mods): number {
  return BALANCE.power.electricityPerW * m.electricityMult;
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

  // Company tier (U1): after this tick's pay and reputation, so a goal met this tick counts now.
  stepTierUp(d, ctx);

  // §10 bankruptcy: 48 consecutive ticks below $0 ends the game.
  d.negativeCashTicks = d.cash < 0 ? d.negativeCashTicks + 1 : 0;
  if (d.negativeCashTicks >= E.bankruptTicks) {
    d.flags.gameOver = true;
    d.speed = 0;
    ctx.events.push({ type: 'gameOver' });
  }
  // §10 win: $1M lifetime earnings, once.
  if (!d.flags.won && d.lifetimeEarnings >= E.winLifetime) {
    d.flags.won = true;
    d.speed = 0;
    ctx.events.push({ type: 'won' });
  }
}
