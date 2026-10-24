// One tick = one in-game hour. Runs the systems in spec §6 order (DESIGN §4).
// Decision T2: clone once here; each step mutates the draft in place.
import type { GameState, SimEvent } from '../state';
import { stepContracts } from './contracts';
import { mods, type Mods } from './modifiers';
import { stepEvents } from './events';
import { stepFailures, stepHeat } from './heat';
import { stepCosts, stepStats } from './economy';
import { stepPower } from './power';
import { stepTimers } from './timers';
import { noteDdos } from './ddos';
import { stepStudio } from './studio';

export interface TickCtx {
  events: SimEvent[];
  /** Computed once at the start of the tick (DESIGN §13.7); a tier-up takes effect next tick. */
  mods: Mods;
  /** Cash before this tick, for the net-income average. */
  cashAtStart: number;
  /** Lifetime earnings before this tick: what was earned this tick funds loan repayment (DESIGN §19.2). */
  earnedAtStart: number;
  /** Set by stepContracts: every active contract was served this tick. */
  allServed: boolean;
  /** Set by stepContracts: at least one contract was active this tick. */
  hadContracts: boolean;
}

export interface TickResult {
  state: GameState;
  events: SimEvent[];
}

export function tick(s: GameState): TickResult {
  // Nothing runs after bankruptcy or between a sale and the next company (DESIGN §13.5).
  if (s.flags.gameOver || s.flags.betweenRuns) return { state: s, events: [] };
  const d = structuredClone(s);
  const ctx: TickCtx = { events: [], mods: mods(d), cashAtStart: s.cash, earnedAtStart: s.lifetimeEarnings, allServed: true, hadContracts: false };
  stepPower(d, ctx); // §6.1
  stepHeat(d, ctx); // §6.2
  stepFailures(d, ctx); // §6.3
  stepContracts(d, ctx); // §6.4
  noteDdos(d, ctx); // §6.4 compute step: how much DDoS traffic got through (DESIGN §15.2)
  stepStudio(d, ctx); // §6.4 compute step, v0.9 game development and live games (DESIGN §23)
  stepCosts(d, ctx); // §6.5
  stepStats(d, ctx); // §6.6
  stepTimers(d, ctx); // decision T1
  stepEvents(d, ctx); // §8
  d.tick += 1;
  return { state: d, events: ctx.events };
}

/** Runs n ticks, collecting every event (debug "skip", tests, balance sim). */
export function runTicks(s: GameState, n: number): TickResult {
  let state = s;
  const events: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    const r = tick(state);
    state = r.state;
    events.push(...r.events);
  }
  return { state, events };
}
