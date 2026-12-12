// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.5 server builds (DESIGN §17.1, SB1). costFrac × the chassis price, per server. watts, heat and compute
// multiply. V22 (DESIGN §28.2.4): with rack roles gone, each part has one compute multiplier, and a GPU rack is
// the only kind that can host AI training.
export const parts = {
  cpu: {
    standard:  { tier: 1, costFrac: 0,    watts: 1,    heat: 1,    compute: 1 },
    highClock: { tier: 2, costFrac: 0.2,  watts: 1.15, heat: 1.25, compute: 1.25 },
    manyCore:  { tier: 3, costFrac: 0.35, watts: 1.25, heat: 1.35, compute: 1.4 },
  },
  mem: {
    standard: { tier: 1, costFrac: 0,   watts: 1,    heat: 1,    compute: 1 },
    highMem:  { tier: 3, costFrac: 0.2, watts: 1.05, heat: 1.05, compute: 1.1 },
  },
  accel: {
    none: { tier: 1, costFrac: 0,   watts: 1,   heat: 1,    compute: 1 },
    gpu:  { tier: 4, costFrac: 0.6, watts: 1.6, heat: 1.7,  compute: 1.5 },
  },
  psu: {
    standard: { tier: 1, costFrac: 0,    watts: 1,    heat: 1,    compute: 1 },
    titanium: { tier: 2, costFrac: 0.15, watts: 0.85, heat: 0.88, compute: 1 },
  },
} as const;
