// Cinematic timing shared by the screens and the canvas (DESIGN §17.3, decision RA1).
import { BALANCE } from '../balance';

/** 1, or BALANCE.ui.reducedMotion when the player prefers reduced motion. */
export function motionScale(): number {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? BALANCE.ui.reducedMotion : 1;
  } catch {
    return 1;
  }
}

export function cinematicMs(kind: 'sale' | 'found'): number {
  return (kind === 'sale' ? BALANCE.ui.saleCinematicMs : BALANCE.ui.foundCinematicMs) * motionScale();
}

export function clamp01(x: number): number {
  return Math.min(1, Math.max(0, x));
}

export function easeInOut(x: number): number {
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

/** Overshoots a little before settling: tiles "flip in". */
export function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
}
