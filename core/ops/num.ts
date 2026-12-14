// The big-number guard (V24, DESIGN §31.2). Plain numbers reach 1.8 × 10^308: past that a power or a sum is
// Infinity, and Infinity less Infinity is NaN, which would spread through the state and the save. A number that
// could get there is clamped where it is made.

/** `n`, or the largest finite number of its sign in place of ±Infinity, or 0 in place of NaN. */
export function safe(n: number): number {
  if (Number.isNaN(n)) return 0;
  if (n === Infinity) return Number.MAX_VALUE;
  if (n === -Infinity) return -Number.MAX_VALUE;
  return n;
}
