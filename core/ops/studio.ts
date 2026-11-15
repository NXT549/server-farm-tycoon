// Shipping a project (decisions GS2–GS6, MM1): a new game rolls its quality on the studio stream and
// goes live with its launch crowd; a DLC sells and refreshes its game; an update patches it. Shared by
// the release command (Phase 4) and the Release Pipeline autopilot. Ported from src/sim/studio.ts
// (rollQuality, shipProject).
import { BALANCE } from '../../content/index';
import type { Mods } from '../derived/mods';
import { devTask, expectedBar, expectedQuality, hourlyPerPlayer, launchPlayers, liveTask, overhypePenalty, salePerPlayer } from '../queries/studio';
import { rngNext } from '../rng';
import type { Game, GameEvent, LiveGame, Project, World } from '../types/index';
import { earn } from './cash';
import { releaseRacks } from './clusters';
import { addExp } from './exp';
import { syncPower } from './power';

const ST = BALANCE.studio;
const Q = ST.quality;
const L = ST.live;
const MK = ST.marketing;
const SCORE_MAX = 100;
/** 2 × a draw in [0, 1), minus 1: a draw in [−1, 1). */
const TO_SIGNED = 2;

/**
 * Takes a live game out of the studio: it joins the past games, its DLC and updates in progress go
 * with it, and every cluster and site working on it is freed. Shared by Retire and the Founder's
 * Calls that sell or switch off your MMO. Returns false if there is no such game.
 */
export function retireGame(g: Game, gameId: number): boolean {
  const w = g.world;
  const game = w.studio.games.find((x) => x.id === gameId);
  if (!game) return false;
  w.studio.games = w.studio.games.filter((x) => x.id !== gameId);
  w.studio.past.push({ id: game.id, title: game.title, genre: game.genre, quality: game.quality, peak: game.peak, revenue: game.revenue });
  for (const p of w.studio.projects.filter((x) => x.gameId === gameId)) releaseRacks(g, devTask(p));
  w.studio.projects = w.studio.projects.filter((x) => x.gameId !== gameId);
  releaseRacks(g, liveTask(game));
  for (const site of w.sites) if (site.host === gameId) site.host = null;
  syncPower(g);
  return true;
}

/** The review roll: expected quality ± roll, clamped and rounded. One draw on the studio stream. */
export function rollQuality(w: World, project: Project, m: Mods): number {
  const roll = (TO_SIGNED * rngNext(w.rng.studio) - 1) * Q.roll;
  return Math.round(Math.min(Q.max, Math.max(Q.min, expectedQuality(w, project, m) + roll)));
}

/** Ships a project; returns the new game for a game project. The caller removes the project. */
export function shipProject(w: World, p: Project, events: GameEvent[], m: Mods): LiveGame | undefined {
  w.studio.releases += 1;
  addExp(w, 'releases', 1);
  if (p.kind === 'game') {
    const quality = rollQuality(w, p, m);
    const game: LiveGame = {
      id: w.nextId++,
      title: p.title,
      genre: p.genre,
      size: p.size,
      model: p.model,
      quality,
      sentiment: quality,
      players: 0,
      peak: 0,
      freshness: 1,
      launchedAt: w.tick,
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
    // Short of the hype, the launch rating drops; delivering on it wins fans.
    const penalty = overhypePenalty(quality, p.hype);
    game.sentiment = Math.max(0, quality - penalty);
    game.overhyped = penalty >= 1;
    game.players = launchPlayers(w, game, m);
    game.peak = game.players;
    const sales = game.players * salePerPlayer(game, m);
    game.revenue = sales;
    earn(w, sales);
    w.studio.xp[p.genre] += 1;
    // The year's best release, for the Game Awards.
    if (!w.studio.year.best || quality > w.studio.year.best.quality) w.studio.year.best = { title: game.title, quality };
    w.studio.games.push(game);
    if (w.company.flagship === p.id) w.company.flagship = game.id; // your MMO goes live
    events.push({ t: 'game.released', game: game.id, title: game.title, quality, players: game.players });
    if (game.overhyped) events.push({ t: 'game.overhyped', game: game.id, title: game.title, expected: expectedBar(p.hype), penalty });
    else if (p.hype >= MK.fansFrom) {
      const won = MK.fansPerHype * p.hype;
      w.studio.fans += won;
      events.push({ t: 'game.hypeDelivered', game: game.id, title: game.title, fans: won });
    }
    return game;
  }
  const game = w.studio.games.find((x) => x.id === p.gameId);
  if (!game) return undefined;
  if (p.kind === 'dlc') {
    const D = ST.dlc;
    // DLC fatigue (B12): each earlier DLC for this game makes the next sell less and refresh less.
    const fatigue = D.fatigue ** game.dlcs;
    const sales = game.players * D.attach * hourlyPerPlayer({ genre: game.genre, model: 'f2p' }, m) * D.priceHours * fatigue;
    game.freshness = Math.max(game.freshness, L.freshFloor + (D.freshness - L.freshFloor) * fatigue);
    game.sentiment = Math.min(SCORE_MAX, game.sentiment + D.sentiment);
    game.dlcs += 1;
    game.revenue += sales;
    earn(w, sales);
    events.push({ t: 'dlc.released', game: game.id, title: p.title, sales });
  } else {
    const U = ST.update;
    game.freshness = Math.min(ST.dlc.freshness, game.freshness + U.freshness);
    // Patches fix bugs for good: quality rises, so the rating has somewhere higher to settle (B12).
    game.quality = Math.min(Q.max, game.quality + U.quality);
    game.sentiment = Math.min(SCORE_MAX, game.sentiment + U.sentiment);
    game.updates += 1;
    events.push({ t: 'update.released', game: game.id, title: p.title });
  }
  return undefined;
}
