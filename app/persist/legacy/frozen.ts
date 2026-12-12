// The game studio's shapes and ids as the v1.0–v3.0 builds saved them, frozen here when V22 retired the studio
// (DESIGN §28, decision V22) so old saves can still be read: the v1–v12 legacy chain (v1-v12.ts) builds a v12 state
// with them, fromLegacy turns it into a schema-16 payload, and the 16 → 17 migration (app/persist/migrate.ts) turns
// that into today's World. Nothing outside app/persist may import this file.
import type { Contract, Entity, Site } from '../../../core/types/index';

/** The game studio's genres, sizes, business models, project kinds and campaigns (v0.9–v3.0). */
export const GENRE_IDS = ['puzzle', 'platformer', 'racing', 'shooter', 'rpg', 'battleRoyale', 'mmo'] as const;
export type Genre = (typeof GENRE_IDS)[number];
export const SIZE_IDS = ['small', 'medium', 'large', 'huge'] as const;
export type GameSize = (typeof SIZE_IDS)[number];
export const MODEL_IDS = ['premium', 'f2p'] as const;
export type BizModel = (typeof MODEL_IDS)[number];
export const PROJECT_KINDS = ['game', 'dlc', 'update'] as const;
export type ProjectKind = (typeof PROJECT_KINDS)[number];
export const CAMPAIGN_IDS = ['teaser', 'trailer', 'showcase'] as const;
export type CampaignId = (typeof CAMPAIGN_IDS)[number];

/** The experience counters, autopilots and Course ids a schema-16 (or v12) save holds. */
export const EXP_IDS_16 = ['overloads', 'hotHours', 'flickers', 'attacks', 'computeHours', 'peakTariffHours', 'batteries', 'peakPlayers', 'playerHours', 'releases', 'fixes', 'events'] as const;
export type ExpId16 = (typeof EXP_IDS_16)[number];
export const AUTOPILOT_IDS_16 = ['autoOps', 'autoScale', 'autoStudio', 'autoLiveOps'] as const;
export type AutopilotId16 = (typeof AUTOPILOT_IDS_16)[number];
export const COURSE_IDS_16 = ['grow', 'craft', 'community', 'harvest'] as const;
export type Course16 = (typeof COURSE_IDS_16)[number];
/** The tutorial's steps before V22: a legacy save stores the step's index into this list. */
export const TUTORIAL_STEPS_16 = ['welcome', 'pickShelf', 'placeShelf', 'addTower', 'buildMmo', 'unpause', 'launch', 'players', 'fuse', 'progress', 'done'] as const;

/** The studio's own random stream and the trend's length, as BALANCE.studio had them. */
export const STUDIO_RNG_SALT = 0x57d1;
export const STUDIO_TREND_DAYS = 5;

/** What a dev or live cluster works on: a project id or a game id. */
export interface Task {
  kind: 'dev' | 'live';
  id: number;
}
/** Something the studio is building: a new game, or a DLC or update for a live one. */
export interface Project {
  id: number;
  kind: ProjectKind;
  title: string;
  genre: Genre;
  size: GameSize;
  model: BizModel;
  /** DLC and updates: the live game they're for. */
  gameId?: number;
  /** A sequel: the game it follows. */
  sequelOf?: number;
  /** Compute-hours done, and needed for 100%. */
  work: number;
  need: number;
  startedAt: number;
  /** 0–100, built by campaigns, fading while in development. Always 0 for DLC and updates. */
  hype: number;
  campaigns: CampaignId[];
}
export interface LiveGame {
  id: number;
  title: string;
  genre: Genre;
  size: GameSize;
  model: BizModel;
  /** Rolled at release, 0–100. */
  quality: number;
  /** What players think now, 0–100. */
  sentiment: number;
  players: number;
  peak: number;
  /** 1 at release, fades toward a floor; content brings it back. */
  freshness: number;
  launchedAt: number;
  launchTicks: number;
  viralTicks: number;
  revenue: number;
  lastRevenue: number;
  /** Share of demand served last tick (1 = smooth, 0 = offline). */
  served: number;
  dlcs: number;
  updates: number;
  sequelOf?: number;
  hype: number;
  overhyped: boolean;
  eventTicks: number;
  eventReadyAt: number;
  events: number;
}
export interface RivalGame {
  /** Index into the rival studio list. */
  studio: number;
  title: string;
  genre: Genre;
  quality: number;
  launchesAt: number;
  hotUntil: number;
}
export interface Award {
  year: number;
  result: 'won' | 'nominated' | 'lost' | 'none';
  title?: string;
  quality?: number;
  rivalTitle?: string;
  rivalStudio?: number;
  rivalQuality?: number;
}
export interface PastGame {
  id: number;
  title: string;
  genre: Genre;
  quality: number;
  peak: number;
  revenue: number;
}
export interface Studio {
  projects: Project[];
  games: LiveGame[];
  past: PastGame[];
  fans: number;
  trend: Genre;
  /** Tick count at which the trend changes. */
  trendUntil: number;
  /** Releases per genre. */
  xp: Record<Genre, number>;
  /** Games, DLCs and updates shipped by this company. */
  releases: number;
  rivals: { nextAt: number; games: RivalGame[] };
  year: { best: { title: string; quality: number } | null; rivalBest: { studio: number; title: string; quality: number } | null };
  awards: Award[];
}

/** A holder as v12 and schema 16 saved it: a rack could be on a studio task. */
export type LegacyEntity = Entity & { task?: Task };
/** A contract before V22: no host (every rack without a task served the pool). */
export type LegacyContract = Omit<Contract, 'host' | 'anchor'>;
/** A remote site before V22: it hosted a live game. */
export type LegacySite = Site & { host: number | null };
