// Part of BALANCE (content/balance/index.ts). V22 scripts (DESIGN §28.3, decision SC1), what every script shares:
// levels run to maxLevel, and level n + 1 costs the script's priceBase × priceGrowth^(n − 1). From alwaysOnEra every
// learned script runs for good (the autopilots' rule, AU1). A script keeps reserveHours of running costs in reserve (at
// least reserveFloor, low enough for a Basement repair) and buys machines only with spendShare × the price spare.
export const automation = { alwaysOnEra: 6, maxLevel: 5, priceGrowth: 2.5, reserveHours: 24, reserveFloor: 250, spendShare: 2 } as const;
