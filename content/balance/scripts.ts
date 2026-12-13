// Part of BALANCE (content/balance/index.ts). V22 scripts (DESIGN §28.3, decision SC1): each one automates a chore.
// A script is learned like tech (decision RT1, §27.8.2): when exp / need + study / hours ≥ 1 and its era is reached,
// it is learned at level 1, switched off. Levels 2–5 cost priceBase × automation.priceGrowth^(level − 2). A level is
// a row: `every` (hours between runs), `jobs` (chores a run, 'all' for every one waiting) and `fee` ($ an hour while
// it is switched on). The named rules below switch on at a level. Fees follow the income of a script's era (a
// Basement tower earns $2–3 an hour), so that every script running costs a few percent of it (M105: at $1 an hour
// the Basement's three took half of a company's income and every bot company went bankrupt).
const ALL = 'all' as const;

export const scripts = {
  autoRepair: {
    era: 1, exp: 'repairs', need: 8, hours: 200, priceBase: 300,
    every: [4, 2, 1, 1, 1], jobs: [1, 2, 3, 5, ALL], fee: [0.1, 0.15, 0.25, 0.35, 0.5],
    /** From level cheaperFrom, while it runs, every repair costs `cheaper` less; from fasterFrom it takes `faster` × the hours. */
    cheaperFrom: 4, cheaper: 0.2, fasterFrom: 5, faster: 0.5,
  },
  autoService: {
    era: 1, exp: 'services', need: 6, hours: 250, priceBase: 400,
    every: [6, 4, 2, 1, 1], jobs: [1, 1, 2, 3, ALL], fee: [0.1, 0.15, 0.25, 0.35, 0.5],
    /** The wear it services a holder at, by level (a Quick tune, with its bonus): the worn line, then earlier. */
    serviceAt: [0.6, 0.55, 0.5, 0.45, 0.4],
  },
  salesDesk: {
    era: 1, exp: 'accepted', need: 6, hours: 300, priceBase: 500,
    every: [6, 4, 2, 1, 1], jobs: [1, 1, 2, 3, ALL], fee: [0.1, 0.15, 0.25, 0.35, 0.5],
    /** From pickyFrom it passes on an offer paying under poorBelow × the board's mean per compute. While it runs, new offers pay `negotiate` more, by level. */
    pickyFrom: 3, poorBelow: 0.9, negotiate: [0, 0, 0, 0.03, 0.06],
  },
  scheduler: {
    era: 2, exp: 'moves', need: 10, hours: 800, priceBase: 1_500,
    every: [4, 2, 1, 1, 1], jobs: [1, 2, 3, 5, ALL], fee: [0.25, 0.35, 0.5, 0.7, 1],
    /** From latencyFrom it counts hop overhead where it moves a client, from sitesFrom it moves clients to sites, from peakFrom it plans for their busiest hour. */
    latencyFrom: 3, sitesFrom: 4, peakFrom: 5,
  },
  accountManager: {
    era: 2, exp: 'renewals', need: 4, hours: 900, priceBase: 2_000,
    every: [6, 3, 2, 1, 1], jobs: [1, 2, 3, 5, ALL], fee: [0.25, 0.35, 0.5, 0.7, 1],
    /** While it runs, renewals pay `negotiate` more, by level. */
    negotiate: [0, 0, 0.03, 0.03, 0.06],
  },
  provisioner: {
    era: 3, exp: 'serversAdded', need: 60, hours: 2_000, priceBase: 6_000,
    every: [6, 3, 2, 1, 1], jobs: [1, 2, 3, 4, 6], fee: [1, 1.5, 2, 3, 4],
    /** A cluster is near capacity at nearShare used. From coolFrom it adds a server only where the tile still settles under the critical heat line (M108); from bestFrom it buys the best server learned. */
    nearShare: 0.9, coolFrom: 2, bestFrom: 3,
  },
  siteOps: {
    era: 4, exp: 'siteServices', need: 4, hours: 3_000, priceBase: 20_000,
    every: [4, 2, 1, 1, 1], jobs: [1, 1, 2, 3, ALL], fee: [3, 4, 5, 7, 9],
    /** It services a site under serviceAt health, adds a module to a site at nearShare of its compute, and hosts a client that is short at HQ on a site with room. */
    serviceAt: 0.6, nearShare: 0.9,
  },
  orchestrator: {
    era: 5, exp: 'scriptLevels', need: 20, hours: 8_000, priceBase: 50_000,
    every: [1, 1, 1, 1, 1], jobs: [0, 0, 0, 0, 0], fee: [10, 10, 10, 10, 10],
    /** While it runs, every other script's fee is cut by `cut` (by its level) and every script runs every hour. */
    cut: [0.1, 0.2, 0.3, 0.4, 0.5],
  },
} as const;
