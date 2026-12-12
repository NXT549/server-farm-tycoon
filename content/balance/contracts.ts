// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// §6.4, §7. V22 (DESIGN §28.2): offers are sized by the era (progression.eras[].offerMax) more than by reputation.
export const contracts = {
  first: { client: 'Local Dental Clinic', compute: 10, payPerTick: 7, duration: 96 },
  offersShown: 3,
  refreshEvery: 12,
  /** An offer's largest size is the era's offerMax × (1 + reputation × offerPerRep), × reach and the Course. */
  offerPerRep: 0.005,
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
  repMax: 100, // contract slots come from the era (U2, BALANCE.progression)
  /**
   * V22 renewals (DESIGN §28.2.3): a contract that ends at `at` satisfaction or more offers to renew, `growth` × the
   * compute (rounded to computeStep) and `pay` × the rate, for a fresh term; the offer stays keepHours. Decision CL2
   * (M105): no bigger than `cap` × the largest offer of its type now, and its rate no more than `pay` × the best fresh
   * rate for its type.
   */
  renew: { at: 80, growth: 1.25, pay: 1.05, keepHours: 24, cap: 1.5 },
  /**
   * V22 the anchor (DESIGN §28.2.2): your friend's MMO, a game client with no end date and no slot. It starts at
   * `start` compute; each fully served hour it closes `growth` of the gap to its cap (progression.eras[].anchorCap ×
   * reach); each hour it lags it loses churn × (1 − served) of itself, never below `min`. It pays payPerCompute an
   * hour per compute of its need, and shows its need as players (computePerPlayer each). It never cancels: every
   * hour under unhappyAt satisfaction costs repLossPerHour reputation.
   */
  anchor: { start: 2.4, growth: 0.01, churn: 0.04, min: 1, payPerCompute: 0.55, computePerPlayer: 0.03, repLossPerHour: 0.05 },
} as const;
