// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// §1, §5. Starting cash is unspecified in the spec (S1). Mains was 2,000W in the spec; B1 900W, M20 700W makes
// the first PDU land around Day 4–6 (balance pass B1, tuned with npm run sim).
// v2.0: the mains feed and the room size come from the starting era (progression.eras).
export const start = { cash: 3500, reputation: 10 } as const;
