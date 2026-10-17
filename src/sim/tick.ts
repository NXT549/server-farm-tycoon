// One tick = one in-game hour. Runs the systems in spec §6 order (DESIGN §4).
// Decision T2: clone once here; each step mutates the draft in place.
import type { GameState, SimEvent } from '../state';
import { stepPower } from './power';
import { stepTimers } from './timers';

export interface TickCtx {
  events: SimEvent[];
}

export interface TickResult {
  state: GameState;
  events: SimEvent[];
}

export function tick(s: GameState): TickResult {
  if (s.flags.gameOver) return { state: s, events: [] };
  const d = structuredClone(s);
  const ctx: TickCtx = { events: [] };
  stepPower(d, ctx); // §6.1
  // heat (§6.2) and failures (§6.3) land in M5; contracts, costs and stats (§6.4–6.6) in M4.
  stepTimers(d, ctx); // decision T1
  // events (§8) land in M6.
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
