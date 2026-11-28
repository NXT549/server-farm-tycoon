// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v2.0 tech from doing (DESIGN §25.2, decision RT1): licences are retired. A tech can be used from `era`;
// it's learned when experience counter `exp` reaches `need` (experience before the era still counts).
// exp 'kit' = granted on reaching the era. Item techs share the item's id.
export const tech = {
  // The Basement (DESIGN §25.4): a wire shelf of tower PCs and a box fan.
  shelf:      { era: 1, exp: 'kit', need: 0 },
  tower:      { era: 1, exp: 'kit', need: 0 },
  boxFan:     { era: 1, exp: 'kit', need: 0 },
  // The Garage's kit: racks, rack servers, switches, cables. The fuse and the heat teach the rest.
  rack:       { era: 2, exp: 'kit', need: 0 },
  basic:      { era: 2, exp: 'kit', need: 0 },
  netSwitch:  { era: 2, exp: 'kit', need: 0 },
  cables:     { era: 2, exp: 'kit', need: 0 },
  fanWall:    { era: 2, exp: 'hotHours', need: 40 },
  pdu:        { era: 2, exp: 'overloads', need: 6 },
  ups:        { era: 2, exp: 'flickers', need: 1 },
  firewall:   { era: 2, exp: 'attacks', need: 1 },
  battery:    { era: 3, exp: 'peakTariffHours', need: 24 },
  solar:      { era: 3, exp: 'batteries', need: 1 },
  crac:       { era: 3, exp: 'hotHours', need: 400 },
  pro:        { era: 3, exp: 'computeHours', need: 50_000 },
  substation: { era: 3, exp: 'overloads', need: 60 },
  sites:      { era: 4, exp: 'kit', need: 0 }, // remote sites (DESIGN §25.5)
  blade:      { era: 4, exp: 'peakPlayers', need: 8_000 },
  chiller:    { era: 4, exp: 'peakPlayers', need: 8_000 },
  // Global: autopilots, learned by doing their job by hand many times (DESIGN §25.6). B16: set above what a
  // company has done by the Global move (bot: ~360 fixes, ~21M player-hours, ~38 releases, ~41 events), so
  // the Global era is where you learn them by hand. (B15 had lowered them so all were ready on arrival.)
  autoOps:     { era: 5, exp: 'fixes', need: 500 },
  autoScale:   { era: 5, exp: 'playerHours', need: 40_000_000 },
  autoStudio:  { era: 5, exp: 'releases', need: 55 },
  autoLiveOps: { era: 5, exp: 'events', need: 75 },
  // Autonomy: the Course.
  directives:  { era: 6, exp: 'kit', need: 0 },
} as const;
