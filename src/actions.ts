// Pure player/debug actions (DESIGN §5, decision A1). Each clones once, validates, and returns
// a new state or a reason. Never mutate the input state.
import { BALANCE } from './balance';
import type { GameState, Speed } from './state';

export type ActionResult = { ok: true; state: GameState; warning?: string } | { ok: false; reason: string };

function draft(s: GameState): GameState {
  return structuredClone(s);
}

function fail(reason: string): ActionResult {
  return { ok: false, reason };
}

export function setSpeed(s: GameState, speed: Speed): ActionResult {
  if (s.flags.gameOver) return fail('Game over');
  const d = draft(s);
  d.speed = speed;
  if (speed > 0) d.flags.hints.unpaused = true;
  return { ok: true, state: d };
}

// ---- Debug (spec §12). Only reachable from debug.ts, which is DEV-only. ----

export function debugAddCash(s: GameState): ActionResult {
  const d = draft(s);
  d.cash += BALANCE.ui.debugCash; // lifetime unchanged (decision L1)
  return { ok: true, state: d };
}

export function debugUnlockAll(s: GameState): ActionResult {
  const d = draft(s);
  d.flags.unlockAll = true;
  return { ok: true, state: d };
}
