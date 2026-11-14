// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
export const servers = {
  // v2.0 (DESIGN §25.4): a second-hand tower PC: cheap, hot for its compute, wears fast; shelves only.
  tower: { cost: 350,  watts: 150, compute: 6, heat: 4 },
  basic: { cost: 600,  watts: 250, compute: 10, heat: 4 },
  pro:   { cost: 2800, watts: 700, compute: 40, heat: 9 },
  blade: { cost: 9000, watts: 1600, compute: 150, heat: 20 }, // DESIGN §13.9: needs a Chiller nearby
} as const;
