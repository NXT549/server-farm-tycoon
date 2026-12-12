// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.4 achievements (DESIGN §16.3): thresholds only; definitions live in sim/achievements.ts.
// v0.6: wellOiled servers serviced on the profile; silentTier reached with no worn-out failure; v0.8: offGridW drawn with
// no grid power. V22 (DESIGN §28.5.3): the studio's achievements retired (kept in old profiles, never earned again);
// anchorPlayers your friend's MMO reaches, loyaltyRenewals renewals accepted, fullHouseSlots the fewest slots that count.
export const achievements = { packedSlots: 12, fortress: 10, householdRep: 100, fullFloorCols: 30, wellOiled: 50, silentTier: 4, offGridW: 5000, anchorPlayers: 10_000, loyaltyRenewals: 10, fullHouseSlots: 6 } as const;
