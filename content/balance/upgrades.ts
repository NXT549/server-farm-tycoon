// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.2 upgrades (DESIGN §13.4, decision UP1). Effects add per level (level 3 of −6% = −18%).
// Next level costs round(base × growth^level). Reset on rebirth.
export const upgrades = {
  psu:       { tier: 2, max: 5, base: 2000,  growth: 1.8, perLevel: 0.06 }, // server watts −6%
  aisles:    { tier: 2, max: 5, base: 2500,  growth: 1.8, perLevel: 0.1 }, // all cooling +10%
  overclock: { tier: 3, max: 5, base: 4000,  growth: 1.9, perLevel: 0.1, heatPerLevel: 0.06 }, // compute +10%, heat +6%
  energy:    { tier: 3, max: 5, base: 5000,  growth: 1.8, perLevel: 0.08 }, // electricity price −8%
  bulk:      { tier: 3, max: 5, base: 6000,  growth: 1.9, perLevel: 0.05 }, // entity and server prices −5%
  oncall:    { tier: 3, max: 2, base: 8000,  growth: 2.5, perLevel: 0.2, ticksPerLevel: 1 }, // repair cost −20%, time −1 tick
  sales:     { tier: 4, max: 5, base: 20000, growth: 2.0, perLevel: 0.06 }, // contract pay +6%
  accounts:  { tier: 4, max: 3, base: 25000, growth: 2.2, perLevel: 1 }, // satisfaction loss when unserved −1
  filtering: { tier: 3, max: 5, base: 6000,  growth: 1.8, perLevel: 0.1 }, // DDoS attack strength −10% (DESIGN §15.2)
  solar:     { tier: 3, max: 5, base: 2500,  growth: 1.5, perLevel: 2000 }, // v0.8 Rooftop Solar: +W at noon (DESIGN §22.4). B11 (M40 $3,000 ×1.8, 1,500W): later levels never paid back
} as const;
