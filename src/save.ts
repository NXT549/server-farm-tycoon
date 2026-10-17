// §11 Save/load. The serialise half is pure (tested); the storage half wraps localStorage
// and never throws (private windows and blocked storage just behave like "no save").
import type { GameState } from './state';

export const SAVE_KEY = 'sft.save.v1';
export const SAVE_VERSION = 1;

export type LoadResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: 'missing' | 'version' | 'corrupt' };

export function serialize(s: GameState): string {
  return JSON.stringify(s);
}

export function deserialize(json: string | null): LoadResult {
  if (json === null) return { ok: false, reason: 'missing' };
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
  if (!data || typeof data !== 'object') return { ok: false, reason: 'corrupt' };
  const s = data as Partial<GameState>;
  if (s.saveVersion !== SAVE_VERSION) return { ok: false, reason: 'version' };
  if (typeof s.tick !== 'number' || !Array.isArray(s.entities) || !Array.isArray(s.temps) || !s.rng || !s.flags) {
    return { ok: false, reason: 'corrupt' };
  }
  return { ok: true, state: s as GameState };
}

// ---- Storage (shell only) ----

export function hasSave(): boolean {
  try {
    return localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    return false;
  }
}

export function saveGame(s: GameState): boolean {
  try {
    localStorage.setItem(SAVE_KEY, serialize(s));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(): LoadResult {
  try {
    return deserialize(localStorage.getItem(SAVE_KEY));
  } catch {
    return { ok: false, reason: 'missing' };
  }
}

export function deleteSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // storage unavailable: nothing to delete
  }
}
