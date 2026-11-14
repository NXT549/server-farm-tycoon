// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.2 rebirth (DESIGN §13.5, decisions RB1–RB4). Founder Points = floor(sqrt(run lifetime / pointsDivisor)).
export const rebirth = { minTier: 4, pointsDivisor: 2500, seedMax: 2_147_483_647 } as const; // seedMax = 2³¹ − 1
