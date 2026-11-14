// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// Streaming demand by hour of day (0–23).
export const streaming = { eveningFrom: 18, eveningMult: 1.5, nightUntil: 6, nightMult: 0.5 } as const;
