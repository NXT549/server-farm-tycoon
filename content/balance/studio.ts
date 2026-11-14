// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// v0.9 Game Studio (DESIGN §23.2–23.3). Genres and sizes open by tier. A player needs
// computePerPlayer and earns payPerCompute × computePerPlayer an hour (× the model's hourlyMult);
// latency multiplies the cluster's network overhead. Size sets the work (compute-hours), the budget
// paid up front and the base audience (players).
export const studio = {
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
} as const;
