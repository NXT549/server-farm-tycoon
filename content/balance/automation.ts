// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 autopilots (DESIGN §25.6): each costs feePerTick an hour while it runs; from alwaysOnEra every
// learned one runs for good. They keep reserveHours of running costs (at least reserveFloor) and spend
// only with spendShare × the price spare. Self-healing services sites under siteServiceAt; Auto-scaling
// and the Live-ops Director size for the evening crowd × headroom; the Release Pipeline ships content
// for games under fadeAt freshness (expansions, up to maxDlcs) or rated under patchBelow (updates, up to
// maxUpdates) and releases at releaseAt; the Director runs events on games rated eventMinRating+ during
// holidays or under eventFreshBelow freshness, and teases games from marketFrom done with a hypeMargin.
export const automation = { feePerTick: 25, alwaysOnEra: 6, reserveHours: 24, reserveFloor: 2_000, spendShare: 2, siteServiceAt: 0.6, headroom: 1.15, fadeAt: 0.5, maxDlcs: 4, patchBelow: 60, maxUpdates: 3, releaseAt: 1.2, eventMinRating: 55, eventFreshBelow: 0.6, marketFrom: 0.85, hypeMargin: 8 } as const;
