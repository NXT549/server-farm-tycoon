// The World: one company, plain JSON (docs/ARCHITECTURE.md §2.5). No classes, Maps or functions, so a
// save is JSON.stringify. Anything that survives a company lives in Profile; anything that can be
// recomputed lives in Derived and is never saved.
import type {
  AutopilotId, BizModel, CampaignId, ClientType, Course, EntityKind, EraId, ExpId, FinanceId, GameSize, Genre, InfraId, LocationId,
  ProjectKind, QueueId, ServerBuild, ServerKind, ServerStatus, StudyId, TechId, UpgradeId,
} from '../../content/index';
import type { RngState } from '../rng';

export type Speed = 0 | 1 | 2 | 4;

export interface Server {
  id: number;
  kind: ServerKind;
  status: ServerStatus;
  /** Ticks left while restarting or repairing. */
  timer: number;
  /** 0 = new … 1 = worn out. Reset by servicing or a repair. */
  wear: number;
}

/** What a dev or live cluster works on: a project id or a game id. */
export interface Task {
  kind: 'dev' | 'live';
  id: number;
}

export interface Entity {
  id: number;
  kind: EntityKind;
  x: number;
  y: number;
  /** Racks and shelves only. */
  slots?: (Server | null)[];
  /** Racks only: the parts every server in it has. Missing means DEFAULT_BUILD. */
  build?: ServerBuild;
  /** Racks only: a studio task; none means client contracts. */
  task?: Task;
  /** Racks and shelves: a tune-up's compute bonus and the hours it has left (M95, DESIGN §27.8.3). */
  tuned?: { ticks: number; bonus: number };
}

/** An under-floor network cable between two nodes (racks, shelves or Network Switches). */
export interface Cable {
  id: number;
  a: number;
  b: number;
}

export interface Offer {
  id: number;
  client: string;
  type: ClientType;
  compute: number;
  payPerTick: number;
  duration: number;
}

export interface Contract extends Offer {
  remaining: number;
  satisfaction: number;
  /** Allocation order is oldest first, then id. */
  acceptedAtTick: number;
  /** >0 while a Traffic Spike applies. */
  spikeTicks: number;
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

/** A remote site: capacity in another location, copying HQ's blueprint. */
export interface Site {
  id: number;
  location: LocationId;
  modules: number;
  /** 1 = new; capacity scales with it; servicing restores it. */
  health: number;
  /** The live game it hosts, or null. */
  host: number | null;
  /** HQ's watts per compute when the site opened. */
  wattsPerCompute: number;
  openedAt: number;
}

export interface DdosIncoming {
  strength: number;
  startsAt: number;
}

export interface DdosActive {
  strength: number;
  ticksLeft: number;
  leaked: boolean;
  /** Largest share of public compute knocked out in one tick (0–1). */
  worst: number;
}

export interface ActiveEvent {
  kind: 'heatwave';
  ticksLeft: number;
}

export interface Loan {
  amount: number;
  owed: number;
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

/** Someone on the board you could hire (DESIGN §27.8.2). The id comes from nextId and stays theirs once hired. */
export interface Candidate {
  id: number;
  name: string;
  /** 1–3: research-hours an hour, before an all-nighter. */
  skill: number;
  /** $ an hour, charged with the running costs. */
  salary: number;
}

/** A researcher you employ: a candidate you hired, and the queue they work on. */
export interface Researcher extends Candidate {
  queue: QueueId;
  hiredAt: number;
}

/** Research (V21, DESIGN §27.8.2): you and your staff put research-hours into three queues. */
export interface Research {
  /** The queue you, the founder, work on (at skill 1, from the Basement). */
  you: QueueId;
  staff: Researcher[];
  /** The board, drawn again every day once you can hire. */
  candidates: Candidate[];
  refreshAt: number;
  /** What each queue works on, first unfinished first; an empty list is the queue's idle path. */
  queues: Record<QueueId, StudyId[]>;
  /** Research-hours put into each tech and finance study. */
  study: Record<StudyId, number>;
  /** Finance studies learned, in the order they were. */
  finance: FinanceId[];
  /** Hours left of the all-nighter running (0: none). */
  boostTicks: number;
  /** The first tick the next all-nighter can start. */
  boostReadyAt: number;
}

/** Notices the sim repeats at most every so many ticks: the tick each last fired. */
export type ThrottleId = 'overload' | 'heat' | 'wear';

/** The random streams, each seeded as seed ^ salt, all saved. `staff` draws Research's candidates (M94). */
export type StreamId = 'main' | 'ddos' | 'wear' | 'studio' | 'story' | 'staff';

export interface World {
  seed: number;
  tick: number;
  speed: Speed;
  /** 'bankrupt' and 'sold' companies never tick again; the profile lives on. */
  status: 'running' | 'bankrupt' | 'sold';
  rng: Record<StreamId, RngState>;
  location: LocationId;
  era: EraId;
  cash: number;
  lifetimeEarnings: number;
  reputation: number;
  negativeCashTicks: number;
  /** temps is row-major, cols × rows, one per floor tile. */
  room: { cols: number; rows: number; expansions: number; temps: number[] };
  /** Keyed by id. Iterate in ascending id (Object.values does; "newest first" = highest id). */
  entities: Record<number, Entity>;
  cables: Record<number, Cable>;
  /** Ids only increase, across entities, servers, cables, offers, projects and sites. */
  nextId: number;
  power: { draw: number; capacity: number; overloaded: boolean; fuseTicks: number };
  contracts: { offers: Offer[]; refreshAt: number; active: Contract[]; completed: number; day: { allServed: boolean; hadContract: boolean } };
  studio: Studio;
  ddos: { nextAt: number; incoming: DdosIncoming | null; active: DdosActive | null; attacks: number; repelled: number };
  /** stored is Wh pooled over every Battery Bank; `last` describes the last tick for the UI. */
  energy: { stored: number; last: { gridW: number; solarW: number; batteryW: number; priceMult: number; bill: number }; saved: number };
  wear: { failures: number };
  bank: { loan: Loan | null; repaid: number };
  /** patents: tech the Patents perk carried over that waits for its era (decision TE3). */
  progress: { tech: TechId[]; patents: TechId[]; exp: Record<ExpId, number>; upgrades: Record<UpgradeId, number> };
  company: { flagship: number | null; firstPlayer: string; course: Course | null; courseSetAt: number; autopilots: Record<AutopilotId, boolean> };
  sites: Site[];
  research: Research;
  /** Projects on the globe (M96, DESIGN §27.8.4): those built, and the one being built with the hours it has left. */
  infra: { built: InfraId[]; building: { id: InfraId; ticksLeft: number } | null };
  /** answers: Founder's Calls answered, call id → choice, in the order they were answered. */
  story: { moments: string[]; call: { id: string; until: number } | null; answers: Record<string, string>; nextCallAt: number };
  events: { nextAt: number; active: ActiveEvent[] };
  stats: { incomeHistory: number[]; uptimeHistory: boolean[]; income: { contracts: number; games: number } };
  /** $1M lifetime reached by this company, and the player chose to keep playing (decision RB-L3). */
  win: { reached: boolean; keepPlaying: boolean };
  throttle: Record<ThrottleId, number>;
  debug: { unlockAll: boolean };
  /** Bumped by ops so Derived knows what to recompute. Never read by game rules, never hashed. */
  rev: { topology: number; layout: number; mods: number };
}
