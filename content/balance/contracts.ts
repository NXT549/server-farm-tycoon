// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// §6.4, §7
export const contracts = {
  first: { client: 'Local Dental Clinic', compute: 10, payPerTick: 7, duration: 96 },
  offersShown: 3,
  refreshEvery: 12,
  maxComputeBase: 15,
  maxComputePerRep: 0.35, // spec 3; B1 0.7; B3 0.35 (slots now grow with tiers, so offers grow slower)
  minComputeFrac: 0.3,
  computeStep: 5,
  rateMin: 0.34, // B3 0.45 (was 0.55); B8 0.34 ($1M back to ~3h for a person)
  rateMax: 0.5, // B3 0.65 (was 0.8); B8 0.5
  durationMin: 72,
  durationMax: 240,
  startSatisfaction: 100, // decision C2
  satServed: 2,
  satUnserved: 5,
  satMax: 100,
  unhappyAt: 50, // warning toast when satisfaction falls to this
  cancelPenaltyTicks: 5,
  completeBonusTicks: 10,
  repCancelled: 8,
  repManualCancel: 4,
  repCompleted: 1, // spec 3 (B1)
  repDailyUptime: 0.25, // spec 1 (B1: reputation keeps growing for most of the game)
  repMin: 0,
  repMax: 100, // contract slots now come from the era (U2, BALANCE.progression)
} as const;
