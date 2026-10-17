// One tick = one in-game hour. Runs the systems in spec §6 order (DESIGN §4).
// Decision T2: clone once here; each step mutates the draft in place.
import type { GameState, SimEvent } from '../state';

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
  // Systems are wired in per milestone: power → heat → failures → contracts → costs → stats → timers → events.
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
