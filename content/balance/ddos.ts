// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// DDoS attacks (DESIGN §15.2). Strength is a share of public compute, rolled at the warning.
export const ddos = {
  fromTier: 2,
  firstMin: 48, // ticks after Tier 2 is reached
  firstMax: 96,
  gapMin: 72,
  gapMax: 144,
  warnTicks: 3,
  durationMin: 6,
  durationMax: 12,
  minStrength: 20,
  fracMin: 0.5,
  fracMax: 1.2,
  firewallAbsorb: 200, // M108 (B21): 50 when only the studio's live games faced the internet; every client does since V22
  repRepelled: 1,
  firstMult: 0.5, // the first attack of a company is a half-strength probe, so it teaches before it hurts
  rngSalt: 0xdd05, // own RNG stream, like the market
} as const;
