// The Game Studio, read-only (decisions GS1–GS8, MM1): development speed, quality, hype, audiences,
// rivals and what a game's players need. Ported from src/sim/studio.ts. The order of every product
// and sum is the legacy one: audiences and revenue must match to the last bit.
import { BALANCE, GENRE_IDS, type CampaignId, type GameSize, type Genre } from '../../content/index';
import { derive, mainClusterFor } from '../derived/index';
import { effectiveEra, type Mods } from '../derived/mods';
import type { Cluster } from '../derived/topology';
import type { Award, Game, LiveGame, Project, RivalGame, Task, World } from '../types/index';
import { holidayAt } from './calendar';
import { ddosFactor } from './ddos';
import { clusterCompute } from './network';
import { reachMult, siteCapacityFor } from './sites';

const ST = BALANCE.studio;
const Q = ST.quality;
const MK = ST.marketing;
const L = ST.live;
const F = ST.fans;
const RV = ST.rivals;
/** Hype, quality and sentiment are 0–100 scores. */
const SCORE_MAX = 100;

export function genreOpen(w: World, genre: Genre): boolean {
  return effectiveEra(w) >= ST.genres[genre].tier;
}

export function sizeOpen(w: World, size: GameSize): boolean {
  return effectiveEra(w) >= ST.sizes[size].tier;
}

export function openGenres(w: World): Genre[] {
  return GENRE_IDS.filter((g) => genreOpen(w, g));
}

/** Your MMO's title, live or in development, if it's still around. */
export function flagshipTitle(w: World): string | null {
  const id = w.company.flagship;
  if (id === null) return null;
  return w.studio.games.find((g) => g.id === id)?.title ?? w.studio.projects.find((p) => p.id === id)?.title ?? null;
}

export function devTask(project: Pick<Project, 'id'>): Task {
  return { kind: 'dev', id: project.id };
}

export function liveTask(game: Pick<LiveGame, 'id'>): Task {
  return { kind: 'live', id: game.id };
}

/** The cluster developing a project, if any (the biggest one on it). */
export function devCluster(g: Game, project: Pick<Project, 'id'>): Cluster | undefined {
  return mainClusterFor(derive(g), devTask(project));
}

/** The cluster hosting a game (the biggest one on it), if any. */
export function hostCluster(g: Game, game: Pick<LiveGame, 'id'>): Cluster | undefined {
  return mainClusterFor(derive(g), liveTask(game));
}

/** Compute-hours a project gains per tick from its dev cluster (0 with none). */
export function devRate(g: Game, project: Pick<Project, 'id'>, m: Mods): number {
  const c = devCluster(g, project);
  return c ? clusterCompute(g, c, m) * m.devMult : 0;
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

/** Quality before the review roll: base + genre experience + trend + polish − rush (+ sequel, + the Craft course). */
export function expectedQuality(w: World, project: Pick<Project, 'genre' | 'work' | 'need' | 'sequelOf'>, m: Mods): number {
  const p = progressOf(project);
  const xp = Math.min(Q.xpMax, Q.xpPerRelease * w.studio.xp[project.genre]);
  const trend = w.studio.trend === project.genre ? Q.trendBonus : 0;
  const polish = p >= 1 ? Math.min(Q.polishMax - 1, p - 1) * Q.polishPerWork : 0;
  const rush = p < 1 ? (1 - p) * Q.rushPenalty : 0;
  const sequel = project.sequelOf !== undefined ? Q.sequelBonus : 0;
  return Q.base + xp + trend + polish - rush + sequel + m.qualityBonus;
}

// ---- Hype and marketing (decision GS6) ----

export function campaignOpen(w: World, id: CampaignId): boolean {
  return effectiveEra(w) >= MK.campaigns[id].tier;
}

/** What a campaign costs for a game of `size`: a share of its budget. */
export function campaignCost(size: GameSize, id: CampaignId): number {
  return Math.round(ST.sizes[size].cost * MK.campaigns[id].costFrac);
}

/** Hype after a campaign: the gain shrinks as hype nears the top. */
export function hypeAfter(hype: number, id: CampaignId): number {
  return Math.min(SCORE_MAX, hype + MK.campaigns[id].hype * (1 - hype / SCORE_MAX));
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
  return MK.overhype * (hype / SCORE_MAX) * Math.max(0, expectedBar(hype) - quality);
}

// ---- Live games ----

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

/** $ one served player pays per hour. */
export function hourlyPerPlayer(game: Pick<LiveGame, 'genre' | 'model'>, m: Mods): number {
  const def = ST.genres[game.genre];
  return def.payPerCompute * def.computePerPlayer * ST.models[game.model].hourlyMult * m.gamePayMult;
}

/** What a new player pays for a Premium copy (0 for free-to-play). */
export function salePerPlayer(game: Pick<LiveGame, 'genre' | 'model'>, m: Mods): number {
  const def = ST.genres[game.genre];
  return def.payPerCompute * def.computePerPlayer * ST.models[game.model].saleHours * m.gamePayMult;
}

/** How much the calendar and the game's live event swell its audience. */
export function liveOpsMult(w: World, game: Pick<LiveGame, 'eventTicks'>): number {
  const holiday = holidayAt(w.tick) ? ST.holiday.mult : 1;
  const event = game.eventTicks > 0 ? ST.event.mult : 1;
  return holiday * event;
}

/** A rival game is hot (out, and pulling players) from its launch until hotUntil. */
export function rivalHot(w: World, r: Pick<RivalGame, 'launchesAt' | 'hotUntil'>): boolean {
  return w.tick >= r.launchesAt && w.tick < r.hotUntil;
}

/** Share of a genre's audience left after hot rival games take theirs: ×1 with none. */
export function competitionMult(w: World, genre: Genre): number {
  let mult = 1;
  for (const r of w.studio.rivals.games) if (r.genre === genre && rivalHot(w, r)) mult *= 1 - RV.steal * (r.quality / SCORE_MAX);
  return mult;
}

/** The players a game is heading for now. */
export function targetAudience(w: World, game: LiveGame, m: Mods): number {
  const def = ST.genres[game.genre];
  const rating = (game.sentiment / L.qualityRef) ** L.qualityPow;
  const trend = w.studio.trend === game.genre ? L.trendMult : 1;
  const viral = game.viralTicks > 0 ? ST.viral.mult : 1;
  const lands = 1 + def.dlcAudience * game.dlcs; // MMO expansions grow the world for good
  return m.audienceMult * reachMult(w) * ST.sizes[game.size].audience * def.audience * lands * ST.models[game.model].audienceMult * rating * game.freshness * fanBoost(w.studio.fans) * trend * viral * liveOpsMult(w, game) * competitionMult(w, game.genre);
}

/** Launch-day crowd: the target × the genre's spike, more with fans, for a sequel and with hype. */
export function launchPlayers(w: World, game: LiveGame, m: Mods): number {
  const fanLaunch = 1 + (F.launchPerFan * w.studio.fans) / (w.studio.fans + F.boostHalf);
  const sequel = game.sequelOf !== undefined ? ST.sequel.launchMult : 1;
  return targetAudience(w, game, m) * ST.genres[game.genre].launchSpike * fanLaunch * sequel * hypeBoost(game.hype);
}

/** The launch rush on the target: the genre's spike (× hype) easing to ×1 over launchTicks. */
export function launchRush(game: Pick<LiveGame, 'genre' | 'launchTicks' | 'hype'>): number {
  if (game.launchTicks <= 0) return 1;
  return 1 + (ST.genres[game.genre].launchSpike * hypeBoost(game.hype) - 1) * (game.launchTicks / L.launchTicks);
}

/** Compute the game's players want at `tick`. */
export function gameDemand(game: LiveGame, tick: number): number {
  return game.players * ST.genres[game.genre].computePerPlayer * playerHourMult(tick % BALANCE.time.ticksPerDay);
}

/**
 * Compute a game gets: its host cluster (network overhead counts more for laggy genres; a DDoS leak
 * cuts it) plus every remote site hosting it, which an attack on HQ never touches.
 */
export function gameCapacity(g: Game, game: LiveGame, m: Mods): number {
  const host = hostCluster(g, game);
  return (host ? clusterCompute(g, host, m, ST.genres[game.genre].latency) * ddosFactor(g, m) : 0) + siteCapacityFor(g.world, game);
}

/** What a live event for `game` costs: a share of its budget. */
export function eventCost(game: Pick<LiveGame, 'size'>): number {
  return Math.round(ST.sizes[game.size].cost * ST.event.costFrac);
}

/** The year's result, from your best release and the rivals' best. */
export function awardResult(best: { quality: number } | null, rivalBest: { quality: number } | null): Award['result'] {
  if (!best) return 'none';
  if (!rivalBest || best.quality >= rivalBest.quality) return 'won';
  return best.quality >= rivalBest.quality - ST.awards.nomineeGap ? 'nominated' : 'lost';
}
