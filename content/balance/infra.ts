// Part of BALANCE (content/balance/index.ts). v3 "98" Projects on the globe (V21, DESIGN §27.8.4, decision B19): the
// late game's big purchases. One at a time, each once per company. Each multiplies site reach (V22: how much bigger
// new clients' offers and the anchor's cap grow with every remote site, sites.reachPerSite), and Edge Caches
// multiply web and streaming clients' need by edgeNeed (DESIGN §28.2.4). Built over `days`, the countdown in timers.
export const infra = {
  undersea: { era: 4, price: 60_000, days: 4, siteReach: 1.25, edgeNeed: 1 },
  edge: { era: 4, price: 45_000, days: 3, siteReach: 1, edgeNeed: 0.9 },
  satellite: { era: 5, price: 150_000, days: 6, siteReach: 1.3, edgeNeed: 1 },
  orbit: { era: 6, price: 400_000, days: 10, siteReach: 1.5, edgeNeed: 1 },
} as const;
