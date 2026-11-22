// Rebuild step 7.1 (docs/ARCHITECTURE.md): the fixed-timestep accumulator (ported from tests/core.test.ts),
// the loop around it, and the store it drives.
import { describe, expect, it } from 'vitest';
import { advance, Loop } from '../../app/loop';
import { createStore, LOG_MAX } from '../../app/store';
import { replay, createGame, hashState, tick, type Command, type GameEvent } from '../../core/index';

describe('fixed-timestep accumulator (spec §2)', () => {
  const ticksOver = (ms: number, speed: number, frame = 16): number => {
    let acc = 0;
    let total = 0;
    for (let t = 0; t < ms; t += frame) {
      const r = advance(acc, frame, speed);
      acc = r.acc;
      total += r.ticks;
    }
    return total;
  };

  it('runs 1/2/4 ticks per second at 1×/2×/4× and none when paused', () => {
    expect(ticksOver(10_000, 0)).toBe(0);
    expect(ticksOver(10_000, 1)).toBeCloseTo(10, -0.5);
    expect(ticksOver(10_000, 2)).toBeCloseTo(20, -0.5);
    expect(ticksOver(10_000, 4)).toBeCloseTo(40, -0.5);
  });

  it('clamps a long frame so a sleeping tab does not burst', () => {
    expect(advance(0, 60_000, 4).ticks).toBe(1);
  });

  it('drops the carried fraction when paused, and ignores a clock that ran backwards', () => {
    expect(advance(0.9, 16, 0)).toEqual({ ticks: 0, acc: 0 });
    expect(advance(0, -500, 4).ticks).toBe(0);
  });
});

/** A clock and a frame scheduler a test turns by hand. */
function manual() {
  let t = 0;
  let next: (() => void) | null = null;
  let handle = 0;
  return {
    now: () => t,
    request: (f: () => void) => {
      next = f;
      return ++handle;
    },
    cancel: () => {
      next = null;
    },
    /** Moves the clock and runs the pending frame, as the browser would. */
    frame(ms: number): void {
      t += ms;
      const f = next;
      next = null;
      f?.();
    },
    get pending(): boolean {
      return next !== null;
    },
  };
}

function rig(opts: { modal?: () => boolean } = {}) {
  const clock = manual();
  const store = createStore(createGame(5));
  const played: number[] = [];
  const frames: number[] = [];
  const loop = new Loop({ store, now: clock.now, request: clock.request, cancel: clock.cancel, modal: opts.modal, played: (ms) => played.push(ms), frame: (n) => frames.push(n) });
  return { clock, store, loop, played, frames };
}

describe('Loop', () => {
  it('does nothing while paused, and the game starts paused', () => {
    const { clock, store, loop, frames } = rig();
    expect(store.game.world.speed).toBe(0);
    loop.start();
    for (let i = 0; i < 100; i++) clock.frame(16);
    expect(store.game.world.tick).toBe(0);
    expect(store.rev.value).toBe(0);
    expect(frames.every((n) => n === 0)).toBe(true);
  });

  it('runs speed ticks per second, batching ticks into one rev bump per frame', () => {
    const { clock, store, loop } = rig();
    store.dispatch({ t: 'speed', speed: 4 });
    const revAfterCommand = store.rev.value;
    loop.start();
    clock.frame(0); // the first frame only reads the clock
    let bumps = 0;
    let last = store.rev.value;
    for (let i = 0; i < 625; i++) {
      clock.frame(16); // 10 s of frames
      if (store.rev.value !== last) bumps += 1;
      last = store.rev.value;
    }
    expect(store.game.world.tick).toBeGreaterThanOrEqual(39);
    expect(store.game.world.tick).toBeLessThanOrEqual(41);
    // 4 ticks a second at 62.5 frames a second: one tick per ~15 frames, never a bump without a tick.
    expect(bumps).toBe(store.game.world.tick);
    expect(store.rev.value - revAfterCommand).toBe(bumps);
  });

  it('a long frame runs a batch of ticks with one bump (the clamp keeps it small)', () => {
    const { clock, store, loop } = rig();
    store.dispatch({ t: 'speed', speed: 4 });
    loop.start();
    clock.frame(0);
    const before = store.rev.value;
    clock.frame(1000); // clamped to 250 ms = 1 tick at 4×
    expect(store.game.world.tick).toBe(1);
    expect(store.rev.value - before).toBe(1);
  });

  it('a modal screen stops time and drops the accumulator', () => {
    let modal = false;
    const { clock, store, loop } = rig({ modal: () => modal });
    store.dispatch({ t: 'speed', speed: 4 });
    loop.start();
    clock.frame(0);
    for (let i = 0; i < 20; i++) clock.frame(16);
    const at = store.game.world.tick;
    expect(at).toBeGreaterThan(0);
    modal = true;
    for (let i = 0; i < 200; i++) clock.frame(16);
    expect(store.game.world.tick).toBe(at);
    modal = false;
    clock.frame(16);
    expect(store.game.world.tick).toBeLessThanOrEqual(at + 1); // no burst of the time spent behind the screen
  });

  it('does not tick a company that is bankrupt or sold, and reports the ms of play it covered', () => {
    const { clock, store, loop, played } = rig();
    store.dispatch({ t: 'speed', speed: 4 });
    loop.start();
    clock.frame(0);
    for (let i = 0; i < 40; i++) clock.frame(16);
    expect(played.length).toBeGreaterThan(0);
    expect(played.every((ms) => ms >= 0 && ms <= 250)).toBe(true);
    store.game.world.status = 'bankrupt';
    const at = store.game.world.tick;
    for (let i = 0; i < 40; i++) clock.frame(16);
    expect(store.game.world.tick).toBe(at);
  });

  it('stop() ends the frames, and start() resumes without a burst', () => {
    const { clock, store, loop } = rig();
    store.dispatch({ t: 'speed', speed: 4 });
    loop.start();
    expect(loop.running).toBe(true);
    clock.frame(0);
    loop.stop();
    expect(loop.running).toBe(false);
    expect(clock.pending).toBe(false);
    clock.frame(10_000);
    expect(store.game.world.tick).toBe(0);
    loop.start();
    clock.frame(10_000); // first frame after a start reads the clock only
    expect(store.game.world.tick).toBe(0);
  });
});

describe('Store', () => {
  it('logs accepted commands only, bumps rev, and returns the reason for a refusal', () => {
    const store = createStore(createGame(5));
    expect(store.dispatch({ t: 'speed', speed: 2 })).toBeNull();
    expect(store.rev.value).toBe(1);
    expect(store.log).toEqual([{ tick: 0, c: { t: 'speed', speed: 2 } }]);
    const refused = store.dispatch({ t: 'place', kind: 'rack', x: -5, y: -5 });
    expect(refused).not.toBeNull();
    expect(store.rev.value).toBe(1);
    expect(store.log.length).toBe(1);
  });

  it('delivers the events of a tick batch once, to every listener, until it unsubscribes', () => {
    const store = createStore(createGame(5));
    store.dispatch({ t: 'speed', speed: 1 });
    const a: GameEvent[][] = [];
    const b: GameEvent[][] = [];
    const offA = store.on((e) => a.push(e));
    store.on((e) => b.push(e));
    const events = store.advance(300);
    expect(a.length).toBeLessThanOrEqual(1);
    expect(a.flat()).toEqual(events);
    expect(b.flat()).toEqual(events);
    offA();
    store.advance(300);
    expect(a.flat().length).toBe(events.length);
    expect(b.flat().length).toBeGreaterThanOrEqual(events.length);
    expect(store.advance(0)).toEqual([]);
  });

  it('replace() starts a new log and bumps rev', () => {
    const store = createStore(createGame(5));
    store.dispatch({ t: 'speed', speed: 2 });
    const next = createGame(6);
    store.replace(next);
    expect(store.game).toBe(next);
    expect(store.log.length).toBe(0);
    expect(store.rev.value).toBe(2);
  });

  /** A short played game: a rack, a server and some time, with commands at several ticks. */
  function play(store: ReturnType<typeof createStore>): void {
    const cmds: Command[] = [{ t: 'speed', speed: 4 }, { t: 'place', kind: 'shelf', x: 1, y: 1 }];
    for (const c of cmds) store.dispatch(c);
    store.advance(50);
    store.dispatch({ t: 'speed', speed: 2 });
    store.advance(120);
  }

  it('its replay log reproduces the game, hash for hash', () => {
    const store = createStore(createGame(7));
    play(store);
    const lines = replay(store.replayLog());
    expect(lines.at(-1)?.hash).toBe(store.hash());
    expect(lines.at(-1)?.tick).toBe(store.game.world.tick);
  });

  it('folds the oldest entries into the base when the log is full, and still replays to the same hash', () => {
    const store = createStore(createGame(7));
    store.dispatch({ t: 'speed', speed: 4 });
    for (let i = 0; i < LOG_MAX + 40; i++) {
      store.dispatch({ t: 'speed', speed: i % 2 === 0 ? 2 : 4 });
      if (i % 50 === 0) store.advance(3);
    }
    expect(store.log.length).toBeLessThanOrEqual(LOG_MAX);
    expect(store.log.length).toBeGreaterThan(LOG_MAX / 2 - 1);
    expect(store.base().world.tick).toBeGreaterThan(0);
    expect(replay(store.replayLog()).at(-1)?.hash).toBe(store.hash());
  });

  it('hash() is the core hash of the live game', () => {
    const store = createGame(9);
    const s = createStore(store);
    expect(s.hash()).toBe(hashState(store));
    tick(store);
  });
});
