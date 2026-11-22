// Frame timing (rebuild step 7.4): how long frames and tick batches take, over the last few hundred frames. It
// feeds the bug report ("the game was running at 9 fps") and, later, the DEV overlay. Pure: the shell passes the
// times in, so a test needs no clock.
export interface PerfSnapshot {
  frames: number;
  /** Mean frame time, ms. */
  avgMs: number;
  /** 95th-percentile frame time, ms. */
  p95Ms: number;
  maxMs: number;
  /** The most ticks one frame had to run (a burst after a long frame). */
  maxTicks: number;
  /** Mean ms the core spent per tick, over frames that ran any. */
  tickMs: number;
}

/** Frames kept. */
export const PERF_FRAMES = 300;
const P95 = 0.95;

export class FrameStats {
  private readonly frames: number[] = [];
  private maxTicks = 0;
  private tickTotalMs = 0;
  private tickCount = 0;

  /** `frameMs` is the time from the last frame to this one; `ticks` and `simMs` are what this frame's batch ran and took. */
  record(frameMs: number, ticks = 0, simMs = 0): void {
    this.frames.push(frameMs);
    if (this.frames.length > PERF_FRAMES) this.frames.shift();
    if (ticks > this.maxTicks) this.maxTicks = ticks;
    if (ticks > 0) {
      this.tickTotalMs += simMs;
      this.tickCount += ticks;
    }
  }

  snapshot(): PerfSnapshot {
    const sorted = [...this.frames].sort((a, b) => a - b);
    const n = sorted.length;
    const sum = sorted.reduce((a, x) => a + x, 0);
    return {
      frames: n,
      avgMs: n ? sum / n : 0,
      p95Ms: n ? (sorted[Math.min(n - 1, Math.floor(n * P95))] ?? 0) : 0,
      maxMs: n ? (sorted[n - 1] ?? 0) : 0,
      maxTicks: this.maxTicks,
      tickMs: this.tickCount ? this.tickTotalMs / this.tickCount : 0,
    };
  }

  reset(): void {
    this.frames.length = 0;
    this.maxTicks = 0;
    this.tickTotalMs = 0;
    this.tickCount = 0;
  }
}
