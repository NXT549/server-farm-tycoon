// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// §8
export const events = {
  timerStartsAt: 48,
  gapMin: 48,
  gapMax: 96,
  heatwave: { mult: 1.3, ticks: 24 },
  spike: { mult: 1.5, ticks: 12 },
  logSize: 20,
} as const;
