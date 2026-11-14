// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 story (DESIGN §25.7): moments, and Founder's Calls on their own RNG stream: from callFromEra,
// one every callGapMin–callGapMax days; a call waits callDays, then its default answer is taken.
// The rest are the calls' effects: a publisher's floor and days of revenue, the streamer's viral hours,
// crunch's share of the work, the pledge's price and site discount, the merger's, the sunset's and the IPO's cash.
export const story = { rngSalt: 0x5702, callFromEra: 2, callFirstDays: 3, callGapMin: 4, callGapMax: 7, callDays: 3, offerMin: 25_000, offerDays: 20, streamTicks: 12, crunchShare: 0.25, pledgeCost: 15_000, pledgeMult: 0.9, mergerCash: 100_000, sunsetCost: 20_000, ipoCash: 250_000,
  // Founder's Calls' effects (DESIGN §25.7): cash in $, fans as a count or a multiplier, reputation and rating points.
  calls: {
    guild: { hostCost: 400, hostFans: 300, hostRating: 5, chargeCash: 800, chargeRating: -4 },
    streamer: { fans: 600, rep: 2 },
    publisher: { sellFans: 0.7, keepFans: 1.15, keepRep: 3 },
    crunch: { rep: -2 },
    oldTower: { keepFans: 1.1, keepRep: 2, recycleCash: 50 },
    pledge: { rep: 5, declineRep: -1 },
    tour: { cost: 1_000, fans: 400, rep: 2 },
    merger: { fans: 0.75, rep: -5, refuseRep: 3 },
    openSource: { cost: 5_000, fans: 1.25, rep: 4 },
    sunset: { keepFans: 1.1, keepRep: 3, dropFans: 0.85 },
    ipo: { refuseRep: 4 },
    museum: { fans: 1.2, rep: 5 },
  },
  // Moments' triggers (their text says these numbers in words): players online, games live, sites, the hour.
  moments: { hundred: 100, thousand: 1_000, theSea: 5_000, goodPing: 10_000, twoWorlds: 2, twoLights: 2, threeAmHour: 3 },
} as const;
