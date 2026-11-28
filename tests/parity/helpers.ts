// Shared by the parity tests: legacy states to compare on, and the legacy state with the fields the
// rebuild drops set to what toLegacy writes for them (app/persist/legacy/adapter.ts lists them).
import { derive } from '../../core/derived/index';
import type { TickCtx as CoreCtx } from '../../core/pipeline';
import type { Game } from '../../core/types/index';
import { BALANCE } from '../../src/balance';
import { createRng } from '../../src/rng';
import { mods } from '../../src/sim/modifiers';
import type { TickCtx } from '../../src/sim/tick';
import type { GameState, SimEvent } from '../../src/state';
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

/** A legacy tick context for running one legacy step on a draft. */
export function legacyCtx(d: GameState): TickCtx {
  return { events: [], mods: mods(d), cashAtStart: d.cash, earnedAtStart: d.lifetimeEarnings, allServed: true, hadContracts: false };
}

/** The rebuilt core's tick context for the same moment. */
export function coreCtx(g: Game): CoreCtx {
  return { events: [], mods: derive(g).mods, cashAtStart: g.world.cash, earnedAtStart: g.world.lifetimeEarnings, allServed: true, hadContracts: false };
}

/** Legacy toasts as the event types that replace them: [a piece of the text, event type]. Other legacy events map by `type`; '' drops one. */
export type ToastMap = readonly (readonly [string, string])[];

/** The legacy events of a step, renamed to the rebuilt core's event types, in order. */
export function renamed(events: SimEvent[], toasts: ToastMap, typed: Record<string, string> = {}): string[] {
  return events
    .map((e) => {
      if (e.type !== 'toast') return typed[e.type] ?? `legacy:${e.type}`;
      return toasts.find(([piece]) => e.text.includes(piece))?.[1] ?? `unmapped toast: ${e.text}`;
    })
    .filter((name) => name !== '');
}

/**
 * Harder versions of a bot state, so parity covers what a careful bot rarely causes: every working
 * server tripped (recovery order), and every free slot filled with a running server (overload, the fuse).
 */
export function stressed(s: GameState): GameState[] {
  const tripped = structuredClone(s);
  for (const e of tripped.entities) for (const sv of e.slots ?? []) if (sv && (sv.status === 'online' || sv.status === 'restarting')) Object.assign(sv, { status: 'tripped', timer: 0 });
  const packed = structuredClone(s);
  for (const e of packed.entities) {
    if (!e.slots) continue;
    const kind = e.kind === 'shelf' ? 'tower' : 'basic';
    e.slots.forEach((sv, i) => {
      if (!sv && e.slots) e.slots[i] = { id: packed.nextId++, kind, status: 'online', timer: 0, wear: 0 };
    });
  }
  return [s, tripped, packed];
}

/**
 * A bot state with every server at full wear and the room as it was, so worn-out failures happen without heat ones
 * crowding them out. Since the bot services on the most worn server (B15) its own runs never wear one out, so their
 * wear stream is never drawn and stays at its seed: each case gets a stream of its own (by tick, so it is the same
 * every run), or every day would roll the same few numbers.
 */
export function worn(s: GameState): GameState {
  const d = structuredClone(s);
  for (const e of d.entities) for (const sv of e.slots ?? []) if (sv) sv.wear = 1;
  d.wear.rng = createRng(d.seed * 100_003 + d.tick);
  return d;
}

/**
 * A bot state made dangerous: a heatwave, every tile above critical, and servers either about to
 * cross the wear line, nearly worn out, or as they were (by id, so it is the same every run).
 */
export function scorched(s: GameState): GameState {
  const d = structuredClone(s);
  d.temps = d.temps.map((t, i) => BALANCE.heat.crit + 1 + (i % 7) + t / 100);
  if (!d.events.active.length) d.events.active.push({ kind: 'heatwave', ticksLeft: 3 });
  for (const e of d.entities) {
    for (const sv of e.slots ?? []) {
      if (!sv) continue;
      if (sv.id % 3 === 0) sv.wear = BALANCE.wear.failFrom - 1e-5;
      else if (sv.id % 3 === 1) sv.wear = 1;
    }
  }
  return d;
}
