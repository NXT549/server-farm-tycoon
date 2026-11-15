// One tick = one game hour. The systems run in the fixed order of spec §6 (CLAUDE.md hard rule 6,
// decision TK1): power → heat → failures → compute and contracts → running costs → stats → timers →
// events. Never reorder; new work goes inside an existing step.
import { derive } from './derived/index';
import type { Mods } from './derived/mods';
import { compute } from './systems/compute';
import { costs } from './systems/costs';
import { failures } from './systems/failures';
import { heat } from './systems/heat';
import { power } from './systems/power';
import { stats } from './systems/stats';
import { timers } from './systems/timers';
import type { Game, GameEvent } from './types/index';

export interface TickCtx {
  events: GameEvent[];
  /** Read once at the start of the tick: an era move or an upgrade applies from the next tick. */
  mods: Mods;
  /** Cash before this tick, for the net-income average. */
  cashAtStart: number;
  /** Lifetime earnings before this tick: what was earned this tick funds loan repayment. */
  earnedAtStart: number;
  /** Set by the contracts system: every active contract was served this tick. */
  allServed: boolean;
  /** Set by the contracts system: at least one contract was active this tick. */
  hadContracts: boolean;
}

export interface System {
  name: string;
  step(g: Game, ctx: TickCtx): void;
}

/** A step whose systems have not been ported yet (rebuild Phase 3). */
const pending = (name: string): System => ({ name, step: () => undefined });

export const PIPELINE: readonly System[] = [
  power, // spec §6.1
  heat, // §6.2
  failures, // §6.3, wear
  compute, // §6.4: contracts, what a DDoS let through, the studio
  costs, // §6.5: energy, sites, the loan
  stats, // §6.6: history, discoveries, achievements, end states
  timers, // decision T1: countdowns, the Maintenance Crew, autopilots
  pending('events'), // §8: random events, the DDoS schedule, story
];

/** Advances the game one tick in place. Nothing runs after bankruptcy or between companies. */
export function tick(g: Game): GameEvent[] {
  const w = g.world;
  if (w.status !== 'running') return [];
  const ctx: TickCtx = { events: [], mods: derive(g).mods, cashAtStart: w.cash, earnedAtStart: w.lifetimeEarnings, allServed: true, hadContracts: false };
  for (const system of PIPELINE) system.step(g, ctx);
  w.tick += 1;
  return ctx.events;
}

/** Runs n ticks, collecting every event (fast-forward, tests, the bot). */
export function runTicks(g: Game, n: number): GameEvent[] {
  const events: GameEvent[] = [];
  for (let i = 0; i < n; i++) for (const e of tick(g)) events.push(e);
  return events;
}
