// The fixed-timestep loop (rebuild step 7.1, docs/ARCHITECTURE.md §2.3). Ported from src/loop.ts: the
// accumulator is pure and tested without a browser; Loop wraps it in requestAnimationFrame with the
// clock and frame scheduler passed in, so a test drives it by hand.
//
// Per frame: the elapsed time becomes whole ticks, the store runs them as one batch (one `rev` bump,
// events fanned out once), and then the frame is drawn by whoever listens. A modal screen stops time.
import { BALANCE } from '../content/index';
import type { Store } from './store';

const MS_PER_SECOND = 1000; // unit conversion, not a tunable

export interface Advance {
  ticks: number;
  acc: number;
}

/** speed = ticks per second (0 = paused). dtMs is clamped so a sleeping tab doesn't burst. */
export function advance(acc: number, dtMs: number, speed: number): Advance {
  if (speed <= 0) return { ticks: 0, acc: 0 };
  const next = acc + (Math.min(Math.max(dtMs, 0), BALANCE.ui.maxFrameMs) * speed) / MS_PER_SECOND;
  const ticks = Math.floor(next);
  return { ticks, acc: next - ticks };
}

export interface LoopDeps {
  store: Store;
  /** The shell's clock, in ms (performance.now). */
  now: () => number;
  /** Schedules one frame; returns a handle for cancel. */
  request: (frame: () => void) => number;
  cancel: (handle: number) => void;
  /** True while a modal screen is up: time stands still and the accumulator is dropped. */
  modal?: () => boolean;
  /** After every frame that ran at least one tick, with the real ms of play it covered (autosave's clock). */
  played?: (ms: number) => void;
  /** After every frame, ticks or not: the draw. */
  frame?: (ticksRun: number) => void;
}

export class Loop {
  private acc = 0;
  private last: number | null = null;
  private handle: number | null = null;

  constructor(private readonly d: LoopDeps) {}

  get running(): boolean {
    return this.handle !== null;
  }

  start(): void {
    if (this.handle !== null) return;
    this.last = null;
    this.handle = this.d.request(() => this.onFrame());
  }

  stop(): void {
    if (this.handle !== null) this.d.cancel(this.handle);
    this.handle = null;
    this.last = null;
    this.acc = 0;
  }

  /** One frame's worth of work; exposed so a test can step without a scheduler. */
  step(): number {
    const t = this.d.now();
    const dt = this.last === null ? 0 : t - this.last;
    this.last = t;
    const world = this.d.store.game.world;
    const stopped = this.d.modal?.() === true || world.status !== 'running';
    const speed = stopped ? 0 : world.speed;
    const a = advance(this.acc, dt, speed);
    this.acc = a.acc;
    if (a.ticks > 0) {
      this.d.store.advance(a.ticks);
      this.d.played?.(Math.min(Math.max(dt, 0), BALANCE.ui.maxFrameMs));
    }
    this.d.frame?.(a.ticks);
    return a.ticks;
  }

  private onFrame(): void {
    this.handle = null;
    this.step();
    // stop() inside a listener must stick.
    if (this.last !== null) this.handle = this.d.request(() => this.onFrame());
  }
}
