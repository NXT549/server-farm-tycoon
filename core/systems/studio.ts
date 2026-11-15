// Tick step 4c, the Game Studio (decisions GS1–GS8). Six parts in the legacy order: holiday notices,
// the trend, rivals, development, live games, the Game Awards. Random rolls use the studio stream,
// never the main one. Ported from src/sim/studio.ts (stepStudio and its parts).
import { BALANCE, NAMES } from '../../content/index';
import { effectiveEra } from '../derived/mods';
import { generateGameTitle } from '../names';
import { earn } from '../ops/cash';
import type { TickCtx } from '../pipeline';
import { nextHoliday, YEAR_TICKS, yearOf } from '../queries/calendar';
import { clampRep } from '../queries/contracts';
import {
  awardResult, devRate, gameCapacity, gameDemand, hostCluster, hourlyPerPlayer, launchRush, openGenres, progressOf, salePerPlayer, targetAudience, workCap,
} from '../queries/studio';
import { rngInt, rngNext, rngPick, rngRange } from '../rng';
import type { Award, Game, RivalGame } from '../types/index';

const ST = BALANCE.studio;
const MK = ST.marketing;
const L = ST.live;
const F = ST.fans;
const RV = ST.rivals;
const AW = ST.awards;
const DAY = BALANCE.time.ticksPerDay;
/** Sentiment is 0–100; 50 is "fine", above it fans grow, below it they leave. */
const SCORE_MAX = 100;
const SCORE_MID = 50;

/** A warning warnDays ahead of a holiday, and a notice when it begins. */
function stepCalendar(g: Game, ctx: TickCtx): void {
  const next = nextHoliday(g.world.tick);
  const until = next.startsAt - (g.world.tick + 1);
  if (until === BALANCE.calendar.warnDays * DAY) ctx.events.push({ t: 'holiday.soon', id: next.id, inDays: BALANCE.calendar.warnDays, mult: ST.holiday.mult });
  else if (until === 0) ctx.events.push({ t: 'holiday.started', id: next.id, days: BALANCE.calendar.holidays[next.id].days });
}

/** At each trend boundary, the studio stream picks a new trending genre among the open ones. */
function stepTrend(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const elapsed = w.tick + 1;
  if (elapsed < w.studio.trendUntil) return;
  const before = w.studio.trend;
  w.studio.trend = rngPick(w.rng.studio, openGenres(w));
  w.studio.trendUntil = elapsed + ST.trendDays * DAY;
  if (w.studio.trend !== before) ctx.events.push({ t: 'trend', genre: w.studio.trend, bonus: ST.quality.trendBonus });
}

/** A rival announces a game: the trending genre or any genre open to you. Five or six draws. */
function announceRival(g: Game, ctx: TickCtx, elapsed: number): void {
  const w = g.world;
  const rng = w.rng.studio;
  const genre = rngNext(rng) < RV.trendShare ? w.studio.trend : rngPick(rng, openGenres(w));
  const studio = rngInt(rng, 0, NAMES.RIVAL_STUDIOS.length - 1);
  const quality = Math.round(rngRange(rng, RV.qualityMin, RV.qualityMax));
  const launchesAt = elapsed + RV.announceDays * DAY;
  const rival: RivalGame = { studio, title: generateGameTitle(rng, genre), genre, quality, launchesAt, hotUntil: launchesAt + RV.hotDays * DAY };
  w.studio.rivals.games.push(rival);
  const mine = w.studio.games.some((x) => x.genre === genre) || w.studio.projects.some((p) => p.kind === 'game' && p.genre === genre);
  ctx.events.push({ t: 'rival.announced', studio, title: rival.title, genre, quality, inDays: RV.announceDays, mine });
}

/** Schedules, announces and launches rival games; forgets them once they cool down. */
function stepRivals(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const rv = w.studio.rivals;
  const elapsed = w.tick + 1;
  if (effectiveEra(w) >= RV.fromTier) {
    if (rv.nextAt === 0) rv.nextAt = elapsed + rngInt(w.rng.studio, RV.gapMin, RV.gapMax) * DAY;
    else if (elapsed >= rv.nextAt) {
      announceRival(g, ctx, elapsed);
      rv.nextAt = elapsed + rngInt(w.rng.studio, RV.gapMin, RV.gapMax) * DAY;
    }
  }
  for (const r of rv.games) {
    if (elapsed !== r.launchesAt) continue;
    const best = w.studio.year.rivalBest;
    if (!best || r.quality > best.quality) w.studio.year.rivalBest = { studio: r.studio, title: r.title, quality: r.quality };
    const mine = w.studio.games.some((x) => x.genre === r.genre);
    ctx.events.push({ t: 'rival.launched', studio: r.studio, title: r.title, genre: r.genre, quality: r.quality, mine, steal: RV.steal * (r.quality / SCORE_MAX), days: RV.hotDays });
  }
  rv.games = rv.games.filter((r) => elapsed < r.hotUntil);
}

/** Dev clusters add their effective compute to their project, up to the polish cap; hype fades while players wait. */
function stepDevelopment(g: Game, ctx: TickCtx): void {
  for (const p of g.world.studio.projects) {
    p.hype -= p.hype * MK.decay;
    const before = progressOf(p);
    p.work = Math.min(workCap(p), p.work + devRate(g, p, ctx.mods));
    if (before < 1 && progressOf(p) >= 1) ctx.events.push({ t: 'project.ready', project: p.id, title: p.title });
  }
}

/** A game's earnings, split across its host cluster's racks for the floating "+$". */
function emitGameIncome(ctx: TickCtx, racks: readonly number[] | undefined, amount: number): void {
  if (!racks || amount <= 0) return;
  const share = amount / racks.length;
  for (const id of racks) ctx.events.push({ t: 'income', rack: id, amount: share });
}

/**
 * Each live game: serve its players, earn, then move players, rating and freshness. Fans follow the
 * players of well-rated games. Once a day: viral moments and reputation from ratings.
 */
function stepLiveGames(g: Game, ctx: TickCtx): void {
  const w = g.world;
  const m = ctx.mods;
  let fanGain = 0;
  let earned = 0;
  for (const game of w.studio.games) {
    const host = hostCluster(g, game);
    const demand = gameDemand(game, w.tick);
    const capacity = gameCapacity(g, game, m);
    // Hosted by HQ, by remote sites, or both; nobody hosting it means nobody can play.
    const f = capacity <= 0 ? (host && demand <= 0 ? 1 : 0) : demand > 0 ? Math.min(1, capacity / demand) : 1;
    const before = game.players;
    const eventOn = game.eventTicks > 0; // a live event: players spend more, freshness holds, fans grow faster
    const income = game.players * f * hourlyPerPlayer(game, m) * (eventOn ? ST.event.payMult : 1);

    const target = targetAudience(w, game, m) * launchRush(game);
    if (f >= 1) game.players += game.players < target ? (target - game.players) * L.growth : -(game.players - target) * L.drift;
    else game.players -= game.players * L.churn * (1 - f);
    game.players = Math.max(0, game.players);
    const sales = Math.max(0, game.players - before) * salePerPlayer(game, m);

    if (f >= 1) game.sentiment += Math.sign(game.quality - game.sentiment) * Math.min(Math.abs(game.quality - game.sentiment), L.sentimentRecover * m.recoverMult);
    else game.sentiment -= L.lagHit * (1 - f) * m.lagHitMult;
    game.sentiment = Math.min(SCORE_MAX, Math.max(0, game.sentiment));
    if (!eventOn) game.freshness -= (game.freshness - L.freshFloor) * L.freshDecay * ST.genres[game.genre].fade * m.fadeMult;
    if (game.launchTicks > 0) game.launchTicks -= 1;
    if (game.viralTicks > 0) game.viralTicks -= 1;
    if (eventOn) {
      game.eventTicks -= 1;
      if (game.eventTicks === 0) ctx.events.push({ t: 'liveEvent.ended', game: game.id, title: game.title, players: game.players });
    }

    const total = income + sales;
    earn(w, total);
    earned += total;
    emitGameIncome(ctx, host?.racks, total);
    game.revenue += total;
    game.lastRevenue = total;
    game.served = f;
    game.peak = Math.max(game.peak, game.players);
    fanGain += game.players * f * F.gainPerPlayer * ((game.sentiment - SCORE_MID) / SCORE_MID) * (eventOn && game.sentiment > SCORE_MID ? ST.event.fanMult : 1);
  }
  w.stats.income.games = earned;
  // Experience: the crowd is the load, and it's what moves you on.
  let online = 0;
  let served = 0;
  for (const game of w.studio.games) {
    online += game.players;
    served += game.players * game.served;
  }
  if (online > w.progress.exp.peakPlayers) w.progress.exp.peakPlayers = online;
  w.progress.exp.playerHours += served;
  w.studio.fans = Math.max(0, w.studio.fans + fanGain * (fanGain > 0 ? m.fanGainMult : 1) - w.studio.fans * F.decay * m.fanDecayMult);

  if (w.tick % DAY !== DAY - 1) return;
  const V = ST.viral;
  const R = ST.rep;
  for (const game of w.studio.games) {
    if (game.viralTicks === 0 && game.sentiment >= V.minSentiment && rngNext(w.rng.studio) < V.chancePerDay) {
      game.viralTicks = V.ticks;
      ctx.events.push({ t: 'game.viral', game: game.id, title: game.title, mult: V.mult });
    }
    if (game.sentiment >= R.goodAt) w.reputation = clampRep(w.reputation + R.good);
    else if (game.sentiment <= R.badAt) w.reputation = clampRep(w.reputation - R.bad);
  }
}

/** At the end of each year: Game of the Year, then a fresh year. No awards before the rivals arrive. */
function stepAwards(g: Game, ctx: TickCtx): void {
  const w = g.world;
  if ((w.tick + 1) % YEAR_TICKS !== 0) return;
  if (effectiveEra(w) < RV.fromTier) {
    w.studio.year = { best: null, rivalBest: null };
    return;
  }
  const st = w.studio;
  const { best, rivalBest } = st.year;
  const result = awardResult(best, rivalBest);
  const award: Award = { year: yearOf(w.tick), result, ...(best ? { title: best.title, quality: best.quality } : {}), ...(rivalBest ? { rivalTitle: rivalBest.title, rivalStudio: rivalBest.studio, rivalQuality: rivalBest.quality } : {}) };
  let fans = 0;
  let prize = 0;
  if (result === 'won') {
    fans = st.fans * AW.fansShare + AW.fansFlat;
    prize = AW.prizePerTier * w.era;
    st.fans += fans;
    w.reputation = clampRep(w.reputation + AW.rep);
    earn(w, prize);
  } else if (result === 'nominated') {
    fans = st.fans * AW.nomineeFansShare + AW.nomineeFansFlat;
    st.fans += fans;
  }
  ctx.events.push({ t: 'award', award, fans, rep: result === 'won' ? AW.rep : 0, prize });
  st.awards.push(award);
  if (st.awards.length > AW.keep) st.awards.splice(0, st.awards.length - AW.keep);
  st.year = { best: null, rivalBest: null };
}

export function stepStudio(g: Game, ctx: TickCtx): void {
  stepCalendar(g, ctx);
  stepTrend(g, ctx);
  stepRivals(g, ctx);
  stepDevelopment(g, ctx);
  stepLiveGames(g, ctx);
  stepAwards(g, ctx);
}
