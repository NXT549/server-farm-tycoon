// The store (rebuild step 7.1, docs/ARCHITECTURE.md §2.5): the one place that owns the Game. Everything
// the UI, the loop, input and the debug panel do to it goes through dispatch() (a command) or advance()
// (time). Both route the events they produce to the listeners, log what was accepted, and bump `rev`
// once, which is what the UI's signals watch. Code that reads the game must not keep it past a rev.
import { signal, type Signal } from '@preact/signals';
import { apply, hashState, runTicks, snapshot, tick, type Command, type Game, type GameEvent, type Reason, type ReplayLogV2, type ReplayStart } from '../core/index';

/** Accepted commands kept for the bug report and replay: the most recent. */
export const LOG_MAX = 5000;
/** When the log is full, this many of the oldest entries are folded into the base snapshot. */
const LOG_TRIM = 2500;

export interface LogEntry {
  /** world.tick the command was applied at. */
  tick: number;
  c: Command;
}

export type Listener = (events: GameEvent[]) => void;
/** Called after every accepted command, with it and its events (the tutorial finishes a step on one). */
export type CommandListener = (c: Command, events: readonly GameEvent[]) => void;
/** Called after every single tick of a batch, with that tick's events (the Stats history samples here). */
export type TickListener = (game: Game, events: readonly GameEvent[]) => void;

export interface Store {
  /** Owned by the store; never handed to code that mutates it outside the core. */
  game: Game;
  /** +1 after every accepted command and every tick batch. */
  rev: Signal<number>;
  /** null when accepted; the reason when refused (nothing changes, nothing is logged). */
  dispatch(c: Command): Reason | null;
  /** Runs n ticks as one batch: one rev bump, events delivered once. Returns them. */
  advance(n: number): GameEvent[];
  on(listener: Listener): () => void;
  /** Per tick, not per batch: at 4× a frame runs several ticks, and a chart that sampled per batch would stretch. */
  onTick(listener: TickListener): () => void;
  /** After each accepted command (a refused one changed nothing and is not heard). */
  onCommand(listener: CommandListener): () => void;
  /** Accepted commands since `base`, oldest first (a ring of LOG_MAX). */
  log: readonly LogEntry[];
  /** The game as it was when the first logged command came in: where a replay starts. */
  base(): Game;
  /** Load / new company: a new game, a new log. */
  replace(game: Game): void;
  /** What tools/replay.ts plays: base state, then the log with the ticks between commands. */
  replayLog(): ReplayLogV2;
  /** FNV-1a of the whole game (the bug report quotes it). */
  hash(): string;
  /**
   * True once a command or a tick threw: the core mutates in place, so the game may be half changed and the
   * log no longer describes it. The bug report says so. Cleared by replace().
   */
  faulted: boolean;
}

export function createStore(initial: Game): Store {
  const listeners = new Set<Listener>();
  const tickListeners = new Set<TickListener>();
  const commandListeners = new Set<CommandListener>();
  const rev = signal(0);
  let base = snapshot(initial);
  const log: LogEntry[] = [];

  const emit = (events: GameEvent[]): void => {
    if (events.length === 0) return;
    for (const l of [...listeners]) l(events);
  };

  /** Folds the oldest entries into the base so the log stays a ring and still replays from `base`. */
  const trim = (): void => {
    const cut = log.splice(0, LOG_TRIM);
    const g = snapshot(base);
    let at = g.world.tick;
    for (const e of cut) {
      if (e.tick > at) runTicks(g, e.tick - at);
      at = e.tick;
      apply(g, e.c);
    }
    base = g;
  };

  const store: Store = {
    game: initial,
    rev,
    log,
    faulted: false,

    dispatch(c) {
      const before = store.game.world.tick;
      let r: ReturnType<typeof apply>;
      try {
        r = apply(store.game, c);
      } catch (e) {
        store.faulted = true;
        throw e;
      }
      if (!r.ok) return r.reason;
      log.push({ tick: before, c });
      if (log.length > LOG_MAX) trim();
      rev.value += 1;
      emit(r.events);
      for (const l of [...commandListeners]) l(c, r.events);
      return null;
    },

    advance(n) {
      if (n <= 0) return [];
      const events: GameEvent[] = [];
      // One tick at a time, as runTicks does, so the tick listeners see every one. Only a throw from the core
      // marks the game faulted: a listener only reads it.
      for (let i = 0; i < n; i++) {
        let batch: GameEvent[];
        try {
          batch = tick(store.game);
        } catch (e) {
          store.faulted = true;
          throw e;
        }
        for (const e of batch) events.push(e);
        for (const l of [...tickListeners]) l(store.game, batch);
      }
      rev.value += 1;
      emit(events);
      return events;
    },

    on(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    onTick(listener) {
      tickListeners.add(listener);
      return () => void tickListeners.delete(listener);
    },

    onCommand(listener) {
      commandListeners.add(listener);
      return () => void commandListeners.delete(listener);
    },

    base: () => snapshot(base),

    replace(game) {
      store.game = game;
      store.faulted = false;
      base = snapshot(game);
      log.length = 0;
      rev.value += 1;
    },

    replayLog() {
      const entries: ReplayLogV2['log'] = [];
      let at = base.world.tick;
      for (const e of log) {
        if (e.tick > at) entries.push(e.tick - at);
        entries.push(e.c);
        at = e.tick;
      }
      if (store.game.world.tick > at) entries.push(store.game.world.tick - at);
      const start: ReplayStart = { profile: base.profile, world: base.world };
      return { version: 2, start: structuredClone(start), log: entries };
    },

    hash: () => hashState(store.game),
  };
  return store;
}
