// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.7 bank (DESIGN §19.2, decisions BK1, BK2): one loan at a time, the largest one the tier
// allows. You owe amount × (1 + fee); the bank takes repayShare of everything you earn each tick
// until it's paid. Fixed daily instalments (BK1) bankrupted every careful bot, so repayment
// follows income and can't put you below $0 by itself.
export const bank = {
  loans: [
    { tier: 1, amount: 5_000 },
    { tier: 3, amount: 40_000 },
    { tier: 5, amount: 300_000 },
  ],
  fee: 0.25,
  repayShare: 0.25,
} as const;
