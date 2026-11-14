// Seeded RNG (sfc32, seeded through splitmix32). The state is plain JSON and lives in the World (world.rng),
// so a save and reload continues the same stream. Never use Math.random() (CLAUDE.md hard rule 2). Copied unchanged from src/rng.ts: the streams must match bit for bit.

export interface RngState {
  s: [number, number, number, number];
}

export function createRng(seed: number): RngState {
  let x = seed >>> 0;
  const splitmix = (): number => {
    x = (x + 0x9e3779b9) | 0;
    let z = x;
    z = Math.imul(z ^ (z >>> 16), 0x21f0aaad);
    z = Math.imul(z ^ (z >>> 15), 0x735a2d97);
    return (z ^ (z >>> 15)) >>> 0;
  };
  const rng: RngState = { s: [splitmix(), splitmix(), splitmix(), splitmix()] };
  // Discard the first outputs so similar seeds diverge quickly.
  for (let i = 0; i < 12; i++) rngNext(rng);
  return rng;
}

/** Returns a float in [0, 1) and advances `rng` in place. The core owns the World, so this is the only way a stream moves. */
export function rngNext(rng: RngState): number {
  let [a, b, c, d] = rng.s;
  const t = (((a + b) | 0) + d) | 0;
  d = (d + 1) | 0;
  a = b ^ (b >>> 9);
  b = (c + (c << 3)) | 0;
  c = (c << 21) | (c >>> 11);
  c = (c + t) | 0;
  rng.s = [a, b, c, d];
  return (t >>> 0) / 4294967296;
}

/** Integer in [min, max], inclusive. */
export function rngInt(rng: RngState, min: number, max: number): number {
  return min + Math.floor(rngNext(rng) * (max - min + 1));
}

/** Float in [min, max). */
export function rngRange(rng: RngState, min: number, max: number): number {
  return min + rngNext(rng) * (max - min);
}

export function rngPick<T>(rng: RngState, items: readonly T[]): T {
  const item = items[Math.floor(rngNext(rng) * items.length)];
  if (item === undefined) throw new Error('rngPick on empty list');
  return item;
}
