// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 remote sites (DESIGN §25.5). The first site comes with the Network era's act; later ones cost
// openCost × openGrowth^(sites so far). A module adds computePerModule; its price grows by moduleGrowth.
// Power: compute × the blueprint's W per compute × PUE (1 + puePerDegree per °C above pueFrom).
// Health falls wearPerTick × (1 + wearPerDegree per °C above the usual air, at least wearMin) and
// capacity follows it down to healthFloor; a service costs serviceCostPerModule × modules × the missing health.
// V22: every remote site widens your reach by reachPerSite: bigger offers, and a bigger cap for the anchor.
export const sites = {
  openCost: 40_000,
  openGrowth: 1.3,
  moduleCost: 15_000,
  moduleGrowth: 1.35,
  computePerModule: 150,
  defaultWattsPerCompute: 20,
  puePerDegree: 0.03,
  pueFrom: 12,
  wearPerTick: 0.0015,
  wearPerDegree: 0.03,
  wearMin: 0.5,
  healthFloor: 0.4,
  serviceCostPerModule: 3_000,
  reachPerSite: 0.2,
} as const;
