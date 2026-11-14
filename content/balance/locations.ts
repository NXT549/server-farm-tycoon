// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.7 locations (DESIGN §19.1, decision LO1): a new game starts in Hometown; every company founded
// after a sale or bankruptcy picks one. The room's
// ambient is heat.ambient + ambientDelta; the multipliers stack with upgrades and skills.
export const locations = {
  // v0.8 solarMult scales Rooftop Solar (DESIGN §22.4, LO2).
  hometown: { ambientDelta: 0, electricityMult: 1, payMult: 1, ddosMult: 1, solarMult: 1 },
  nordic: { ambientDelta: -10, electricityMult: 0.8, payMult: 0.9, ddosMult: 1, solarMult: 0.6 }, // cold air, hydro power, far from clients, short grey days
  desert: { ambientDelta: 8, electricityMult: 0.55, payMult: 1, ddosMult: 1, solarMult: 1.6 }, // solar power, hot days
  metro: { ambientDelta: 0, electricityMult: 1.35, payMult: 1.15, ddosMult: 1.3, solarMult: 0.8 }, // prime clients, pricey grid, a target (M34: pay 1.2 → 1.15); shaded roofs
} as const;
