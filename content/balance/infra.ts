// Part of BALANCE (content/balance/index.ts). v3 "98" Projects on the globe (V21, DESIGN §27.8.4, decision B19): the
// late game's big purchases, and the last era's goal (v2.2's L59). One at a time, each once per company. Each
// multiplies site reach (the audience every remote site adds: sites.reachPerSite), and Edge Caches every game's
// audience. Built over `days`, the countdown in timers.
export const infra = {
  undersea: { era: 4, price: 60_000, days: 4, siteReach: 1.25, audience: 1 },
  edge: { era: 4, price: 45_000, days: 3, siteReach: 1, audience: 1.1 },
  satellite: { era: 5, price: 150_000, days: 6, siteReach: 1.3, audience: 1 },
  orbit: { era: 6, price: 400_000, days: 10, siteReach: 1.5, audience: 1 },
} as const;
