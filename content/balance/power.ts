// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// §6.1, §6.5
// fuseTicks (v2.0, DESIGN §25.4): in the Basement an overload blows the fuse: everything trips and stays off this long.
// strainShare (v2.0, DESIGN §25.2): an hour at this share of capacity or more counts as power experience.
export const power = { restartDelay: 2, electricityPerW: 0.0039, overloadToastEvery: 6, fuseTicks: 3, strainShare: 0.9 } as const; // spec 0.004; B1 0.0035; B3 0.0055; B8 0.0042 (lower pay pushed the share past 20%)
