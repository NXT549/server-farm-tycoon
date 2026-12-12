// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 autopilots (DESIGN §25.6); V22 keeps Self-healing alone until scripts replace it (M105, DESIGN §28.3). It costs
// feePerTick an hour while it runs; from alwaysOnEra it runs for good once learned. It keeps reserveHours of running
// costs (at least reserveFloor) and spends only with spendShare × the price spare; it services sites under siteServiceAt.
export const automation = { feePerTick: 25, alwaysOnEra: 6, reserveHours: 24, reserveFloor: 2_000, spendShare: 2, siteServiceAt: 0.6 } as const;
