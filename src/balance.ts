// Every tunable number lives here (CLAUDE.md hard rule 3). Comments cite the spec section.
// Entity/server records share one shape so they can be indexed by kind without casts.

export const BALANCE = {
  // §1, §5. Starting cash is unspecified in the spec (S1). Mains was 2,000W in the spec; B1 900W, M20 700W makes
  // the first PDU land around Day 4–6 (balance pass B1, tuned with npm run sim).
  start: { cash: 3500, reputation: 10, mainsW: 700, cols: 10, rows: 6 },

  // §3
  time: { ticksPerDay: 24 },

  // §4
  room: { tilePx: 48, expandCols: 4, expandBaseCost: 4000, expandMult: 1.8, zoomMin: 0.5, zoomMax: 2 },

  // §5
  entities: {
    rack:    { cost: 1000, watts: 0,    slots: 4, cooling: 0,  radius: 0, capacityW: 0 },
    fanWall: { cost: 700,  watts: 100,  slots: 0, cooling: 6,  radius: 1, capacityW: 0 },
    crac:    { cost: 4500, watts: 1200, slots: 0, cooling: 20, radius: 2, capacityW: 0 },
    pdu:     { cost: 1500, watts: 0,    slots: 0, cooling: 0,  radius: 0, capacityW: 3000 },
    ups:     { cost: 3000, watts: 50,   slots: 0, cooling: 0,  radius: 0, capacityW: 0 },
    // v0.2 late-tier content (DESIGN §13.9, decision U3)
    substation: { cost: 8000,  watts: 0,    slots: 0, cooling: 0,  radius: 0, capacityW: 10000 },
    chiller:    { cost: 12000, watts: 2000, slots: 0, cooling: 40, radius: 3, capacityW: 0 },
    // v0.3 DDoS defence (DESIGN §15.2): absorbs ddos.firewallAbsorb attack units.
    firewall:   { cost: 2500,  watts: 150,  slots: 0, cooling: 0,  radius: 0, capacityW: 0 },
    // v0.8 energy (DESIGN §22.2): stores cheap night power for the evening peak; numbers in energy.battery.
    battery:    { cost: 2500,  watts: 0,    slots: 0, cooling: 0,  radius: 0, capacityW: 0 },
    // v0.9 Game Studio (DESIGN §23.1): a hub that cables racks into one cluster; ports in network.ports.
    netSwitch:  { cost: 1200,  watts: 40,   slots: 0, cooling: 0,  radius: 0, capacityW: 0 },
  },
  servers: {
    basic: { cost: 600,  watts: 250, compute: 10, heat: 4 },
    pro:   { cost: 2800, watts: 700, compute: 40, heat: 9 },
    blade: { cost: 9000, watts: 1600, compute: 150, heat: 20 }, // DESIGN §13.9: needs a Chiller nearby
  },

  // v0.2 company tiers and licences (DESIGN §13.2–13.3, decisions U1, U2). Goals must all be met;
  // slots, room cap and offer scale are the tier's free rewards. Index 0 = Tier 1.
  progression: {
    tiers: [
      { name: 'Garage',     lifetime: 0,       rep: 0,  completed: 0,   slots: 2, roomMaxCols: 14, offerScale: 1 },
      { name: 'Startup',    lifetime: 3_500,   rep: 0,  completed: 2,   slots: 3, roomMaxCols: 18, offerScale: 1 }, // B8: $5k (lower pay kept Tier 2 at ~5 min)
      { name: 'Colocation', lifetime: 25_000,  rep: 25, completed: 10,  slots: 4, roomMaxCols: 22, offerScale: 1 },
      // B3: offer scale ×1.25/1.5/2 → ×1.1/1.15/1.25 and T5/T6 goals $300k/$750k → $400k/$900k ($1M back to ~3h).
      // M20: ×1/1/1.1 and T5 $550k, so rack jobs share the late game instead of adding to it.
      { name: 'Regional',   lifetime: 100_000, rep: 45, completed: 25,  slots: 5, roomMaxCols: 26, offerScale: 1 },
      { name: 'National',   lifetime: 550_000, rep: 70, completed: 55,  slots: 6, roomMaxCols: 30, offerScale: 1 }, // M20: $400k, ×1.15 (rack jobs share the late game)
      { name: 'Hyperscale', lifetime: 900_000, rep: 90, completed: 100, slots: 8, roomMaxCols: 30, offerScale: 1.1 }, // M20: ×1.25
    ],
    licences: {
      ups:  { tier: 2, cost: 2000 },
      firewall: { tier: 2, cost: 2000 },
      battery: { tier: 2, cost: 2000 },
      crac: { tier: 3, cost: 5000 },
      pro:  { tier: 3, cost: 6000 },
      substation: { tier: 4, cost: 10000 },
      chiller:    { tier: 5, cost: 20000 },
      blade:      { tier: 5, cost: 30000 },
    },
    // Save v1 → v2 migration only: the lifetime earnings at which v0.1 unlocked each item (SV2).
    v1Unlocks: { ups: 10_000, crac: 15_000, pro: 25_000 },
  },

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
    solar:     { tier: 2, max: 5, base: 2500,  growth: 1.5, perLevel: 2000 }, // v0.8 Rooftop Solar: +W at noon (DESIGN §22.4). B11 (M40 $3,000 ×1.8, 1,500W): later levels never paid back
  },

  // §6.1, §6.5
  power: { restartDelay: 2, electricityPerW: 0.0042, overloadToastEvery: 6 }, // spec 0.004; B1 0.0035; B3 0.0055; B8 0.0042 (lower pay pushed the share past 20%)

  // v0.9 clusters (DESIGN §23.1, NW1). Cables run under the floor between racks and switches, up to
  // maxTiles apart (Chebyshev). A cluster loses perHop of its compute per hop of diameter beyond
  // freeHops (rack → switch → rack is 2), capped at maxOverhead.
  network: {
    cable: { base: 100, perTile: 50, maxTiles: 5 },
    ports: { rack: 2, netSwitch: 6 },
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
    trendDays: 5,
    genres: {
      puzzle:       { tier: 1, computePerPlayer: 0.02, audience: 1,   payPerCompute: 0.8,  latency: 1,   launchSpike: 1.5 },
      platformer:   { tier: 1, computePerPlayer: 0.03, audience: 1.1, payPerCompute: 0.8,  latency: 1,   launchSpike: 1.6 },
      racing:       { tier: 2, computePerPlayer: 0.06, audience: 1.2, payPerCompute: 0.85, latency: 1.5, launchSpike: 1.8 },
      shooter:      { tier: 2, computePerPlayer: 0.08, audience: 1.5, payPerCompute: 0.85, latency: 2,   launchSpike: 2 },
      rpg:          { tier: 3, computePerPlayer: 0.1,  audience: 1.3, payPerCompute: 0.9,  latency: 1,   launchSpike: 1.6 },
      battleRoyale: { tier: 4, computePerPlayer: 0.12, audience: 2,   payPerCompute: 0.9,  latency: 2,   launchSpike: 3 },
      mmo:          { tier: 5, computePerPlayer: 0.2,  audience: 1.6, payPerCompute: 1,    latency: 1.5, launchSpike: 2.2 },
    },
    sizes: {
      small:  { tier: 1, work: 400,   cost: 1500,   audience: 500 },
      medium: { tier: 2, work: 2000,  cost: 8000,   audience: 2500 },
      large:  { tier: 3, work: 8000,  cost: 30000,  audience: 10000 },
      huge:   { tier: 5, work: 25000, cost: 120000, audience: 30000 },
    },
    // Premium sells each new player a copy (saleHours of hourly revenue) and earns less per hour;
    // free-to-play earns more per hour and draws a bigger crowd.
    models: {
      premium: { hourlyMult: 0.4, saleHours: 40, audienceMult: 0.85 },
      f2p:     { hourlyMult: 1,   saleHours: 0,  audienceMult: 1.2 },
    },
    // Quality at release = base + experience + trend + polish − rush ± roll, clamped.
    quality: { base: 45, xpPerRelease: 5, xpMax: 15, trendBonus: 10, polishPerWork: 40, polishMax: 1.5, rushFrom: 0.5, rushPenalty: 60, roll: 8, min: 5, max: 100, sequelBonus: 5 },
    // Live games (DESIGN §23.3). Players move toward a target audience: size × genre × model ×
    // (sentiment / qualityRef)^qualityPow × freshness × fan boost × trend × viral.
    live: {
      qualityRef: 70,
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
    dlc: { workFrac: 0.3, costFrac: 0.3, freshness: 1.2, sentiment: 5, attach: 0.3, priceHours: 20 },
    update: { workFrac: 0.1, costFrac: 0, freshness: 0.25, sentiment: 15 },
    sequel: { launchMult: 1.5 },
    viral: { chancePerDay: 0.05, minSentiment: 70, mult: 1.8, ticks: 18 },
    rep: { goodAt: 80, good: 0.25, badAt: 30, bad: 0.5 },
  },

  // v0.8 time-of-use electricity (DESIGN §22.1, EN1). From tariffFromTier the price follows the hour:
  // night (hour < nightUntil) ×nightMult, peak (peakFrom ≤ hour < peakUntil) ×peakMult, ×1 otherwise.
  // The day averages about ×1.02, so with no batteries the bill barely moves. Batteries (§22.2) charge
  // at night from spare grid capacity and discharge at peak; they change only the bill, never draw.
  energy: {
    tariffFromTier: 2,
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
  // ×critMult above heat.crit, ×jobMult for heavy jobs). From failFrom a worn server may fail:
  // chance per tick = failMax × ((wear − failFrom) / (1 − failFrom))². Servicing costs
  // server price × serviceFrac × wear (× repair modifiers) and resets wear; a repair resets it too.
  wear: {
    perTick: 0.0011, // B9: ~550 ticks (23 in-game days, ~9 min at 1×) to failFrom when cool (M29 start 0.00043)
    hotMult: 3,
    critMult: 8,
    jobMult: { mining: 1.5, training: 1.5 } as Partial<Record<string, number>>,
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

  // v0.3 rack jobs (DESIGN §14.2, §15.1). heatMult scales the rack's server heat.
  jobs: {
    contracts: { tier: 1, heatMult: 1 },
    mining:    { tier: 2, heatMult: 1.25 }, // rigs run flat out
    shield:    { tier: 2, heatMult: 1 },
    hosting:   { tier: 3, heatMult: 1 },
    botfarm:   { tier: 3, heatMult: 1 },
    science:   { tier: 3, heatMult: 1 },
    training:  { tier: 4, heatMult: 1.5 }, // GPUs at full load
    trading:   { tier: 5, heatMult: 1 },
  },

  // Science Grid (DESIGN §15.1): donated compute earns reputation and a small grant, with a soft cap.
  science: { payPerCompute: 0.1, repPerCompute: 0.0006, softCap: 150 },

  // AI Training: one run at a time; a run of `target` compute-hours pays target × payPerCompute.
  training: {
    runBase: 2000,
    runGrowth: 0.2, // each finished run makes the next one 20% (of the base) bigger
    runMaxMult: 3,
    payPerCompute: 0.38, // M20: 1; M24: 0.45
    softCap: 90, // progress per tick = c / (1 + c / softCap) (M20: 800)
    checkpointFrac: 0.25,
  },

  // HFT Trading: pay climbs with an unbroken uptime streak; needs a UPS.
  trading: { basePerCompute: 0.13, maxMult: 3.5, streakFull: 48, softCap: 80, lostToastAt: 12 }, // M20: 0.35, cap 600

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
    shieldPerCompute: 3,
    repRepelled: 1,
    firstMult: 0.5, // the first attack of a company is a half-strength probe, so it teaches before it hurts
    rngSalt: 0xdd05, // own RNG stream, like the market
  },

  // v0.5 server builds (DESIGN §17.1, SB1). costFrac × the chassis price, per server. watts and heat
  // multiply; compute multiplies by the rack's job (a job missing from `compute` gets ×1).
  parts: {
    cpu: {
      standard:  { tier: 1, costFrac: 0,    watts: 1,    heat: 1,    compute: {} },
      highClock: { tier: 2, costFrac: 0.2,  watts: 1.15, heat: 1.25, compute: { contracts: 1.25, shield: 1.15, hosting: 1.15, botfarm: 1.15, mining: 1.1, science: 1.2, training: 1.1, trading: 1.6 } },
      manyCore:  { tier: 3, costFrac: 0.35, watts: 1.25, heat: 1.35, compute: { contracts: 1.4, shield: 1.5, hosting: 1.5, botfarm: 1.5, mining: 1.2, science: 1.4, training: 1.25, trading: 0.9 } },
    },
    mem: {
      standard: { tier: 1, costFrac: 0,   watts: 1,    heat: 1,    compute: {} },
      highMem:  { tier: 3, costFrac: 0.2, watts: 1.05, heat: 1.05, compute: { contracts: 1.1, hosting: 1.3, science: 1.25, training: 1.3 } },
    },
    accel: {
      none: { tier: 1, costFrac: 0,   watts: 1,   heat: 1,    compute: {} },
      asic: { tier: 2, costFrac: 0.4, watts: 1.3, heat: 1.35, compute: { mining: 3.5 } },
      gpu:  { tier: 4, costFrac: 0.6, watts: 1.6, heat: 1.7,  compute: { training: 2.5, mining: 2, science: 1.6 } },
    },
    psu: {
      standard: { tier: 1, costFrac: 0,    watts: 1,    heat: 1,    compute: {} },
      titanium: { tier: 2, costFrac: 0.15, watts: 0.85, heat: 0.88, compute: {} },
    },
  },

  // Crypto mining: $ per effective compute per tick follows a seeded random walk on its own RNG stream.
  mining: {
    start: 0.4,
    base: 0.4, // the price drifts back toward this (M20: 0.5)
    reversion: 0.02, // share of the gap to base closed each tick
    volatility: 0.03, // ± this share of the price, uniform, each tick
    boomChance: 0.04, // per day
    boomMult: 1.6,
    crashChance: 0.04, // per day
    crashMult: 0.5,
    min: 0.1,
    max: 2,
    softCap: 70, // effective compute = c / (1 + c / softCap) (M20: 400)
    historyLen: 48,
    rngSalt: 0x5eed, // market RNG seed = game seed XOR this, so the main stream is untouched
  },

  // Own hosting (DESIGN §14.2): users want computePerUser each; you earn payPerUser per served user.
  hosting: {
    computePerUser: 0.1,
    payPerUser: 0.03, // ≈ $0.30 per compute per tick when fully served (M20: 0.055)
    inflow: 0.6, // new users per tick while fully served (M24: 1)
    growth: 0.0025, // logistic growth rate toward the cap (M24: 0.004)
    marketCap: 600, // + reputation × capPerRep (M20: 1,500 + 40 × rep)
    capPerRep: 15,
    churn: 0.05, // share of users lost per tick at 0% served (scales with the shortfall)
  },

  // Bot farm (DESIGN §14.2): best pay, but suspicion builds and raids happen at day boundaries.
  botfarm: {
    payPerCompute: 0.85,
    suspicionPerCompute: 0.01, // per tick
    decay: 0.1, // suspicion lost per tick (M20: 0.3 meant farms under 30 compute never built any)
    maxSuspicion: 100,
    raidChanceMax: 0.6, // raid chance per day = (suspicion / max)² × this
    fineTicks: 24, // fine = this many ticks of the farm's income
    repLoss: 10,
    warnAt: [50, 80], // toast when suspicion rises past these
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
    patents:   { max: 1,  base: 15, growth: 1,   perLevel: 1 }, // keep licences into the next company
    office:    { max: 2,  base: 8,  growth: 2,   perLevel: 1 }, // +1 contract slot (can exceed 8)
    // v0.5 Founder Skill Tree nodes (DESIGN §17.2, decision ST1)
    ventureFund:     { max: 5, base: 3,  growth: 1.5, perLevel: 0.1 }, // rack-job income +10%
    goldenParachute: { max: 3, base: 6,  growth: 1.8, perLevel: 0.1 }, // ◆ from a sale +10%
    greenEnergy:     { max: 5, base: 2,  growth: 1.5, perLevel: 0.04 }, // electricity −4%
    prefab:          { max: 2, base: 4,  growth: 2,   perLevel: 4 }, // +4 starting room columns
    siliconPartners: { max: 3, base: 3,  growth: 1.6, perLevel: 0.15 }, // server parts −15%
    coolingResearch: { max: 4, base: 2,  growth: 1.5, perLevel: 0.05 }, // cooling +5%
    slaGrace:        { max: 4, base: 3,  growth: 1.5, perLevel: 0.15 }, // under-served satisfaction loss −15%
    autoMaint:       { max: 3, base: 3,  growth: 2,   perLevel: 0.15 }, // level 1: auto-repair; levels 2–3: repairs −15% each (ST2)
    hardened:        { max: 5, base: 2,  growth: 1.5, perLevel: 0.08 }, // DDoS strength −8%
    insurance:       { max: 3, base: 2,  growth: 1.6, perLevel: 0.25 }, // police-raid fines −25%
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
    repMax: 100, // contract slots now come from the tier (U2, BALANCE.progression)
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

  // Feature guides (DESIGN §21.2): the power guide shows at this share of capacity; the overlay waits
  // cooldownMs between two guides so they don't stack up.
  guides: { powerShare: 0.85, cooldownMs: 2500 },

  // v0.4 achievements (DESIGN §16.3): thresholds only; definitions live in sim/achievements.ts.
  achievements: { packedSlots: 12, fortress: 10, viralUsers: 1000, householdRep: 100, fullFloorCols: 30, diversifiedJobs: 5, wellOiled: 50, silentTier: 4, offGridW: 5000 }, // v0.6: wellOiled servers serviced on the profile; silentTier reached with no worn-out failure; v0.8: offGridW drawn with no grid power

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
    toastMs: 3500,
    maxToasts: 4,
    flashMs: 1000,
    doublePressMs: 350, // a second press here on a different button is ignored
    doublePressPx: 8,
    tierGlowMs: 2000, // tier chip and Progress tab glow after a tier-up (DESIGN §13.8)
    highlightMs: 2500, // licence row highlight after clicking a licence-locked item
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
