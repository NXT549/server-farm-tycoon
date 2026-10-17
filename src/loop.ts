// Fixed-timestep accumulator (spec §2). Pure so it can be tested without a browser.
import { BALANCE } from './balance';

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
