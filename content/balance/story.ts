// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 story (DESIGN §25.7): moments, and Founder's Calls on their own RNG stream: from callFromEra,
// one every callGapMin–callGapMax days; a call waits callDays, then its default answer is taken.
// V22 (DESIGN §28.5.2): the calls are a hosting company's; the pledge's price and site discount, the merger's,
// the sunset's and the IPO's cash stay.
export const story = { rngSalt: 0x5702, callFromEra: 2, callFirstDays: 3, callGapMin: 4, callGapMax: 7, callDays: 3, pledgeCost: 15_000, pledgeMult: 0.9, mergerCash: 100_000, sunsetCost: 20_000, ipoCash: 250_000,
  // Founder's Calls' effects: cash in $, reputation in points, satisfaction in points; multipliers on the anchor's
  // cap (growth), on its pay, and on fintech pay and script prices, kept for good once answered.
  calls: {
    guild: { hostCost: 400, hostGrowth: 1.1, chargeCash: 800, chargeSatisfaction: -10 },
    streamer: { cost: 500, growth: 1.2, rep: 2 },
    cryptoMiner: { cash: 20_000, rep: -4, refuseRep: 2 },
    poacher: { pay: 0.8, rep: 3, goodbyeHours: 240 },
    oldTower: { keepRep: 2, recycleCash: 50 },
    pledge: { rep: 5, declineRep: -1 },
    nightShift: { retrainCost: 10_000, retrainRep: 4, letGoCash: 5_000, letGoRep: -3 },
    audit: { cost: 25_000, fintechPay: 1.1 },
    merger: { rep: -5, refuseRep: 3 },
    openSource: { cost: 5_000, rep: 4, scriptPrices: 0.9 },
    sunset: { keepRep: 3 },
    ipo: { refuseRep: 4 },
    museum: { rep: 5 },
  },
  // Moments' triggers (their text says these numbers in words): the anchor's players, sites, the hour.
  moments: { hundred: 100, thousand: 1_000, theSea: 5_000, goodPing: 10_000, twoLights: 2, threeAmHour: 3 },
} as const;
