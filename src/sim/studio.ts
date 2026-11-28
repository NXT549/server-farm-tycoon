// v0.9 Game Studio (DESIGN §23.2–23.3): developing games on dev clusters, and the trend. Runs in
// the compute step after contracts and rack jobs (decision T3), so the tick order is unchanged.
// Random rolls use the studio's own RNG stream, never the main one. Pure.
import { BALANCE } from '../balance';
import { EVENT_NAME, FIRST_PLAYERS, GENRE_ICON, GENRE_LABEL, HOLIDAY_ICON, HOLIDAY_LABEL, MMO_TITLES, RIVAL_STUDIOS, bySeed, generateGameTitle, reviewQuote } from '../entities';
import { formatMoney } from '../format';
import { rngInt, rngNext, rngPick, rngRange } from '../rng';
import { GENRE_IDS, type Award, type CampaignId, type RivalGame, type GameSize, type GameState, type Genre, type LiveGame, type Project, type SimEvent, type Task } from '../state';
import { holidayAt, nextHoliday, YEAR_TICKS, yearOf } from './calendar';
import { clampRep } from './contracts';
import { ddosFactor } from './ddos';
import { effectiveTier, mods, type Mods } from './modifiers';
import { clusterCompute, clusters, mainClusterFor, releaseRacks, type Cluster } from './network';
import { syncPower } from './power';
import { reachMult, siteCapacityFor } from './sites';
import type { TickCtx } from './tick';

const ST = BALANCE.studio;
const Q = ST.quality;

/**
 * v2.0 (DESIGN §25.3): a new company already has its MMO in development (you coded it in your
 * bedroom for two years) and a first player waiting for it. Names come from the seed. Pure: returns a new state.
 */
export function foundStudio(s: GameState): GameState {
  const d = structuredClone(s);
  const F = ST.firstGame;
  const need = ST.sizes[F.size].work;
  const id = d.nextId++;
  d.studio.projects.push({ id, kind: 'game', title: bySeed(MMO_TITLES, d.seed, 0x6a3e), genre: F.genre, size: F.size, model: F.model, work: Math.round(need * F.startWork), need, startedAt: d.tick, hype: 0, campaigns: [] });
  d.company.flagship = id;
  d.company.firstPlayer = bySeed(FIRST_PLAYERS, d.seed, 0x51f7);
  return d;
}

/** Your MMO, live or in development (DESIGN §25.3), if it's still around. */
export function flagshipTitle(s: GameState): string | null {
  const id = s.company.flagship;
  if (id === null) return null;
  return s.studio.games.find((g) => g.id === id)?.title ?? s.studio.projects.find((p) => p.id === id)?.title ?? null;
}

export function genreOpen(s: GameState, genre: Genre): boolean {
  return effectiveTier(s) >= ST.genres[genre].tier;
}

export function sizeOpen(s: GameState, size: GameSize): boolean {
  return effectiveTier(s) >= ST.sizes[size].tier;
}

export function openGenres(s: GameState): Genre[] {
  return GENRE_IDS.filter((g) => genreOpen(s, g));
}

export function devTask(project: Pick<Project, 'id'>): Task {
  return { kind: 'dev', id: project.id };
}

/** The cluster developing a project, if any (the biggest one on it, DESIGN §23.1). */
export function devCluster(s: GameState, project: Pick<Project, 'id'>, all: Cluster[] = clusters(s)): Cluster | undefined {
  return mainClusterFor(s, devTask(project), all);
}

/** Compute-hours a project gains per tick from its dev cluster (0 with none). */
export function devRate(s: GameState, project: Pick<Project, 'id'>, m: Mods, all: Cluster[] = clusters(s)): number {
  const c = devCluster(s, project, all);
  return c ? clusterCompute(s, c, m) * m.devMult : 0;
}

/** Work stops here: past polishMax × need there's nothing left to polish. */
export function workCap(project: Pick<Project, 'need'>): number {
  return project.need * Q.polishMax;
}

export function progressOf(project: Pick<Project, 'work' | 'need'>): number {
  return project.need > 0 ? project.work / project.need : 1;
}

/** Can it ship? From rushFrom of the work (with a penalty below 100%). */
export function releasable(project: Pick<Project, 'work' | 'need'>): boolean {
  return progressOf(project) >= Q.rushFrom;
}

/**
 * Quality before the review roll (DESIGN §23.2): base + genre experience + trend + polish − rush
 * (+ the sequel bonus). The Studio tab shows it as "expected quality".
 */
export function expectedQuality(s: GameState, project: Pick<Project, 'genre' | 'work' | 'need' | 'sequelOf'>, m: Mods = mods(s)): number {
  const p = progressOf(project);
  const xp = Math.min(Q.xpMax, Q.xpPerRelease * s.studio.xp[project.genre]);
  const trend = s.studio.trend === project.genre ? Q.trendBonus : 0;
  const polish = p >= 1 ? Math.min(Q.polishMax - 1, p - 1) * Q.polishPerWork : 0;
  const rush = p < 1 ? (1 - p) * Q.rushPenalty : 0;
  const sequel = project.sequelOf !== undefined ? Q.sequelBonus : 0;
  return Q.base + xp + trend + polish - rush + sequel + m.qualityBonus; // v2.0: the Craft course (DESIGN §25.6)
}

/** The review roll: expected quality ± roll, clamped. Consumes the studio RNG (call on a draft). */
export function rollQuality(d: GameState, project: Project, m: Mods = mods(d)): number {
  const roll = (2 * rngNext(d.studio.rng) - 1) * Q.roll;
  return Math.round(Math.min(Q.max, Math.max(Q.min, expectedQuality(d, project, m) + roll)));
}

// ---- v1.0 hype and marketing (DESIGN §24.1, decision GS6) ----

const MK = ST.marketing;

export function campaignOpen(s: GameState, id: CampaignId): boolean {
  return effectiveTier(s) >= MK.campaigns[id].tier;
}

/** What a campaign costs for a game of `size`: a share of its budget. */
export function campaignCost(size: GameSize, id: CampaignId): number {
  return Math.round(ST.sizes[size].cost * MK.campaigns[id].costFrac);
}

/** Hype after a campaign: the gain shrinks as hype nears 100. */
export function hypeAfter(hype: number, id: CampaignId): number {
  return Math.min(100, hype + MK.campaigns[id].hype * (1 - hype / 100));
}

/** The launch rush multiplier from hype: ×1 with none. */
export function hypeBoost(hype: number): number {
  return 1 + MK.launchPerHype * hype;
}

/** The quality players expect from a game launched with `hype`. */
export function expectedBar(hype: number): number {
  return MK.expectBase + MK.expectPerHype * hype;
}

/** Rating lost at launch for falling short of the hype: none with no hype, more the louder it was. */
export function overhypePenalty(quality: number, hype: number): number {
  return MK.overhype * (hype / 100) * Math.max(0, expectedBar(hype) - quality);
}

/** At each trend boundary, the studio stream picks a new trending genre among the open ones. */
function stepTrend(d: GameState, ctx: TickCtx): void {
  const elapsed = d.tick + 1;
  if (elapsed < d.studio.trendUntil) return;
  const before = d.studio.trend;
  d.studio.trend = rngPick(d.studio.rng, openGenres(d));
  d.studio.trendUntil = elapsed + ST.trendDays * BALANCE.time.ticksPerDay;
  if (d.studio.trend !== before) ctx.events.push({ type: 'toast', level: 'info', text: `📈 Trending now: ${GENRE_LABEL[d.studio.trend]} games (quality +${Q.trendBonus} at release)` });
}

/** Dev clusters add their effective compute to their project, up to the polish cap. */
function stepDevelopment(d: GameState, ctx: TickCtx, all: Cluster[]): void {
  for (const p of d.studio.projects) {
    p.hype -= p.hype * MK.decay; // hype fades while players wait (DESIGN §24.1)
    const before = progressOf(p);
    p.work = Math.min(workCap(p), p.work + devRate(d, p, ctx.mods, all));
    if (before < 1 && progressOf(p) >= 1) ctx.events.push({ type: 'toast', level: 'info', text: `🎮 ${p.title} is ready to release (keep polishing for more quality)` });
  }
}

// ---- Live games (DESIGN §23.3) ----

const L = ST.live;
const F = ST.fans;

export function liveTask(game: Pick<LiveGame, 'id'>): Task {
  return { kind: 'live', id: game.id };
}

/** The cluster hosting a game (the biggest one on it), if any. */
export function hostCluster(s: GameState, game: Pick<LiveGame, 'id'>, all: Cluster[] = clusters(s)): Cluster | undefined {
  return mainClusterFor(s, liveTask(game), all);
}

/** Players online at `hour` relative to the average: busy evenings, quiet nights. */
export function playerHourMult(hour: number): number {
  if (hour >= L.eveningFrom) return L.eveningMult;
  if (hour < L.nightUntil) return L.nightMult;
  return 1;
}

/** How much the studio's fans raise every game's audience: ×1 with none, up to ×(1 + boostMax). */
export function fanBoost(fans: number): number {
  return 1 + (F.boostMax * fans) / (fans + F.boostHalf);
}

/** $ one served player pays per hour (Venture Fund applies through gamePayMult). */
export function hourlyPerPlayer(game: Pick<LiveGame, 'genre' | 'model'>, m: Mods): number {
  const g = ST.genres[game.genre];
  return g.payPerCompute * g.computePerPlayer * ST.models[game.model].hourlyMult * m.gamePayMult;
}

/** What a new player pays for a Premium copy (0 for free-to-play). */
export function salePerPlayer(game: Pick<LiveGame, 'genre' | 'model'>, m: Mods): number {
  const g = ST.genres[game.genre];
  return g.payPerCompute * g.computePerPlayer * ST.models[game.model].saleHours * m.gamePayMult;
}

/** v1.0 how much the calendar and the game's live event swell its audience (DESIGN §24.2). */
export function liveOpsMult(s: GameState, game: Pick<LiveGame, 'eventTicks'>): number {
  const holiday = holidayAt(s.tick) ? ST.holiday.mult : 1;
  const event = game.eventTicks > 0 ? ST.event.mult : 1;
  return holiday * event;
}

/** The players a game is heading for now (DESIGN §23.3, §24.2). */
export function targetAudience(s: GameState, game: LiveGame, m: Mods = mods(s)): number {
  const g = ST.genres[game.genre];
  const rating = (game.sentiment / L.qualityRef) ** L.qualityPow;
  const trend = s.studio.trend === game.genre ? L.trendMult : 1;
  const viral = game.viralTicks > 0 ? ST.viral.mult : 1;
  const lands = 1 + g.dlcAudience * game.dlcs; // v2.0: MMO expansions grow the world (DESIGN §25.3)
  return m.audienceMult * reachMult(s) * ST.sizes[game.size].audience * g.audience * lands * ST.models[game.model].audienceMult * rating * game.freshness * fanBoost(s.studio.fans) * trend * viral * liveOpsMult(s, game) * competitionMult(s, game.genre);
}

// ---- v1.0 rivals (DESIGN §24.3, decision GS8) ----

const RV = ST.rivals;

/** A rival game is hot (out, and pulling players) from its launch until hotUntil. */
export function rivalHot(s: GameState, r: Pick<RivalGame, 'launchesAt' | 'hotUntil'>): boolean {
  return s.tick >= r.launchesAt && s.tick < r.hotUntil;
}

/** Share of a genre's audience left after hot rival games take theirs: ×1 with none. */
export function competitionMult(s: GameState, genre: Genre): number {
  let mult = 1;
  for (const r of s.studio.rivals.games) if (r.genre === genre && rivalHot(s, r)) mult *= 1 - RV.steal * (r.quality / 100);
  return mult;
}

/** A rival announces a game on the studio stream: the trending genre or any genre open to you. */
function announceRival(d: GameState, ctx: TickCtx, elapsed: number): void {
  const rng = d.studio.rng;
  const genre = rngNext(rng) < RV.trendShare ? d.studio.trend : rngPick(rng, openGenres(d));
  const studio = rngInt(rng, 0, RIVAL_STUDIOS.length - 1);
  const quality = Math.round(rngRange(rng, RV.qualityMin, RV.qualityMax));
  const launchesAt = elapsed + RV.announceDays * BALANCE.time.ticksPerDay;
  const rival: RivalGame = { studio, title: generateGameTitle(rng, genre), genre, quality, launchesAt, hotUntil: launchesAt + RV.hotDays * BALANCE.time.ticksPerDay };
  d.studio.rivals.games.push(rival);
  const mine = d.studio.games.some((g) => g.genre === genre) || d.studio.projects.some((p) => p.kind === 'game' && p.genre === genre);
  ctx.events.push({ type: 'toast', level: mine ? 'warn' : 'info', text: `📰 ${RIVAL_STUDIOS[studio]} announce ${rival.title} (${GENRE_ICON[genre]} ${GENRE_LABEL[genre]}, ${stars(quality)}): out in ${RV.announceDays} days${mine ? '. It will pull players from your ' + GENRE_LABEL[genre] + ' games' : ''}` });
}

/** Schedules, announces and launches rival games; forgets them once they cool down. */
function stepRivals(d: GameState, ctx: TickCtx): void {
  const rv = d.studio.rivals;
  const elapsed = d.tick + 1;
  const day = BALANCE.time.ticksPerDay;
  if (effectiveTier(d) >= RV.fromTier) {
    if (rv.nextAt === 0) rv.nextAt = elapsed + rngInt(d.studio.rng, RV.gapMin, RV.gapMax) * day;
    else if (elapsed >= rv.nextAt) {
      announceRival(d, ctx, elapsed);
      rv.nextAt = elapsed + rngInt(d.studio.rng, RV.gapMin, RV.gapMax) * day;
    }
  }
  for (const r of rv.games) {
    if (elapsed !== r.launchesAt) continue;
    const best = d.studio.year.rivalBest;
    if (!best || r.quality > best.quality) d.studio.year.rivalBest = { studio: r.studio, title: r.title, quality: r.quality };
    const hit = Math.round(100 * RV.steal * (r.quality / 100));
    const mine = d.studio.games.some((g) => g.genre === r.genre);
    ctx.events.push({ type: 'toast', level: mine ? 'warn' : 'info', text: `📰 ${r.title} by ${RIVAL_STUDIOS[r.studio]} is out (${stars(r.quality)})${mine ? `: your ${GENRE_LABEL[r.genre]} games lose ${hit}% of their audience for ${RV.hotDays} days` : ''}` });
  }
  rv.games = rv.games.filter((r) => elapsed < r.hotUntil);
}

// ---- v1.0 the Game Awards (DESIGN §24.3) ----

const AW = ST.awards;

/** The year's result, from your best release and the rivals' best. */
export function awardResult(best: { quality: number } | null, rivalBest: { quality: number } | null): Award['result'] {
  if (!best) return 'none';
  if (!rivalBest || best.quality >= rivalBest.quality) return 'won';
  return best.quality >= rivalBest.quality - AW.nomineeGap ? 'nominated' : 'lost';
}

/** At the end of each year: Game of the Year, then a fresh year. */
function stepAwards(d: GameState, ctx: TickCtx): void {
  if ((d.tick + 1) % YEAR_TICKS !== 0) return;
  // No awards before the rivals arrive: a year with nobody to beat would be a free win.
  if (effectiveTier(d) < RV.fromTier) {
    d.studio.year = { best: null, rivalBest: null };
    return;
  }
  const { best, rivalBest } = d.studio.year;
  const result = awardResult(best, rivalBest);
  const award: Award = { year: yearOf(d.tick), result, ...(best ? { title: best.title, quality: best.quality } : {}), ...(rivalBest ? { rivalTitle: rivalBest.title, rivalStudio: rivalBest.studio, rivalQuality: rivalBest.quality } : {}) };
  const st = d.studio;
  const rival = rivalBest ? `${rivalBest.title} by ${RIVAL_STUDIOS[rivalBest.studio]}` : '';
  if (result === 'won') {
    const fans = st.fans * AW.fansShare + AW.fansFlat;
    const prize = AW.prizePerTier * d.tier;
    st.fans += fans;
    d.reputation = clampRep(d.reputation + AW.rep);
    earnStudio(d, prize);
    ctx.events.push({ type: 'toast', level: 'info', text: `🏆 Game of the Year ${award.year}: ${best?.title ?? ''}! +${Math.round(fans).toLocaleString('en-US')} fans, +${AW.rep} reputation and a ${formatMoney(prize)} prize` });
  } else if (result === 'nominated') {
    const fans = st.fans * AW.nomineeFansShare + AW.nomineeFansFlat;
    st.fans += fans;
    ctx.events.push({ type: 'toast', level: 'info', text: `🥈 ${best?.title ?? ''} was nominated for Game of the Year ${award.year} (${rival} won): +${Math.round(fans).toLocaleString('en-US')} fans` });
  } else if (result === 'lost') {
    ctx.events.push({ type: 'toast', level: 'info', text: `🏆 Game of the Year ${award.year} goes to ${rival}. Your best, ${best?.title ?? ''}, wasn't nominated` });
  } else {
    ctx.events.push({ type: 'toast', level: 'info', text: `🏆 Game of the Year ${award.year} goes to ${rival || 'a rival'}. You released no new game this year` });
  }
  st.awards.push(award);
  if (st.awards.length > AW.keep) st.awards.splice(0, st.awards.length - AW.keep);
  st.year = { best: null, rivalBest: null };
}

/** v1.0 what a live event for `game` costs: a share of its budget (DESIGN §24.2). */
export function eventCost(game: Pick<LiveGame, 'size'>): number {
  return Math.round(ST.sizes[game.size].cost * ST.event.costFrac);
}

/** "Grand Prix", or "Grand Prix (Winter Holidays edition)" during a holiday. */
export function eventTitle(s: GameState, game: Pick<LiveGame, 'genre'>): string {
  const h = holidayAt(s.tick);
  return h ? `${EVENT_NAME[game.genre]} (${HOLIDAY_LABEL[h]} edition)` : EVENT_NAME[game.genre];
}

/** Compute the game's players want at `tick`. */
export function gameDemand(game: LiveGame, tick: number): number {
  return game.players * ST.genres[game.genre].computePerPlayer * playerHourMult(tick % BALANCE.time.ticksPerDay);
}

/** Compute its host cluster gives it: network overhead counts more for laggy genres; DDoS leaks cut it. */
export function gameCapacity(s: GameState, game: LiveGame, m: Mods, all: Cluster[] = clusters(s)): number {
  const host = hostCluster(s, game, all);
  // v2.0: remote sites hosting it add their compute, untouched by a DDoS on HQ (DESIGN §25.5).
  return (host ? clusterCompute(s, host, m, ST.genres[game.genre].latency) * ddosFactor(s, m) : 0) + siteCapacityFor(s, game);
}

/** Launch-day crowd: the target × the genre's spike, more with fans, for a sequel and with hype. */
export function launchPlayers(s: GameState, game: LiveGame, m: Mods = mods(s)): number {
  const fanLaunch = 1 + (F.launchPerFan * s.studio.fans) / (s.studio.fans + F.boostHalf);
  const sequel = game.sequelOf !== undefined ? ST.sequel.launchMult : 1;
  return targetAudience(s, game, m) * ST.genres[game.genre].launchSpike * fanLaunch * sequel * hypeBoost(game.hype);
}

/** The launch rush on the target: the genre's spike (× hype) easing to ×1 over launchTicks. */
export function launchRush(game: Pick<LiveGame, 'genre' | 'launchTicks' | 'hype'>): number {
  if (game.launchTicks <= 0) return 1;
  return 1 + (ST.genres[game.genre].launchSpike * hypeBoost(game.hype) - 1) * (game.launchTicks / L.launchTicks);
}

function earnStudio(d: GameState, amount: number): void {
  d.cash += amount;
  d.lifetimeEarnings += amount;
}

/** "★★★☆☆" for a 0–100 score. */
export function stars(score: number): string {
  const n = Math.max(0, Math.min(5, Math.round(score / 20)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

/** Ships a project (called by releaseProject on a draft). Returns the new game for a game project. */
export function shipProject(d: GameState, p: Project, events: SimEvent[], m: Mods = mods(d)): LiveGame | undefined {
  d.studio.releases += 1;
  d.exp.releases += 1; // v2.0 experience (DESIGN §25.2)
  if (p.kind === 'game') {
    const quality = rollQuality(d, p, m);
    const game: LiveGame = {
      id: d.nextId++,
      title: p.title,
      genre: p.genre,
      size: p.size,
      model: p.model,
      quality,
      sentiment: quality,
      players: 0,
      peak: 0,
      freshness: 1,
      launchedAt: d.tick,
      launchTicks: L.launchTicks,
      viralTicks: 0,
      revenue: 0,
      lastRevenue: 0,
      served: 1,
      dlcs: 0,
      updates: 0,
      ...(p.sequelOf !== undefined ? { sequelOf: p.sequelOf } : {}),
      hype: p.hype,
      overhyped: false,
      eventTicks: 0,
      eventReadyAt: 0,
      events: 0,
    };
    // Expectations (DESIGN §24.1): short of the hype, the launch rating drops; delivering wins fans.
    const penalty = overhypePenalty(quality, p.hype);
    game.sentiment = Math.max(0, quality - penalty);
    game.overhyped = penalty >= 1;
    game.players = launchPlayers(d, game, m);
    game.peak = game.players;
    const sales = game.players * salePerPlayer(game, m);
    game.revenue = sales;
    earnStudio(d, sales);
    d.studio.xp[p.genre] += 1;
    // The year's best release, for the Game Awards (DESIGN §24.3).
    if (!d.studio.year.best || quality > d.studio.year.best.quality) d.studio.year.best = { title: game.title, quality };
    d.studio.games.push(game);
    if (d.company.flagship === p.id) d.company.flagship = game.id; // your MMO goes live (DESIGN §25.3)
    events.push({ type: 'toast', level: 'info', text: `🚀 ${game.title} is out! Quality ${quality} (${stars(quality)}), ${Math.round(game.players).toLocaleString('en-US')} players on day one. ${reviewQuote(quality, game.id)}` });
    if (game.overhyped) events.push({ type: 'toast', level: 'warn', text: `📉 Reviews call ${game.title} overhyped: players expected ${Math.round(expectedBar(p.hype))}, rating −${Math.round(penalty)}` });
    else if (p.hype >= MK.fansFrom) {
      const won = MK.fansPerHype * p.hype;
      d.studio.fans += won;
      events.push({ type: 'toast', level: 'info', text: `📣 ${game.title} lived up to the hype: +${Math.round(won).toLocaleString('en-US')} fans` });
    }
    return game;
  }
  const game = d.studio.games.find((g) => g.id === p.gameId);
  if (!game) return undefined;
  if (p.kind === 'dlc') {
    const D = ST.dlc;
    // DLC fatigue (B12): each earlier DLC for this game makes the next sell less and refresh less.
    const fatigue = D.fatigue ** game.dlcs;
    const sales = game.players * D.attach * hourlyPerPlayer({ genre: game.genre, model: 'f2p' }, m) * D.priceHours * fatigue;
    game.freshness = Math.max(game.freshness, L.freshFloor + (D.freshness - L.freshFloor) * fatigue);
    game.sentiment = Math.min(100, game.sentiment + D.sentiment);
    game.dlcs += 1;
    game.revenue += sales;
    earnStudio(d, sales);
    events.push({ type: 'toast', level: 'info', text: `🎁 ${p.title} is out: ${formatMoney(sales)} in DLC sales, and players are coming back` });
  } else {
    const U = ST.update;
    game.freshness = Math.min(ST.dlc.freshness, game.freshness + U.freshness);
    // Patches fix bugs for good: quality rises, so the rating has somewhere higher to settle (B12).
    game.quality = Math.min(Q.max, game.quality + U.quality);
    game.sentiment = Math.min(100, game.sentiment + U.sentiment);
    game.updates += 1;
    events.push({ type: 'toast', level: 'info', text: `🛠 ${p.title} is out: reviews pick up` });
  }
  return undefined;
}

/** Splits a game's revenue across its host cluster's racks for the floating "+$" text. */
function emitGameIncome(ctx: TickCtx, host: Cluster | undefined, amount: number): void {
  if (!host || amount <= 0) return;
  const share = amount / host.racks.length;
  for (const id of host.racks) ctx.events.push({ type: 'income', rackId: id, amount: share });
}

/**
 * Each live game: serve its players from its host cluster, earn, then move players, rating and
 * freshness (DESIGN §23.3). Fans follow the players of well-rated games.
 */
function stepLiveGames(d: GameState, ctx: TickCtx, all: Cluster[]): void {
  const m = ctx.mods;
  let fanGain = 0;
  let earned = 0;
  for (const g of d.studio.games) {
    const host = hostCluster(d, g, all);
    const demand = gameDemand(g, d.tick);
    const capacity = gameCapacity(d, g, m, all);
    // Hosted by HQ, by remote sites, or both (DESIGN §25.5); nobody hosting it means nobody can play.
    const f = capacity <= 0 ? (host && demand <= 0 ? 1 : 0) : demand > 0 ? Math.min(1, capacity / demand) : 1;
    const before = g.players;
    const eventOn = g.eventTicks > 0; // v1.0 live event (DESIGN §24.2): players spend more, freshness holds, fans grow faster
    const income = g.players * f * hourlyPerPlayer(g, m) * (eventOn ? ST.event.payMult : 1);

    // Launch-day rush: the target starts at the spike (× hype) and eases down over launchTicks.
    const target = targetAudience(d, g, m) * launchRush(g);
    if (f >= 1) g.players += g.players < target ? (target - g.players) * L.growth : -(g.players - target) * L.drift;
    else g.players -= g.players * L.churn * (1 - f);
    g.players = Math.max(0, g.players);
    const sales = Math.max(0, g.players - before) * salePerPlayer(g, m);

    if (f >= 1) g.sentiment += Math.sign(g.quality - g.sentiment) * Math.min(Math.abs(g.quality - g.sentiment), L.sentimentRecover * m.recoverMult);
    else g.sentiment -= L.lagHit * (1 - f) * m.lagHitMult; // PR Team softens it
    g.sentiment = Math.min(100, Math.max(0, g.sentiment));
    if (!eventOn) g.freshness -= (g.freshness - L.freshFloor) * L.freshDecay * ST.genres[g.genre].fade * m.fadeMult; // v2.0: MMOs fade slowly (DESIGN §25.3)
    if (g.launchTicks > 0) g.launchTicks -= 1;
    if (g.viralTicks > 0) g.viralTicks -= 1;
    if (eventOn) {
      g.eventTicks -= 1;
      if (g.eventTicks === 0) ctx.events.push({ type: 'toast', level: 'info', text: `🎉 ${g.title}'s event is over: ${Math.round(g.players).toLocaleString('en-US')} players stay on` });
    }

    const total = income + sales;
    earnStudio(d, total);
    earned += total;
    emitGameIncome(ctx, host, total);
    g.revenue += total;
    g.lastRevenue = total;
    g.served = f;
    g.peak = Math.max(g.peak, g.players);
    fanGain += g.players * f * F.gainPerPlayer * ((g.sentiment - 50) / 50) * (eventOn && g.sentiment > 50 ? ST.event.fanMult : 1);
  }
  d.income.games = earned;
  // v2.0 experience (DESIGN §25.2): the crowd is the load, and it's what moves you on.
  let online = 0;
  let served = 0;
  for (const g of d.studio.games) {
    online += g.players;
    served += g.players * g.served;
  }
  if (online > d.exp.peakPlayers) d.exp.peakPlayers = online;
  d.exp.playerHours += served;
  d.studio.fans = Math.max(0, d.studio.fans + fanGain * (fanGain > 0 ? m.fanGainMult : 1) - d.studio.fans * F.decay * m.fanDecayMult);

  // Once a day: viral moments for well-liked games, and reputation from ratings.
  const perDay = BALANCE.time.ticksPerDay;
  if (d.tick % perDay !== perDay - 1) return;
  const V = ST.viral;
  const R = ST.rep;
  for (const g of d.studio.games) {
    if (g.viralTicks === 0 && g.sentiment >= V.minSentiment && rngNext(d.studio.rng) < V.chancePerDay) {
      g.viralTicks = V.ticks;
      ctx.events.push({ type: 'toast', level: 'info', text: `🔥 ${g.title} is going viral! Expect ×${V.mult} players for a while: make room on its cluster` });
    }
    if (g.sentiment >= R.goodAt) d.reputation = clampRep(d.reputation + R.good);
    else if (g.sentiment <= R.badAt) d.reputation = clampRep(d.reputation - R.bad);
  }
}

/** v1.0 holiday notices (DESIGN §24.2): a warning warnDays ahead, and when it begins. */
function stepCalendar(d: GameState, ctx: TickCtx): void {
  const next = nextHoliday(d.tick);
  const until = next.startsAt - (d.tick + 1);
  const name = `${HOLIDAY_ICON[next.id]} ${HOLIDAY_LABEL[next.id]}`;
  if (until === BALANCE.calendar.warnDays * BALANCE.time.ticksPerDay) ctx.events.push({ type: 'toast', level: 'warn', text: `${name} in ${BALANCE.calendar.warnDays} days: ×${ST.holiday.mult} players on every game. Make room on your clusters` });
  else if (until === 0) ctx.events.push({ type: 'toast', level: 'info', text: `${name} begin: players flood in for ${BALANCE.calendar.holidays[next.id].days} days` });
}

export function stepStudio(d: GameState, ctx: TickCtx): void {
  stepCalendar(d, ctx);
  stepTrend(d, ctx);
  stepRivals(d, ctx);
  const all = clusters(d);
  stepDevelopment(d, ctx, all);
  stepLiveGames(d, ctx, all);
  stepAwards(d, ctx);
}

/**
 * Takes a live game off the market on a draft: it moves to the past, its DLCs and updates in progress
 * go with it, and every cluster and site on it or on them is freed. Shared by Retire and the Founder's
 * Calls that sell or switch off your MMO (DESIGN §25.7). Returns false if there is no such game.
 */
export function retireOnDraft(d: GameState, gameId: number): boolean {
  const game = d.studio.games.find((g) => g.id === gameId);
  if (!game) return false;
  d.studio.games = d.studio.games.filter((g) => g.id !== gameId);
  d.studio.past.push({ id: game.id, title: game.title, genre: game.genre, quality: game.quality, peak: game.peak, revenue: game.revenue });
  for (const p of d.studio.projects.filter((x) => x.gameId === gameId)) releaseRacks(d, devTask(p));
  d.studio.projects = d.studio.projects.filter((x) => x.gameId !== gameId);
  releaseRacks(d, liveTask(game));
  for (const site of d.sites) if (site.host === gameId) site.host = null;
  syncPower(d);
  return true;
}
