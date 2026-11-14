// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 eras (DESIGN §25.1, decision V15) replace the v0.2 company tiers; the index is still `tier`.
// To reach an era: every goal met (from what you did), then the turning-point act, which costs moveCost.
// Goals: peakPlayers (highest concurrent players), releases (games, DLCs, updates shipped), attacks
// (DDoS attacks weathered), liveGames (live at once), rep. Rewards: contract slots, room cap, offer
// scale, the mains feed, the room's minimum size, the cooling multiplier (the Data Hall's raised floor)
// and lagHit: how much rating lag costs (early players forgive a game run from a basement).
export const progression = {
  eras: [
    { name: 'Basement',  icon: '🏚', act: '',                           moveCost: 0,       goals: {},                                                           slots: 2, roomMaxCols: 10, offerScale: 1,   mainsW: 700,   cols: 10, rows: 6, coolingMult: 1, lagHit: 0.4 },
    { name: 'Garage',    icon: '🚪', act: 'Move into the Garage',       moveCost: 4_000,   goals: { releases: 4, peakPlayers: 600 },                             slots: 3, roomMaxCols: 16, offerScale: 1,   mainsW: 1_500, cols: 12, rows: 7, coolingMult: 1, lagHit: 0.7 },
    { name: 'Data Hall', icon: '🏢', act: 'Sign the Data Hall lease',   moveCost: 15_000,  goals: { releases: 5, peakPlayers: 1_000, attacks: 3 },               slots: 4, roomMaxCols: 22, offerScale: 1,   mainsW: 3_000, cols: 16, rows: 8, coolingMult: 1.15, lagHit: 1 },
    { name: 'Network',   icon: '🌐', act: 'Open a second site',         moveCost: 40_000,  goals: { liveGames: 2, peakPlayers: 4_000, rep: 40 },                slots: 5, roomMaxCols: 26, offerScale: 1,   mainsW: 6_000, cols: 18, rows: 9, coolingMult: 1.15, lagHit: 1 },
    { name: 'Global',    icon: '🌍', act: 'Go global',                  moveCost: 75_000,  goals: { sites: 2, peakPlayers: 6_500, releases: 15 },                slots: 6, roomMaxCols: 30, offerScale: 1,   mainsW: 8_000, cols: 20, rows: 10, coolingMult: 1.15, lagHit: 1 },
    { name: 'Autonomy',  icon: '🤖', act: 'Hand over the keys',         moveCost: 150_000, goals: { autopilots: 3, releases: 25 },                               slots: 8, roomMaxCols: 30, offerScale: 1.1, mainsW: 10_000, cols: 20, rows: 10, coolingMult: 1.15, lagHit: 1 },
  ],
  // Save v1 → v2 migration only: the lifetime earnings at which v0.1 unlocked each item (SV2), and the
  // v0.2 licence tiers and tier lifetime goals, so the old chain still maps an ancient save to a tier.
  v1Unlocks: { ups: 10_000, crac: 15_000, pro: 25_000 },
  legacyLicenceTier: { ups: 2, firewall: 2, battery: 2, crac: 3, pro: 3, substation: 4, chiller: 5, blade: 5 },
  legacyTierLifetime: [0, 2_500, 25_000, 100_000, 550_000, 900_000],
  // Save v11 → v12 (SV14): v1.0 saves land no lower than the Garage, and keep what v1.0 sold without a licence.
  v11MinEra: 2,
  v11Free: ['fanWall', 'pdu'] as const,
} as const;
