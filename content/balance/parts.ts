// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.5 server builds (DESIGN §17.1, SB1). costFrac × the chassis price, per server. watts and heat
// multiply; compute multiplies by the rack's role (a role missing from `compute` gets ×1). v0.9
// (GS5): parts help per role: GPUs and High-Memory build games fast, Many-Core hosts the most players.
export const parts = {
  cpu: {
    standard:  { tier: 1, costFrac: 0,    watts: 1,    heat: 1,    compute: {} },
    highClock: { tier: 2, costFrac: 0.2,  watts: 1.15, heat: 1.25, compute: { contracts: 1.25, dev: 1.2, live: 1.25 } },
    manyCore:  { tier: 3, costFrac: 0.35, watts: 1.25, heat: 1.35, compute: { contracts: 1.4, dev: 1.3, live: 1.5 } },
  },
  mem: {
    standard: { tier: 1, costFrac: 0,   watts: 1,    heat: 1,    compute: {} },
    highMem:  { tier: 3, costFrac: 0.2, watts: 1.05, heat: 1.05, compute: { contracts: 1.1, dev: 1.3, live: 1.3 } },
  },
  accel: {
    none: { tier: 1, costFrac: 0,   watts: 1,   heat: 1,    compute: {} },
    gpu:  { tier: 4, costFrac: 0.6, watts: 1.6, heat: 1.7,  compute: { dev: 2.5, live: 1.2 } },
  },
  psu: {
    standard: { tier: 1, costFrac: 0,    watts: 1,    heat: 1,    compute: {} },
    titanium: { tier: 2, costFrac: 0.15, watts: 0.85, heat: 0.88, compute: {} },
  },
} as const;
