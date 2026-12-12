// The World: one company, plain JSON (docs/ARCHITECTURE.md §2.5). No classes, Maps or functions, so a
// save is JSON.stringify. Anything that survives a company lives in Profile; anything that can be
// recomputed lives in Derived and is never saved.
import type {
  ChoreId, ClientType, Course, EntityKind, EraId, ExpId, FinanceId, InfraId, LocationId, QueueId, ScriptId, ServerBuild, ServerKind,
  ServerStatus, StudyId, TechId, UpgradeId,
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

export interface Entity {
  id: number;
  kind: EntityKind;
  x: number;
  y: number;
  /** Racks and shelves only. */
  slots?: (Server | null)[];
  /** Racks only: the parts every server in it has. Missing means DEFAULT_BUILD. */
  build?: ServerBuild;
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
  /**
   * A renewal (V22, DESIGN §28.2.3): a client that ended happy offers to stay, bigger. It keeps its old host when it
   * is accepted, and leaves the board at `until` (a tick count) instead of with the refresh.
   */
  renewal?: { host: number | null; until: number };
}

export interface Contract extends Offer {
  remaining: number;
  satisfaction: number;
  /** Allocation order is oldest first, then id. */
  acceptedAtTick: number;
  /** >0 while a Traffic Spike applies. */
  spikeTicks: number;
  /**
   * Where it runs (V22, DESIGN §28.2.1): a holder's id (served by that holder's cluster), a remote site's id, or null
   * (unhosted: served nothing). Ids are global, so one field names either.
   */
  host: number | null;
  /**
   * Your friend's MMO (DESIGN §28.2.2): no end date and no slot; its compute grows while it is served and shrinks while
   * it lags, and its pay follows its compute. It never cancels.
   */
  anchor?: true;
}

/** A remote site: capacity in another location, copying HQ's blueprint. */
export interface Site {
  id: number;
  location: LocationId;
  modules: number;
  /** 1 = new; capacity scales with it; servicing restores it. */
  health: number;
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

/** One script (V22, DESIGN §28.3). Level 0 is not learned yet; learning gives level 1, switched off. */
export interface ScriptState {
  level: number;
  on: boolean;
  /** The first tick it may run again. */
  nextAt: number;
  /** Jobs it has done, ever: a chore, a module added, a client hosted. */
  jobs: number;
}

/** Scripts and how much of the work they do (V22, DESIGN §28.3, schema 18). */
export interface Automation {
  scripts: Record<ScriptId, ScriptState>;
  /** Today so far: the chore counters as the day began, and the chores each script has done since. */
  day: { start: Record<ChoreId, number>; byScript: Record<ScriptId, number> };
  /** Yesterday, for Hands-off: every chore done, and how many of them scripts did. Null before the first day ends. */
  last: { chores: number; byScripts: number } | null;
  /** The tick the lights went out (every script at its last level, in Autonomy), or null. */
  lightsOutAt: number | null;
}

/** Notices the sim repeats at most every so many ticks: the tick each last fired. */
export type ThrottleId = 'overload' | 'heat' | 'wear';

/** The random streams, each seeded as seed ^ salt, all saved. `staff` draws Research's candidates (M94); V22 retired the studio's. */
export type StreamId = 'main' | 'ddos' | 'wear' | 'story' | 'staff';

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
  /** Ids only increase, across entities, servers, cables, offers and sites. */
  nextId: number;
  power: { draw: number; capacity: number; overloaded: boolean; fuseTicks: number };
  contracts: { offers: Offer[]; refreshAt: number; active: Contract[]; completed: number; day: { allServed: boolean; hadContract: boolean } };
  ddos: { nextAt: number; incoming: DdosIncoming | null; active: DdosActive | null; attacks: number; repelled: number };
  /** stored is Wh pooled over every Battery Bank; `last` describes the last tick for the UI. */
  energy: { stored: number; last: { gridW: number; solarW: number; batteryW: number; priceMult: number; bill: number }; saved: number };
  wear: { failures: number };
  bank: { loan: Loan | null; repaid: number };
  /** patents: tech the Patents perk carried over that waits for its era (decision TE3). */
  progress: { tech: TechId[]; patents: TechId[]; exp: Record<ExpId, number>; upgrades: Record<UpgradeId, number> };
  /** firstPlayer: your friend's handle, whose MMO is the anchor client (V22). */
  company: { firstPlayer: string; course: Course | null; courseSetAt: number };
  sites: Site[];
  research: Research;
  automation: Automation;
  /** Projects on the globe (M96, DESIGN §27.8.4): those built, and the one being built with the hours it has left. */
  infra: { built: InfraId[]; building: { id: InfraId; ticksLeft: number } | null };
  /** answers: Founder's Calls answered, call id → choice, in the order they were answered. */
  story: { moments: string[]; call: { id: string; until: number } | null; answers: Record<string, string>; nextCallAt: number };
  events: { nextAt: number; active: ActiveEvent[] };
  /** income.contracts: what every client paid last tick, the anchor's included. */
  stats: { incomeHistory: number[]; uptimeHistory: boolean[]; income: { contracts: number } };
  /** $1M lifetime reached by this company, and the player chose to keep playing (decision RB-L3). */
  win: { reached: boolean; keepPlaying: boolean };
  throttle: Record<ThrottleId, number>;
  debug: { unlockAll: boolean };
  /** Bumped by ops so Derived knows what to recompute. Never read by game rules, never hashed. */
  rev: { topology: number; layout: number; mods: number };
}
