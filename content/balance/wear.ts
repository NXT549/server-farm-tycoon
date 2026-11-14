// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.6 server wear (DESIGN §18.1). Online servers gain wear each tick (×hotMult above heat.warn,
// ×critMult above heat.crit, ×roleMult for dev racks). From failFrom a worn server may fail:
// chance per tick = failMax × ((wear − failFrom) / (1 − failFrom))². Servicing costs
// server price × serviceFrac × wear (× repair modifiers) and resets wear; a repair resets it too.
export const wear = {
  perTick: 0.0011, // B9: ~550 ticks (23 in-game days, ~9 min at 1×) to failFrom when cool (M29 start 0.00043)
  hotMult: 3,
  critMult: 8,
  roleMult: { dev: 1.3 } as Partial<Record<string, number>>, // v0.9: build servers wear faster (GS5)
  serverMult: { tower: 1.6 } as Partial<Record<string, number>>, // v2.0: second-hand towers wear out fast (DESIGN §25.4)
  failFrom: 0.6,
  failMax: 0.01,
  serviceFrac: 0.3, // B9 (M29 0.2): a service at the worn line (18% of price) stays cheaper than a repair (25%)
  toastEvery: 24,
  rngSalt: 0x3ea5, // own RNG stream, like DDoS, so the main stream is untouched
} as const;
