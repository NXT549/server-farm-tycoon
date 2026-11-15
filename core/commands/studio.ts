// Command group 4.5 (docs/ARCHITECTURE.md Part 3, Phase 4): the studio: start games, market, release, cancel, DLC and updates, live events, retire.
// Ported from src/actions.ts: projectCost, startGame, startGameError, marketProject, marketProjectError, releaseProject, releaseProjectError, cancelProject, contentSpec, startContent, startContentError, startEvent, startEventError, retireGame.
// Each check runs the legacy xError's tests in the legacy order, so the same reason wins.
import { BALANCE, CAMPAIGN_IDS, GENRE_IDS, MODEL_IDS, SIZE_IDS, type BizModel, type CampaignId, type GameSize, type Genre, type HolidayId } from '../../content/index';
import { derive } from '../derived/index';
import { effectiveEra } from '../derived/mods';
import { sameTask } from '../derived/topology';
import { dlcName, generateGameTitle, sequelTitle } from '../names';
import { releaseRacks } from '../ops/clusters';
import { addExp } from '../ops/exp';
import { syncPower } from '../ops/power';
import { retireGame, shipProject } from '../ops/studio';
import { touchTopology } from '../ops/_rev';
import { holidayAt } from '../queries/calendar';
import { campaignCost, campaignOpen, devTask, eventCost, genreOpen, hypeAfter, liveTask, releasable, sizeOpen } from '../queries/studio';
import { contentSpec, projectCost, type ContentKind } from '../queries/studioCosts';
import type { Game, Reason } from '../types/index';
import type { CommandDefs } from './def';

const ST = BALANCE.studio;
const DAY = BALANCE.time.ticksPerDay;
/** rushFrom is a share; the reason carries it as a whole percentage. */
const PERCENT = 100;

/** This group's commands. Add members to the union; CommandDefs then requires a definition for each. */
export type StudioCommand =
  /** A new game project; a sequel keeps the original's genre and continues its name. */
  | { t: 'game.start'; genre: Genre; size: GameSize; model: BizModel; sequelOf?: number }
  | { t: 'project.market'; project: number; campaign: CampaignId }
  | { t: 'project.release'; project: number }
  | { t: 'project.cancel'; project: number }
  | { t: 'content.start'; game: number; kind: ContentKind }
  | { t: 'event.start'; game: number }
  | { t: 'game.retire'; game: number };

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type StudioReasonCode =
  /** A genre, size or model that doesn't exist. */
  | 'unknownGame'
  /** { genre, era }: the genre opens in that era. */
  | 'genreLocked'
  /** { size, era }: the size opens in that era. */
  | 'sizeLocked'
  /** { max }: the studio already runs that many projects. */
  | 'projectsFull'
  /** { era }: one game at a time (live or in development) until that era. */
  | 'oneGameAtATime'
  /** The sequel's original is neither live nor past. */
  | 'noSequelSource'
  /** { need }: the price. */
  | 'noCash'
  | 'noProject'
  | 'unknownCampaign'
  /** DLC and updates can't be marketed. */
  | 'notMarketable'
  /** { campaign, era }: the campaign opens in that era. */
  | 'campaignLocked'
  /** { campaign }: that campaign already ran for this project. */
  | 'campaignRan'
  /** { percent }: a project ships from that share of its work done. */
  | 'notReady'
  /** A DLC or update whose game is no longer live. */
  | 'gameGone'
  | 'noGame'
  /** { kind }: a DLC (or update) for this game is already in development. */
  | 'contentInWorks'
  /** { era }: live events open in that era. */
  | 'eventsLocked'
  | 'eventRunning'
  /** { days }: whole days until the next event can start. */
  | 'eventCooldown';

/** What this group's commands report (the legacy warning / notice strings, and anything new). */
export type StudioEvent =
  /** A live event began: players × mult for `days`. holiday: the holiday it runs in (its edition), if any. */
  { t: 'liveEvent.started'; game: number; title: string; genre: Genre; holiday: HolidayId | null; mult: number; days: number };
// Releasing a project reports what shipProject reports: game.released, game.overhyped,
// game.hypeDelivered, dlc.released and update.released (core/types/events.ts).

const includes = (ids: readonly string[], id: string): boolean => ids.includes(id);

function noCash(g: Game, need: number): Reason | null {
  return g.world.cash < need ? { code: 'noCash', need } : null;
}

export const STUDIO_COMMANDS: CommandDefs<StudioCommand> = {
  'game.start': {
    check(g, c): Reason | null {
      const w = g.world;
      if (!includes(GENRE_IDS, c.genre) || !includes(SIZE_IDS, c.size) || !includes(MODEL_IDS, c.model)) return { code: 'unknownGame' };
      if (!genreOpen(w, c.genre)) return { code: 'genreLocked', genre: c.genre, era: ST.genres[c.genre].tier };
      if (!sizeOpen(w, c.size)) return { code: 'sizeLocked', size: c.size, era: ST.sizes[c.size].tier };
      if (w.studio.projects.length >= ST.maxProjects) return { code: 'projectsFull', max: ST.maxProjects };
      // One game at a time until the Data Hall (decision MM1).
      if (effectiveEra(w) < ST.secondGameEra && (w.studio.games.length > 0 || w.studio.projects.some((p) => p.kind === 'game'))) return { code: 'oneGameAtATime', era: ST.secondGameEra };
      const seq = c.sequelOf;
      if (seq !== undefined && !w.studio.games.some((x) => x.id === seq) && !w.studio.past.some((x) => x.id === seq)) return { code: 'noSequelSource' };
      return noCash(g, projectCost(c.size));
    },
    run(g, c) {
      const w = g.world;
      const original = c.sequelOf !== undefined ? [...w.studio.games, ...w.studio.past].find((x) => x.id === c.sequelOf) : undefined;
      const genre = original?.genre ?? c.genre;
      w.cash -= projectCost(c.size);
      w.studio.projects.push({
        id: w.nextId++,
        kind: 'game',
        title: original ? sequelTitle(original.title) : generateGameTitle(w.rng.studio, genre),
        genre,
        size: c.size,
        model: c.model,
        ...(original ? { sequelOf: original.id } : {}),
        work: 0,
        need: ST.sizes[c.size].work,
        startedAt: w.tick,
        hype: original ? ST.marketing.sequelHype : 0, // the original's fans are waiting
        campaigns: [],
      });
    },
  },

  'project.market': {
    check(g, c): Reason | null {
      const w = g.world;
      const p = w.studio.projects.find((x) => x.id === c.project);
      if (!p) return { code: 'noProject' };
      if (!includes(CAMPAIGN_IDS, c.campaign)) return { code: 'unknownCampaign' };
      if (p.kind !== 'game') return { code: 'notMarketable' };
      if (!campaignOpen(w, c.campaign)) return { code: 'campaignLocked', campaign: c.campaign, era: ST.marketing.campaigns[c.campaign].tier };
      if (p.campaigns.includes(c.campaign)) return { code: 'campaignRan', campaign: c.campaign };
      return noCash(g, campaignCost(p.size, c.campaign));
    },
    run(g, c) {
      const w = g.world;
      const p = w.studio.projects.find((x) => x.id === c.project);
      if (!p) return; // check found it
      w.cash -= campaignCost(p.size, c.campaign);
      p.hype = hypeAfter(p.hype, c.campaign);
      p.campaigns.push(c.campaign);
    },
  },

  'project.release': {
    check(g, c): Reason | null {
      const w = g.world;
      const p = w.studio.projects.find((x) => x.id === c.project);
      if (!p) return { code: 'noProject' };
      if (!releasable(p)) return { code: 'notReady', percent: Math.round(ST.quality.rushFrom * PERCENT) };
      if (p.kind !== 'game' && !w.studio.games.some((x) => x.id === p.gameId)) return { code: 'gameGone' };
      return null;
    },
    run(g, c, out) {
      const w = g.world;
      const p = w.studio.projects.find((x) => x.id === c.project);
      if (!p) return; // check found it
      const game = shipProject(w, p, out, derive(g).mods);
      w.studio.projects = w.studio.projects.filter((x) => x.id !== c.project);
      // A new game launches on the servers that built it, with no reboot: they're already running it.
      // Content's dev cluster goes back to contracts.
      if (game) {
        const dev = devTask(p);
        let moved = false;
        for (const e of Object.values(w.entities)) {
          if (e.slots && sameTask(e.task, dev)) {
            e.task = liveTask(game);
            moved = true;
          }
        }
        if (moved) touchTopology(w);
      } else releaseRacks(g, devTask(p));
      syncPower(g);
    },
  },

  'project.cancel': {
    check(g, c): Reason | null {
      return g.world.studio.projects.some((x) => x.id === c.project) ? null : { code: 'noProject' };
    },
    run(g, c) {
      const w = g.world;
      const p = w.studio.projects.find((x) => x.id === c.project);
      if (!p) return; // check found it
      // The budget is spent; the dev cluster goes back to contracts.
      w.studio.projects = w.studio.projects.filter((x) => x.id !== c.project);
      releaseRacks(g, devTask(p));
      syncPower(g);
    },
  },

  'content.start': {
    check(g, c): Reason | null {
      const w = g.world;
      const game = w.studio.games.find((x) => x.id === c.game);
      if (!game) return { code: 'noGame' };
      if (w.studio.projects.length >= ST.maxProjects) return { code: 'projectsFull', max: ST.maxProjects };
      if (w.studio.projects.some((p) => p.gameId === c.game && p.kind === c.kind)) return { code: 'contentInWorks', kind: c.kind };
      return noCash(g, contentSpec(game, c.kind).cost);
    },
    run(g, c) {
      const w = g.world;
      const game = w.studio.games.find((x) => x.id === c.game);
      if (!game) return; // check found it
      const { need, cost } = contentSpec(game, c.kind);
      w.cash -= cost;
      const n = c.kind === 'dlc' ? game.dlcs + 1 : game.updates + 1;
      w.studio.projects.push({
        id: w.nextId++,
        kind: c.kind,
        // Titles are saved game data (decision RB-L3), drawn like the legacy ones.
        title: c.kind === 'dlc' ? `${game.title}: ${dlcName(w.rng.studio)}` : `${game.title} update 1.${n}`,
        genre: game.genre,
        size: game.size,
        model: game.model,
        gameId: c.game,
        work: 0,
        need,
        startedAt: w.tick,
        hype: 0,
        campaigns: [],
      });
    },
  },

  'event.start': {
    check(g, c): Reason | null {
      const w = g.world;
      const E = ST.event;
      const game = w.studio.games.find((x) => x.id === c.game);
      if (!game) return { code: 'noGame' };
      if (effectiveEra(w) < E.tier) return { code: 'eventsLocked', era: E.tier };
      if (game.eventTicks > 0) return { code: 'eventRunning' };
      if (w.tick < game.eventReadyAt) return { code: 'eventCooldown', days: Math.ceil((game.eventReadyAt - w.tick) / DAY) };
      return noCash(g, eventCost(game));
    },
    run(g, c, out) {
      const w = g.world;
      const E = ST.event;
      const game = w.studio.games.find((x) => x.id === c.game);
      if (!game) return; // check found it
      w.cash -= eventCost(game);
      game.eventTicks = E.days * DAY;
      game.eventReadyAt = w.tick + E.cooldownDays * DAY;
      game.events += 1;
      addExp(w, 'events', 1); // teaches the Live-ops Director
      out.push({ t: 'liveEvent.started', game: game.id, title: game.title, genre: game.genre, holiday: holidayAt(w.tick), mult: E.mult, days: E.days });
    },
  },

  'game.retire': {
    check(g, c): Reason | null {
      return g.world.studio.games.some((x) => x.id === c.game) ? null : { code: 'noGame' };
    },
    run(g, c) {
      // Its players go, its clusters and sites are freed, its unfinished content is dropped.
      retireGame(g, c.game);
    },
  },
};
