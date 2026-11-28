// Every tunable number lives here (CLAUDE.md hard rule 3). Comments cite the spec section.
// Entity/server records share one shape so they can be indexed by kind without casts.

export const BALANCE = {
  // §1, §5. Starting cash is unspecified in the spec (S1). Mains was 2,000W in the spec; B1 900W, M20 700W.
  // v2.0: PDUs are Garage tech, so the first lands a few minutes after the Garage move (B15).
  // v2.0: the mains feed and the room size come from the starting era (progression.eras).
  start: { cash: 3500, reputation: 10 },

  // §3
  time: { ticksPerDay: 24 },

  // v1.0 calendar (DESIGN §24.2, GS7): a year is four seasons of seasonDays days. Holidays start on
  // day `from` (0-based) of their season and last `days`; a toast warns warnDays ahead.
  calendar: {
    seasonDays: 12,
    holidays: {
      summerSale: { season: 'summer', from: 8, days: 3 },
      winterHolidays: { season: 'winter', from: 8, days: 3 },
    },
    warnDays: 2,
  },

  // §4
  room: { tilePx: 48, expandCols: 4, expandBaseCost: 4000, expandMult: 1.8, zoomMin: 0.5, zoomMax: 2 },

  // §5
  entities: {
    rack:    { cost: 1000, watts: 0,    slots: 4, cooling: 0,  radius: 0, capacityW: 0 },
    // v2.0 the Basement (DESIGN §25.4): a wire shelf holds tower PCs; a box fan cools its neighbours a little.
    shelf:   { cost: 150,  watts: 0,    slots: 3, cooling: 0,  radius: 0, capacityW: 0 },
    boxFan:  { cost: 120,  watts: 40,   slots: 0, cooling: 3,  radius: 1, capacityW: 0 },
    fanWall: { cost: 700,  watts: 100,  slots: 0, cooling: 6,  radius: 1, capacityW: 0 },
    crac:    { cost: 4500, watts: 1200, slots: 0, cooling: 20, radius: 2, capacityW: 0 },
    pdu:     { cost: 1500, watts: 0,    slots: 0, cooling: 0,  radius: 0, capacityW: 3000 },
    ups:     { cost: 3000, watts: 50,   slots: 0, cooling: 0,  radius: 0, capacityW: 0 },
    // v0.2 late-tier content (DESIGN §13.9, decision U3)
    substation: { cost: 8000,  watts: 0,    slots: 0, cooling: 0,  radius: 0, capacityW: 10000 },
    chiller:    { cost: 12000, watts: 2000, slots: 0, cooling: 40, radius: 3, capacityW: 0 },
    // v0.3 DDoS defence (DESIGN §15.2): absorbs ddos.firewallAbsorb attack units.
    firewall:   { cost: 1500,  watts: 150,  slots: 0, cooling: 0,  radius: 0, capacityW: 0 },
    // v0.8 energy (DESIGN §22.2): stores cheap night power for the evening peak; numbers in energy.battery.
    battery:    { cost: 2500,  watts: 0,    slots: 0, cooling: 0,  radius: 0, capacityW: 0 },
    // v0.9 Game Studio (DESIGN §23.1): a hub that cables racks into one cluster; ports in network.ports.
    netSwitch:  { cost: 1200,  watts: 40,   slots: 0, cooling: 0,  radius: 0, capacityW: 0 },
  },
  servers: {
    // v2.0 (DESIGN §25.4): a second-hand tower PC: cheap, hot for its compute, wears fast; shelves only.
    tower: { cost: 350,  watts: 150, compute: 6, heat: 4 },
    basic: { cost: 600,  watts: 250, compute: 10, heat: 4 },
    pro:   { cost: 2800, watts: 700, compute: 40, heat: 9 },
    blade: { cost: 9000, watts: 1600, compute: 150, heat: 20 }, // DESIGN §13.9: needs a Chiller nearby
  },

  // v2.0 eras (DESIGN §25.1, decision V15) replace the v0.2 company tiers; the index is still `tier`.
  // To reach an era: every goal met (from what you did), then the turning-point act, which costs moveCost.
  // Goals: peakPlayers (highest concurrent players), releases (games, DLCs, updates shipped), attacks
  // (DDoS attacks weathered), liveGames (live at once), rep. Rewards: contract slots, room cap, offer
  // scale, the mains feed, the room's minimum size, the cooling multiplier (the Data Hall's raised floor)
  // and lagHit: how much rating lag costs (early players forgive a game run from a basement).
  progression: {
    eras: [
      { name: 'Basement',  icon: '🏚', act: '',                           moveCost: 0,       goals: {},                                                           slots: 2, roomMaxCols: 10, offerScale: 1,   mainsW: 700,   cols: 10, rows: 6, coolingMult: 1, lagHit: 0.4 },
      { name: 'Garage',    icon: '🚪', act: 'Move into the Garage',       moveCost: 4_000,   goals: { releases: 4, peakPlayers: 600 },                             slots: 3, roomMaxCols: 16, offerScale: 1,   mainsW: 1_500, cols: 12, rows: 7, coolingMult: 1, lagHit: 0.7 },
      { name: 'Data Hall', icon: '🏢', act: 'Sign the Data Hall lease',   moveCost: 15_000,  goals: { releases: 5, peakPlayers: 1_000, attacks: 3 },               slots: 4, roomMaxCols: 22, offerScale: 1,   mainsW: 3_000, cols: 16, rows: 8, coolingMult: 1.15, lagHit: 1 },
      { name: 'Network',   icon: '🌐', act: 'Open a second site',         moveCost: 40_000,  goals: { liveGames: 2, peakPlayers: 4_000, rep: 40 },                slots: 5, roomMaxCols: 26, offerScale: 1,   mainsW: 6_000, cols: 18, rows: 9, coolingMult: 1.15, lagHit: 1 },
      { name: 'Global',    icon: '🌍', act: 'Go global',                  moveCost: 75_000,  goals: { sites: 3, peakPlayers: 8_000, releases: 15 },                slots: 6, roomMaxCols: 30, offerScale: 1,   mainsW: 8_000, cols: 20, rows: 10, coolingMult: 1.15, lagHit: 1 },
      { name: 'Autonomy',  icon: '🤖', act: 'Hand over the keys',         moveCost: 100_000, goals: { autopilots: 3, releases: 40, peakPlayers: 12_000 },        slots: 8, roomMaxCols: 30, offerScale: 1.1, mainsW: 10_000, cols: 20, rows: 10, coolingMult: 1.15, lagHit: 1 }, // B15: the keys 50k → 00k
    ],
    // Save v1 → v2 migration only: the lifetime earnings at which v0.1 unlocked each item (SV2), and the
    // v0.2 licence tiers and tier lifetime goals, so the old chain still maps an ancient save to a tier.
    v1Unlocks: { ups: 10_000, crac: 15_000, pro: 25_000 },
    legacyLicenceTier: { ups: 2, firewall: 2, battery: 2, crac: 3, pro: 3, substation: 4, chiller: 5, blade: 5 },
    legacyTierLifetime: [0, 2_500, 25_000, 100_000, 550_000, 900_000],
    // Save v11 → v12 (SV14): v1.0 saves land no lower than the Garage, and keep what v1.0 sold without a licence.
    v11MinEra: 2,
    v11Free: ['fanWall', 'pdu'] as const,
  },

  // v2.0 tech from doing (DESIGN §25.2, decision RT1): licences are retired. A tech can be used from `era`;
  // it's learned when experience counter `exp` reaches `need` (experience before the era still counts).
  // exp 'kit' = granted on reaching the era. Item techs share the item's id.
  tech: {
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
  },

  // v2.0 which holder takes which server (DESIGN §25.4): towers go on shelves, rack servers in racks.
  holders: { tower: 'shelf', basic: 'rack', pro: 'rack', blade: 'rack' },

  // v0.2 upgrades (DESIGN §13.4, decision UP1). Effects add per level (level 3 of −6% = −18%).
  // Next level costs round(base × growth^level). Reset on rebirth.
  upgrades: {
    psu:       { tier: 2, max: 5, base: 2000,  growth: 1.8, perLevel: 0.06 }, // server watts −6%
    aisles:    { tier: 2, max: 5, base: 2500,  growth: 1.8, perLevel: 0.1 }, // all cooling +10%
    overclock: { tier: 3, max: 5, base: 4000,  growth: 1.9, perLevel: 0.1, heatPerLevel: 0.06 }, // compute +10%, heat +6%
    energy:    { tier: 3, max: 5, base: 5000,  growth: 1.8, perLevel: 0.08 }, // electricity price −8%
    bulk:      { tier: 3, max: 5, base: 6000,  growth: 1.9, perLevel: 0.05 }, // entity and server prices −5%
    oncall:    { tier: 3, max: 2, base: 8000,  growth: 2.5, perLevel: 0.2, ticksPerLevel: 1 }, // repair cost −20%, time −1 tick
    sales:     { tier: 4, max: 5, base: 20000, growth: 2.0, perLevel: 0.06 }, // contract pay +6%
    accounts:  { tier: 4, max: 3, base: 25000, growth: 2.2, perLevel: 1 }, // satisfaction loss when unserved −1
    filtering: { tier: 3, max: 5, base: 6000,  growth: 1.8, perLevel: 0.1 }, // DDoS attack strength −10% (DESIGN §15.2)
    solar:     { tier: 3, max: 5, base: 2500,  growth: 1.5, perLevel: 2000 }, // v0.8 Rooftop Solar: +W at noon (DESIGN §22.4). B11 (M40 $3,000 ×1.8, 1,500W): later levels never paid back
  },

  // v2.0 (DESIGN §25.10): Improvements that also need a tech learned.
  upgradeTech: { solar: 'solar', filtering: 'firewall' } as Partial<Record<string, string>>,

  // v2.0 story (DESIGN §25.7): moments, and Founder's Calls on their own RNG stream: from callFromEra,
  // one every callGapMin–callGapMax days; a call waits callDays, then its default answer is taken.
  // The rest are the calls' effects: a publisher's floor and days of revenue, the streamer's viral hours,
  // crunch's share of the work, the pledge's price and site discount, the merger's, the sunset's and the IPO's cash.
  story: { rngSalt: 0x5702, callFromEra: 2, callFirstDays: 3, callGapMin: 4, callGapMax: 7, callDays: 3, offerMin: 25_000, offerDays: 20, streamTicks: 12, crunchShare: 0.25, pledgeCost: 15_000, pledgeMult: 0.9, mergerCash: 100_000, sunsetCost: 20_000, ipoCash: 250_000,
    // Founder's Calls' effects (DESIGN §25.7): cash in $, fans as a count or a multiplier, reputation and rating points.
    calls: {
      guild: { hostCost: 400, hostFans: 300, hostRating: 5, chargeCash: 800, chargeRating: -4 },
      streamer: { fans: 600, rep: 2 },
      publisher: { sellFans: 0.7, keepFans: 1.15, keepRep: 3 },
      crunch: { rep: -2 },
      oldTower: { keepFans: 1.1, keepRep: 2, recycleCash: 50 },
      pledge: { rep: 5, declineRep: -1 },
      tour: { cost: 1_000, fans: 400, rep: 2 },
      merger: { fans: 0.75, rep: -5, refuseRep: 3 },
      openSource: { cost: 5_000, fans: 1.25, rep: 4 },
      sunset: { keepFans: 1.1, keepRep: 3, dropFans: 0.85 },
      ipo: { refuseRep: 4 },
      museum: { fans: 1.2, rep: 5 },
    },
    // Moments' triggers (their text says these numbers in words): players online, games live, sites, the hour.
    moments: { hundred: 100, thousand: 1_000, theSea: 5_000, goodPing: 10_000, twoWorlds: 2, twoLights: 2, threeAmHour: 3 },
  },

  // v2.0 autopilots (DESIGN §25.6): each costs feePerTick an hour while it runs; from alwaysOnEra every
  // learned one runs for good. They keep reserveHours of running costs (at least reserveFloor) and spend
  // only with spendShare × the price spare. Self-healing services sites under siteServiceAt; Auto-scaling
  // and the Live-ops Director size for the evening crowd × headroom; the Release Pipeline ships content
  // for games under fadeAt freshness (expansions, up to maxDlcs) or rated under patchBelow (updates, up to
  // maxUpdates) and releases at releaseAt; the Director runs events on games rated eventMinRating+ during
  // holidays or under eventFreshBelow freshness, and teases games from marketFrom done with a hypeMargin.
  automation: { feePerTick: 25, alwaysOnEra: 6, reserveHours: 24, reserveFloor: 2_000, spendShare: 2, siteServiceAt: 0.6, headroom: 1.15, fadeAt: 0.5, maxDlcs: 4, patchBelow: 60, maxUpdates: 3, releaseAt: 1.2, eventMinRating: 55, eventFreshBelow: 0.6, marketFrom: 0.85, hypeMargin: 8 },

  // v2.0 the Course (DESIGN §25.6): what the company optimises for in Autonomy, changeable every
  // cooldownDays. Grow: audiences and power use up; Craft: quality at release up, development slower;
  // Community: fans grow faster and ratings recover faster, players spend less; Harvest: players spend
  // more, games fade faster and fans drift away faster.
  course: {
    cooldownDays: 2,
    grow: { audience: 1.15, electricity: 1.1 },
    craft: { quality: 8, dev: 0.85 },
    community: { fans: 1.5, recover: 2, pay: 0.9 },
    harvest: { pay: 1.15, fade: 1.5, fanDecay: 2 },
  },

  // v2.0 remote sites (DESIGN §25.5). The first site comes with the Network era's act; later ones cost
  // openCost × openGrowth^(sites so far). A module adds computePerModule; its price grows by moduleGrowth.
  // Power: compute × the blueprint's W per compute × PUE (1 + puePerDegree per °C above pueFrom).
  // Health falls wearPerTick × (1 + wearPerDegree per °C above the usual air, at least wearMin) and
  // capacity follows it down to healthFloor; a service costs serviceCostPerModule × modules × the missing health.
  // Every remote site widens every game's audience by reachPerSite.
  sites: {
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
  },

  // §6.1, §6.5
  // fuseTicks (v2.0, DESIGN §25.4): in the Basement an overload blows the fuse: everything trips and stays off this long.
  // strainShare (v2.0, DESIGN §25.2): an hour at this share of capacity or more counts as power experience.
  power: { restartDelay: 2, electricityPerW: 0.0039, overloadToastEvery: 6, fuseTicks: 3, strainShare: 0.9 }, // spec 0.004; B1 0.0035; B3 0.0055; B8 0.0042 (lower pay pushed the share past 20%); B14 0.0039

  // v0.9 clusters (DESIGN §23.1, NW1). Cables run under the floor between racks and switches, up to
  // maxTiles apart (Chebyshev). A cluster loses perHop of its compute per hop of diameter beyond
  // freeHops (rack → switch → rack is 2), capped at maxOverhead.
  network: {
    cable: { base: 100, perTile: 50, maxTiles: 5 },
    ports: { rack: 2, shelf: 2, netSwitch: 6 },
    perHop: 0.04,
    freeHops: 2,
    maxOverhead: 0.4,
  },

  // v0.9 Game Studio (DESIGN §23.2–23.3). Genres and sizes open by tier. A player needs
  // computePerPlayer and earns payPerCompute × computePerPlayer an hour (× the model's hourlyMult);
  // latency multiplies the cluster's network overhead. Size sets the work (compute-hours), the budget
  // paid up front and the base audience (players).
  studio: {
    rngSalt: 0x57d1, // own RNG stream (trends, review rolls, viral moments), like the market's
    maxProjects: 3,
    // v2.0 (DESIGN §25.3): every company starts with its MMO in development (startWork of the work done);
    // until secondGameEra the studio makes one game at a time.
    firstGame: { genre: 'mmo', size: 'small', model: 'f2p', startWork: 0.6 },
    secondGameEra: 3,
    trendDays: 5,
    genres: {
      puzzle:       { tier: 1, computePerPlayer: 0.02, audience: 1,   payPerCompute: 0.7,  latency: 1,   launchSpike: 1.5, dlcAudience: 0, fade: 1 },
      platformer:   { tier: 1, computePerPlayer: 0.03, audience: 1.1, payPerCompute: 0.7,  latency: 1,   launchSpike: 1.6, dlcAudience: 0, fade: 1 },
      racing:       { tier: 2, computePerPlayer: 0.06, audience: 1.2, payPerCompute: 0.72, latency: 1.5, launchSpike: 1.8, dlcAudience: 0, fade: 1 },
      shooter:      { tier: 2, computePerPlayer: 0.08, audience: 1.5, payPerCompute: 0.72, latency: 2,   launchSpike: 2, dlcAudience: 0, fade: 1 },
      rpg:          { tier: 3, computePerPlayer: 0.1,  audience: 1.3, payPerCompute: 0.77, latency: 1,   launchSpike: 1.6, dlcAudience: 0, fade: 1 },
      battleRoyale: { tier: 4, computePerPlayer: 0.12, audience: 2,   payPerCompute: 0.77, latency: 2,   launchSpike: 3, dlcAudience: 0, fade: 1 },
      // v2.0: your first product, basement-sized; each expansion opens new lands and brings new players for good (DESIGN §25.3).
      mmo:          { tier: 1, computePerPlayer: 0.03, audience: 1,   payPerCompute: 1.1,  latency: 1.5, launchSpike: 1.5, dlcAudience: 0.4, fade: 0.3 }, // fade: MMO players stay for years
    },
    sizes: {
      small:  { tier: 1, work: 400,   cost: 1000,   audience: 500 },
      medium: { tier: 2, work: 2000,  cost: 8000,   audience: 2500 },
      large:  { tier: 3, work: 8000,  cost: 30000,  audience: 10000 },
      huge:   { tier: 5, work: 25000, cost: 120000, audience: 30000 },
    },
    // Premium sells each new player a copy (saleHours of hourly revenue) and earns less per hour;
    // free-to-play earns more per hour and draws a bigger crowd.
    models: {
      premium: { hourlyMult: 0.24, saleHours: 40, audienceMult: 0.85 },
      f2p:     { hourlyMult: 0.6,   saleHours: 0,  audienceMult: 1.2 },
    },
    // Quality at release = base + experience + trend + polish − rush ± roll, clamped.
    quality: { base: 45, xpPerRelease: 5, xpMax: 15, trendBonus: 10, polishPerWork: 40, polishMax: 1.5, rushFrom: 0.5, rushPenalty: 60, roll: 8, min: 5, max: 100, sequelBonus: 5 },
    // Live games (DESIGN §23.3). Players move toward a target audience: size × genre × model ×
    // (sentiment / qualityRef)^qualityPow × freshness × fan boost × trend × viral.
    live: {
      qualityRef: 60, // B12 (M43 70): a first game around quality 55 still finds most of its audience
      qualityPow: 2,
      growth: 0.06, // share of the gap to the target closed per fully served tick
      drift: 0.03, // share of the excess lost per tick above the target
      churn: 0.12, // share of players lost per tick at 0% served (scales with the shortfall)
      launchTicks: 24, // the launch rush fades over the first day
      sentimentRecover: 0.5, // per fully served tick, toward the quality
      lagHit: 4, // sentiment lost per tick at 0% served (scales with the shortfall)
      freshDecay: 0.003, // share of (freshness − floor) lost per tick: about 10 days to half
      freshFloor: 0.2,
      trendMult: 1.25, // audience while the game's genre is trending
      eveningFrom: 18,
      eveningMult: 1.4,
      nightUntil: 6,
      nightMult: 0.6,
    },
    // Studio fans (DESIGN §23.3): grow with players of well-rated games, shrink with bad ones, decay
    // slowly; they raise every game's audience (up to ×(1 + boostMax)) and the next launch.
    fans: { gainPerPlayer: 0.002, decay: 0.002, boostHalf: 5000, boostMax: 1, launchPerFan: 0.3 },
    // fatigue (B12): each earlier DLC for the same game multiplies the next one's sales and freshness lift by this.
    dlc: { workFrac: 0.3, costFrac: 0.3, freshness: 1.2, sentiment: 5, attach: 0.3, priceHours: 150, fatigue: 0.75 }, // B12 (M43 priceHours 20): a DLC on a fading game pays for itself
    update: { workFrac: 0.1, costFrac: 0, freshness: 0.25, sentiment: 15, quality: 5 }, // quality: a lasting fix (B12)
    sequel: { launchMult: 1.5 },
    // v1.0 holidays and live events (DESIGN §24.2, GS7). A holiday multiplies every live game's
    // audience. An event costs costFrac of the game's budget, runs `days`, can run again cooldownDays
    // after it started; while it runs: audience × mult, hourly spend × payMult, freshness holds, fans × fanMult.
    holiday: { mult: 1.3 },
    // v1.0 rivals (DESIGN §24.3, GS8): from fromTier, a rival announces a game every gapMin–gapMax days
    // on the studio stream (the trending genre with trendShare, else any genre open to you), out
    // announceDays later, hot for hotDays: your games in its genre get audience × (1 − steal × q/100).
    rivals: { fromTier: 3, gapMin: 5, gapMax: 9, announceDays: 3, hotDays: 6, qualityMin: 40, qualityMax: 90, trendShare: 0.35, steal: 0.3 },
    // The Game Awards at each year's end (once rivals are about): your best release of the year (quality) against the rivals'.
    // Win: fans × (1 + fansShare) + fansFlat, +rep, a prize of prizePerTier × tier. Within nomineeGap: a nomination.
    awards: { fansShare: 0.25, fansFlat: 500, rep: 5, prizePerTier: 5000, nomineeGap: 5, nomineeFansShare: 0.1, nomineeFansFlat: 200, keep: 30 },
    event: { tier: 2, costFrac: 0.5, days: 3, cooldownDays: 10, mult: 1.35, payMult: 1.2, fanMult: 2 }, // B13 (M47 0.15, 8 days, ×1.25): an event returned ~9× its cost; now ~1.8× (sometimes a loss)
    // v1.0 marketing (DESIGN §24.1, GS6). Each campaign runs once per game, costs costFrac of its
    // budget and adds hype × (1 − hype/100). Hype fades by `decay` of itself per tick in development.
    // At release the launch rush is × (1 + launchPerHype × hype); players expect expectBase +
    // expectPerHype × hype quality, and the starting rating loses overhype × (hype/100) × the shortfall.
    // Meeting the bar with fansFrom+ hype wins fansPerHype fans per point.
    marketing: {
      campaigns: {
        teaser: { tier: 1, costFrac: 0.1, hype: 25 },
        trailer: { tier: 2, costFrac: 0.25, hype: 35 },
        showcase: { tier: 3, costFrac: 0.5, hype: 50 },
      },
      decay: 0.004, // about 7 days to half: market close to release
      launchPerHype: 0.012,
      expectBase: 40,
      expectPerHype: 0.4,
      overhype: 1.2,
      fansFrom: 30,
      fansPerHype: 8,
      sequelHype: 20, // a sequel starts with this much: the original's fans are waiting
    },
    viral: { chancePerDay: 0.05, minSentiment: 70, mult: 1.8, ticks: 18 },
    rep: { goodAt: 80, good: 0.25, badAt: 30, bad: 0.5 },
    guideFadingAt: 0.55, // the "fading" guide shows once a game's freshness drops below this
    guideHypeAt: 0.6, // v1.0: the "hype" guide shows once an unmarketed game is this far along
  },

  // v0.8 time-of-use electricity (DESIGN §22.1, EN1). From tariffFromTier the price follows the hour:
  // night (hour < nightUntil) ×nightMult, peak (peakFrom ≤ hour < peakUntil) ×peakMult, ×1 otherwise.
  // The day averages about ×1.02, so with no batteries the bill barely moves. Batteries (§22.2) charge
  // at night from spare grid capacity and discharge at peak; they change only the bill, never draw.
  energy: {
    tariffFromTier: 3, // v2.0: the Data Hall's utility contract (DESIGN §25.1)
    nightUntil: 7,
    nightMult: 0.6,
    peakFrom: 17,
    peakUntil: 21,
    peakMult: 1.8,
    battery: { storeWh: 16000, rateW: 4000, efficiency: 0.9 }, // per battery; efficiency applies on the way in. B11 (M39 12,000 Wh, 3,000W, $3,500): one pays back in ~33 days
    // Rooftop Solar (§22.4): output = peak W × sin(π × (hour − sunrise) / (sunset − sunrise)), 0 at night.
    sunrise: 6,
    sunset: 18,
  },

  // §6.2. mult is 2.5, not the spec's 2: decision H1 (the spec's sanity check fails at 2).
  heat: { ambient: 22, mult: 2.5, approach: 0.15, diffusion: 0.1, warn: 35, crit: 45, failChance: 0.02, toastEvery: 12 },

  // v0.7 locations (DESIGN §19.1, decision LO1): a new game starts in Hometown; every company founded
  // after a sale or bankruptcy picks one. The room's
  // ambient is heat.ambient + ambientDelta; the multipliers stack with upgrades and skills.
  locations: {
    // v0.8 solarMult scales Rooftop Solar (DESIGN §22.4, LO2).
    hometown: { ambientDelta: 0, electricityMult: 1, payMult: 1, ddosMult: 1, solarMult: 1 },
    nordic: { ambientDelta: -10, electricityMult: 0.8, payMult: 0.9, ddosMult: 1, solarMult: 0.6 }, // cold air, hydro power, far from clients, short grey days
    desert: { ambientDelta: 8, electricityMult: 0.55, payMult: 1, ddosMult: 1, solarMult: 1.6 }, // solar power, hot days
    metro: { ambientDelta: 0, electricityMult: 1.35, payMult: 1.15, ddosMult: 1.3, solarMult: 0.8 }, // prime clients, pricey grid, a target (M34: pay 1.2 → 1.15); shaded roofs
  },

  // v0.7 bank (DESIGN §19.2, decisions BK1, BK2): one loan at a time, the largest one the tier
  // allows. You owe amount × (1 + fee); the bank takes repayShare of everything you earn each tick
  // until it's paid. Fixed daily instalments (BK1) bankrupted every careful bot, so repayment
  // follows income and can't put you below $0 by itself.
  bank: {
    loans: [
      { tier: 1, amount: 5_000 },
      { tier: 3, amount: 40_000 },
      { tier: 5, amount: 300_000 },
    ],
    fee: 0.25,
    repayShare: 0.25,
  },

  // §6.3
  repair: { costFrac: 0.25, ticks: 3 },

  // v0.6 server wear (DESIGN §18.1). Online servers gain wear each tick (×hotMult above heat.warn,
  // ×critMult above heat.crit, ×roleMult for dev racks). From failFrom a worn server may fail:
  // chance per tick = failMax × ((wear − failFrom) / (1 − failFrom))². Servicing costs
  // server price × serviceFrac × wear (× repair modifiers) and resets wear; a repair resets it too.
  wear: {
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
  },

  // §5
  sellRefund: 0.5,

  // v0.3 bigger racks (DESIGN §14.1, R1): size steps after the base 4 slots. Bulk Purchasing applies.
  racks: {
    sizes: [
      // M20: $2,500 / $6,000 cost more per slot than expanding the room, so nobody grew racks.
      { slots: 8, tier: 2, cost: 1200 },
      { slots: 12, tier: 4, cost: 3000 },
    ],
  },

  // v0.9 rack roles (DESIGN §23.4): heatMult scales a rack's server heat. Build servers run flat out.
  // The v0.3 rack jobs (mining, shield, hosting, bot farm, science, training, trading) were retired (GS5).
  roles: {
    contracts: { heatMult: 1 },
    dev: { heatMult: 1.25 },
    live: { heatMult: 1 },
  },

  // DDoS attacks (DESIGN §15.2). Strength is a share of public compute, rolled at the warning.
  ddos: {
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
    firewallAbsorb: 50,
    repRepelled: 1,
    firstMult: 0.5, // the first attack of a company is a half-strength probe, so it teaches before it hurts
    rngSalt: 0xdd05, // own RNG stream, like the market
  },

  // v0.5 server builds (DESIGN §17.1, SB1). costFrac × the chassis price, per server. watts and heat
  // multiply; compute multiplies by the rack's role (a role missing from `compute` gets ×1). v0.9
  // (GS5): parts help per role: GPUs and High-Memory build games fast, Many-Core hosts the most players.
  parts: {
    cpu: {
      standard:  { tier: 1, costFrac: 0,    watts: 1,    heat: 1,    compute: {} },
      highClock: { tier: 2, costFrac: 0.2,  watts: 1.15, heat: 1.25, compute: { contracts: 1.25, dev: 1.2, live: 1.25 } },
      manyCore:  { tier: 3, costFrac: 0.35, watts: 1.25, heat: 1.35, compute: { contracts: 1.4, dev: 1.3, live: 1.5 } },
    },
    mem: {
      standard: { tier: 1, costFrac: 0,   watts: 1,    heat: 1,    compute: {} },
      highMem:  { tier: 3, costFrac: 0.2, watts: 1.05, heat: 1.05, compute: { contracts: 1.1, dev: 1.3, live: 1.3 } },
    },
    accel: {
      none: { tier: 1, costFrac: 0,   watts: 1,   heat: 1,    compute: {} },
      gpu:  { tier: 4, costFrac: 0.6, watts: 1.6, heat: 1.7,  compute: { dev: 2.5, live: 1.2 } },
    },
    psu: {
      standard: { tier: 1, costFrac: 0,    watts: 1,    heat: 1,    compute: {} },
      titanium: { tier: 2, costFrac: 0.15, watts: 0.85, heat: 0.88, compute: {} },
    },
  },

  // v0.2 rebirth (DESIGN §13.5, decisions RB1–RB4). Founder Points = floor(sqrt(run lifetime / pointsDivisor)).
  rebirth: { minTier: 4, pointsDivisor: 2500, seedMax: 2_147_483_647 }, // seedMax = 2³¹ − 1

  // Founder Perks: next level costs ceil(base × growth^level) ◆. Effects add per level.
  perks: {
    seed:      { max: 10, base: 1,  growth: 1.5, perLevel: 1500 }, // +$ starting cash
    grid:      { max: 5,  base: 2,  growth: 1.6, perLevel: 300 }, // +W mains
    brand:     { max: 6,  base: 2,  growth: 1.5, perLevel: 5 }, // +starting reputation
    investors: { max: 6,  base: 2,  growth: 1.4, perLevel: 0.25 }, // contract pay +25% (B3)
    fastTrack: { max: 4,  base: 2,  growth: 1.6, perLevel: 0.15 }, // tier goals −15% (B3; max 4 so goals never reach 0)
    bulkDeals: { max: 5,  base: 2,  growth: 1.5, perLevel: 0.1 }, // upgrade prices −10%
    patents:   { max: 1,  base: 15, growth: 1,   perLevel: 1 }, // keep learned buildings and servers into the next company (TE3)
    office:    { max: 2,  base: 8,  growth: 2,   perLevel: 1 }, // +1 contract slot (can exceed 8)
    // v0.5 Founder Skill Tree nodes (DESIGN §17.2, decision ST1)
    ventureFund:     { max: 5, base: 3,  growth: 1.5, perLevel: 0.1 }, // game revenue +10% (v0.9; was rack-job income)
    goldenParachute: { max: 3, base: 6,  growth: 1.8, perLevel: 0.1 }, // ◆ from a sale +10%
    greenEnergy:     { max: 5, base: 2,  growth: 1.5, perLevel: 0.04 }, // electricity −4%
    prefab:          { max: 2, base: 4,  growth: 2,   perLevel: 4 }, // +4 starting room columns
    siliconPartners: { max: 3, base: 3,  growth: 1.6, perLevel: 0.15 }, // server parts −15%
    coolingResearch: { max: 4, base: 2,  growth: 1.5, perLevel: 0.05 }, // cooling +5%
    slaGrace:        { max: 4, base: 3,  growth: 1.5, perLevel: 0.15 }, // under-served satisfaction loss −15%
    autoMaint:       { max: 3, base: 3,  growth: 2,   perLevel: 0.15 }, // level 1: auto-repair; levels 2–3: repairs −15% each (ST2)
    hardened:        { max: 5, base: 2,  growth: 1.5, perLevel: 0.08 }, // DDoS strength −8%
    insurance:       { max: 3, base: 2,  growth: 1.6, perLevel: 0.25 }, // PR Team: rating lost to lag and outages −25% (v0.9; was police-raid fines)
    headStart:       { max: 1, base: 20, growth: 1,   perLevel: 1 }, // each company starts at Tier 2
  },

  // v0.3 client types (DESIGN §14.3, decision C6). rate multiplies the offer's pay rate; strictness
  // multiplies satisfaction loss when under-served (0 = never loses any). weight picks among open types.
  clientTypes: {
    web:       { tier: 1, weight: 4, rate: 1,    strictness: 1,   needsUps: false },
    streaming: { tier: 2, weight: 2, rate: 1.15, strictness: 1,   needsUps: false },
    research:  { tier: 2, weight: 2, rate: 0.85, strictness: 0,   needsUps: false },
    fintech:   { tier: 3, weight: 2, rate: 1.4,  strictness: 2.5, needsUps: true },
  },
  // Streaming demand by hour of day (0–23).
  streaming: { eveningFrom: 18, eveningMult: 1.5, nightUntil: 6, nightMult: 0.5 },

  // §6.4, §7
  contracts: {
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
  },

  // §8
  events: {
    timerStartsAt: 48,
    gapMin: 48,
    gapMax: 96,
    heatwave: { mult: 1.3, ticks: 24 },
    spike: { mult: 1.5, ticks: 12 },
    logSize: 20,
  },

  // v0.4 achievements (DESIGN §16.3): thresholds only; definitions live in sim/achievements.ts.
  achievements: { packedSlots: 12, fortress: 10, viralPlayers: 1000, householdRep: 100, fullFloorCols: 30, portfolioGames: 3, wellOiled: 50, silentTier: 4, offGridW: 5000, fiveStars: 90, fanFavourite: 10000, hypeTrain: 80 }, // v0.6: wellOiled servers serviced on the profile; silentTier reached with no worn-out failure; v0.8: offGridW drawn with no grid power; v0.9: game players, live games, rating, fans

  // §6.6, §9, §10
  economy: { bankruptTicks: 48, winLifetime: 1_000_000, incomeAvgTicks: 6, uptimeWindow: 24 },

  // §7 client-name generator: share of "Place Business" and "PrefixSuffix Business" names (rest are "Solo Business").
  names: { placeShare: 0.4, prefixShare: 0.35 },

  // Shell-side tunables (§9, §11, §12)
  ui: {
    autosaveMs: 30000,
    moneyTextThrottleTicks: 6,
    debugCash: 10000,
    debugPoints: 10,
    debugSkipTicks: 24,
    maxFrameMs: 250,
    panSpeedPx: 600,
    dragThresholdPx: 4,
    zoomPerWheelUnit: 0.0015,
    wheelLinePx: 40, // line-mode wheel deltas (Firefox) → pixels
    zoomKeyStep: 1.25, // each + or − key press zooms by this factor (QOL)
    toastMs: 6000, // v2.0: feed notes (DESIGN §25.9) stay a little longer than the old toasts
    maxToasts: 4,
    momentMs: 14000, // v2.0 moment cards (DESIGN §25.7)
    flashMs: 1000,
    doublePressMs: 350, // a second press here on a different button is ignored
    doublePressPx: 8,
    tierGlowMs: 2000, // tier chip and Progress tab glow after a tier-up (DESIGN §13.8)
    historyTicks: 72, // Stats charts: the last 3 in-game days (DESIGN §16.2)
    // v0.5 rebirth animations (DESIGN §17.3, RA1); reduced motion plays them at reducedMotion speed.
    saleCinematicMs: 4600,
    foundCinematicMs: 3200,
    treeRevealMs: 1700,
    perkBurstMs: 900,
    reducedMotion: 0.25,
  },

  // v0.6 sound (DESIGN §18.4, decision SND1). Shell-only; voice shapes (pitches, envelopes) live in
  // render/audio.ts like colours do in render/. Volumes are 0–1 defaults; the player's own are in
  // localStorage. Priority: which sounds win when a batch wants more than maxVoices.
  audio: {
    master: 0.6,
    ambience: 0.4,
    effects: 0.8,
    volumeStep: 0.1,
    maxVoices: 3,
    defaultThrottleMs: 120,
    throttleMs: { chime: 250, ding: 400, warn: 600, alarm: 900, siren: 2500, crackle: 300, worn: 1500, achievement: 1200, fanfare: 2500, click: 40, gem: 40 } as Partial<Record<string, number>>,
    priority: ['gameOver', 'fanfare', 'achievement', 'siren', 'alarm', 'crackle', 'warn', 'worn', 'chime', 'ding', 'error', 'place', 'click', 'powerDown', 'stamp', 'gem', 'swell'],
    ambienceRampS: 0.6, // time constant for the hum and fans following load
    gemTicks: 9, // sale cinematic: ticks as the ◆ land
  },
} as const;

export type Balance = typeof BALANCE;
