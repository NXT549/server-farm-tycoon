// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.3 bigger racks (DESIGN §14.1, R1): size steps after the base 4 slots. Bulk Purchasing applies.
export const racks = {
  sizes: [
    // M20: $2,500 / $6,000 cost more per slot than expanding the room, so nobody grew racks.
    { slots: 8, tier: 2, cost: 1200 },
    { slots: 12, tier: 4, cost: 3000 },
  ],
} as const;
