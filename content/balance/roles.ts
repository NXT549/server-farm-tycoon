// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.9 rack roles (DESIGN §23.4): heatMult scales a rack's server heat. Build servers run flat out.
// The v0.3 rack jobs (mining, shield, hosting, bot farm, science, training, trading) were retired (GS5).
export const roles = {
  contracts: { heatMult: 1 },
  dev: { heatMult: 1.25 },
  live: { heatMult: 1 },
} as const;
