// Shared by the parity tests: legacy states to compare on, and the legacy state with the fields the
// rebuild drops set to what toLegacy writes for them (app/persist/legacy/adapter.ts lists them).
import type { GameState } from '../../src/state';
import { runProfile, type BotOptions } from '../../tools/balance-sim';

const BRIEFING = /^era\d+$/;

/** A copy of `s` as toLegacy(fromLegacy(s)) should return it. */
export function withoutDropped(s: GameState): GameState {
  const d = structuredClone(s);
  d.events.log = [];
  d.flags.hintsDismissed = false;
  d.flags.tipsDismissed = [];
  d.flags.hints = { accepted: false, placedServer: false, unpaused: false };
  d.flags.guidesOff = false;
  d.flags.guidesSeen = [...new Set(d.flags.guidesSeen.filter((id) => BRIEFING.test(id)))];
  return d;
}

/** The state at every day boundary of a legacy bot run (every company of the profile). */
export function botDays(seed: number, opts: Partial<BotOptions> & { days: number }): GameState[] {
  const states: GameState[] = [];
  runProfile(seed, { runs: 1, rebirthAt: Infinity, ...opts, trace: (s) => states.push(s) });
  return states;
}
