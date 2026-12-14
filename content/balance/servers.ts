// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// `growth` (V24, DESIGN §31.3): the next server of a kind costs cost × growth^owned, so each kind gets dearer as
// you buy it; the early kinds climb steeply and the late ones gently.
export const servers = {
  // v2.0 (DESIGN §25.4): a second-hand tower PC: cheap, hot for its compute, wears fast; shelves only.
  tower: { cost: 350,  watts: 150, compute: 6, heat: 4, growth: 1.25 },
  basic: { cost: 600,  watts: 250, compute: 10, heat: 4, growth: 1.15 },
  pro:   { cost: 2800, watts: 700, compute: 40, heat: 9, growth: 1.1 },
  blade: { cost: 9000, watts: 1600, compute: 150, heat: 20, growth: 1.07 }, // DESIGN §13.9: needs a Chiller nearby
} as const;
