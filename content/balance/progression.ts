// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 eras (DESIGN §25.1, decision V15) replace the v0.2 company tiers; the index is still `tier`.
// To reach an era: every goal met (from what you did), then the turning-point act, which costs moveCost.
// V22 goals (DESIGN §28.4): peakLoad (the most compute served at once), clients (contracts completed plus renewals
// accepted), attacks (DDoS attacks weathered), rep, sites, automation (the automation level: every learned script's
// level added up, §28.3). Rewards:
// contract slots (the anchor takes none), room cap, pay (what a unit of compute fetches in a new offer, × the rates in
// contracts.ts: compute gets cheaper from the Network era, decision B21), offerMax (the largest offer before reputation, reach and the
// Course), anchorCap (the compute your friend's MMO grows toward, before reach), the mains feed, the room's minimum
// size and the cooling multiplier (the Data Hall's raised floor).
export const progression = {
  eras: [
    { name: 'Basement',  act: '',                           moveCost: 0,       goals: {},                                      slots: 3,  roomMaxCols: 10, pay: 1, offerMax: 15,    anchorCap: 18,    mainsW: 700,    cols: 10, rows: 6,  coolingMult: 1 },
    { name: 'Garage',    act: 'Move into the Garage',       moveCost: 4_000,   goals: { peakLoad: 20, clients: 3, automation: 1 }, slots: 4,  roomMaxCols: 16, pay: 1, offerMax: 40,    anchorCap: 70,    mainsW: 1_500,  cols: 12, rows: 7,  coolingMult: 1 },
    { name: 'Data Hall', act: 'Sign the Data Hall lease',   moveCost: 8_000,   goals: { peakLoad: 120, clients: 10, attacks: 3, automation: 5 }, slots: 6,  roomMaxCols: 22, pay: 1, offerMax: 120,   anchorCap: 240,   mainsW: 3_000,  cols: 16, rows: 8,  coolingMult: 1.15 },
    { name: 'Network',   act: 'Open a second site',         moveCost: 30_000,  goals: { peakLoad: 600, rep: 40, automation: 10 }, slots: 8,  roomMaxCols: 26, pay: 0.6, offerMax: 260,   anchorCap: 520,   mainsW: 6_000,  cols: 18, rows: 9,  coolingMult: 1.15 },
    { name: 'Global',    act: 'Go global',                  moveCost: 75_000,  goals: { sites: 3, peakLoad: 2_000, automation: 16 }, slots: 10, roomMaxCols: 30, pay: 0.45, offerMax: 600,   anchorCap: 1_100, mainsW: 8_000,  cols: 20, rows: 10, coolingMult: 1.15 },
    { name: 'Autonomy',  act: 'Hand over the keys',         moveCost: 150_000, goals: { peakLoad: 6_000, automation: 37 },      slots: 12, roomMaxCols: 30, pay: 0.35, offerMax: 1_000, anchorCap: 2_000, mainsW: 10_000, cols: 20, rows: 10, coolingMult: 1.15 },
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
