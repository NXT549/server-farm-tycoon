// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// §6.2. mult is 2.5, not the spec's 2: decision H1 (the spec's sanity check fails at 2).
export const heat = { ambient: 22, mult: 2.5, approach: 0.15, diffusion: 0.1, warn: 35, crit: 45, failChance: 0.02, toastEvery: 12 } as const;
