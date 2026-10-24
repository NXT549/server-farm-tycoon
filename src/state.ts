// GameState is plain JSON (no classes, Maps or functions), so saving is just JSON.stringify.
import { BALANCE } from './balance';
import { createRng, rngInt, type RngState } from './rng';
import { firstOffer, generateOffer } from './sim/contracts';
import type { AchievementId } from './sim/achievements';

export type EntityKind = 'rack' | 'fanWall' | 'crac' | 'pdu' | 'ups' | 'substation' | 'chiller' | 'firewall' | 'battery' | 'netSwitch';
export type ServerKind = 'basic' | 'pro' | 'blade';
export type ServerStatus = 'online' | 'tripped' | 'restarting' | 'failed' | 'repairing';
export type EventKind = 'heatwave' | 'flicker' | 'spike';
export type Speed = 0 | 1 | 2 | 4;
/** v0.3 rack jobs (DESIGN §14.2, §15.1), in tier order. */
export type Job = 'contracts' | 'mining' | 'shield' | 'hosting' | 'botfarm' | 'science' | 'training' | 'trading';
export const JOB_IDS: readonly Job[] = ['contracts', 'mining', 'shield', 'hosting', 'botfarm', 'science', 'training', 'trading'];
/** Jobs that face the internet, so DDoS attacks hit them (DESIGN §15.2). */
export const PUBLIC_JOBS: readonly Job[] = ['contracts', 'hosting', 'trading'];
/** v0.5 server builds (DESIGN §17.1, decision SB1): every server in a rack shares the rack's build. */
export type CpuId = 'standard' | 'highClock' | 'manyCore';
export type MemId = 'standard' | 'highMem';
export type AccelId = 'none' | 'asic' | 'gpu';
export type PsuId = 'standard' | 'titanium';
export interface ServerBuild {
  cpu: CpuId;
  mem: MemId;
  accel: AccelId;
  psu: PsuId;
}
export type PartSlot = keyof ServerBuild;
export const PART_SLOTS: readonly PartSlot[] = ['cpu', 'mem', 'accel', 'psu'];
/** All Standard: the identity build (a missing build means this). */
export const DEFAULT_BUILD: Readonly<ServerBuild> = { cpu: 'standard', mem: 'standard', accel: 'none', psu: 'standard' };
/** v0.3 client types (DESIGN §14.3); everything is 'web' until M16. */
export type ClientType = 'web' | 'streaming' | 'research' | 'fintech';

// v0.2 progression (DESIGN §13.6). Upgrades (M10) and meta (M12) are in the v2 shape from the
// start so later milestones need no further save-version bump (decision SV3).
export type Tier = 1 | 2 | 3 | 4 | 5 | 6;
export type LicenceId = keyof typeof BALANCE.progression.licences;
export type UpgradeId = 'psu' | 'aisles' | 'overclock' | 'energy' | 'bulk' | 'oncall' | 'sales' | 'accounts' | 'filtering' | 'solar';
export type PerkId =
  | 'seed'
  | 'grid'
  | 'brand'
  | 'investors'
  | 'fastTrack'
  | 'bulkDeals'
  | 'patents'
  | 'office'
  // v0.5 Founder Skill Tree (DESIGN §17.2)
  | 'ventureFund'
  | 'goldenParachute'
  | 'greenEnergy'
  | 'prefab'
  | 'siliconPartners'
  | 'coolingResearch'
  | 'slaGrace'
  | 'autoMaint'
  | 'hardened'
  | 'insurance'
  | 'headStart';
/** v0.7 where a company is founded (DESIGN §19.1). */
export type LocationId = 'hometown' | 'nordic' | 'desert' | 'metro';
export const LOCATION_IDS: readonly LocationId[] = ['hometown', 'nordic', 'desert', 'metro'];
export type TipId = 'progress' | 'upgrades' | 'sell' | 'jobs' | 'ddos' | 'wear';

/** Anything the player can build or rack: what availability() and licences talk about. */
export type ItemKind = EntityKind | ServerKind;

export const UPGRADE_IDS: readonly UpgradeId[] = ['psu', 'aisles', 'solar', 'overclock', 'energy', 'bulk', 'oncall', 'sales', 'accounts', 'filtering'];
export const PERK_IDS: readonly PerkId[] = [
  'seed', 'investors', 'bulkDeals', 'ventureFund', 'goldenParachute',
  'grid', 'greenEnergy', 'prefab', 'siliconPartners', 'coolingResearch',
  'brand', 'fastTrack', 'office', 'patents', 'slaGrace',
  'autoMaint', 'hardened', 'insurance', 'headStart',
];

/** Survives rebirth (M12). */
export interface MetaState {
  /** 1 on a fresh profile. */
  runs: number;
  /** Unspent Founder Points. */
  founderPoints: number;
  /** Every key present; 0 = not bought. */
  perks: Record<PerkId, number>;
  /** Earnings of finished runs (the UI adds the current run on top). */
  totalLifetime: number;
  fastest1MTicks: number | null;
  wonEver: boolean;
  /** v0.4 achievements unlocked on this profile (DESIGN §16.3). */
  achievements: AchievementId[];
  /** v0.6 servers serviced on this profile (Well Oiled achievement, DESIGN §18.4). */
  serviced: number;
  /** v0.7 locations this profile has founded a company in (DESIGN §19.1). */
  locations: LocationId[];
}

export interface Server {
  id: number;
  kind: ServerKind;
  status: ServerStatus;
  /** Ticks left while restarting or repairing (DESIGN §4.0). */
  timer: number;
  /** v0.6 wear, 0 = new … 1 = worn out (DESIGN §18.1). Reset by servicing or a repair. */
  wear: number;
}

export interface Entity {
  id: number;
  kind: EntityKind;
  x: number;
  y: number;
  /** Racks only: 4, 8 or 12 long (rack size, DESIGN §14.1). */
  slots?: (Server | null)[];
  /** Racks only: what its compute is used for (DESIGN §14.2). Missing means 'contracts'. */
  job?: Job;
  /** Racks only: the parts every server in it has (DESIGN §17.1). Missing means DEFAULT_BUILD. */
  build?: ServerBuild;
  /** v0.9 Racks only: a studio task (develop a project or host a game) replaces the rack's job (DESIGN §23.1). */
  task?: Task;
}

/** v0.9 Game Studio (DESIGN §23.2). */
export type Genre = 'puzzle' | 'platformer' | 'racing' | 'shooter' | 'rpg' | 'battleRoyale' | 'mmo';
export const GENRE_IDS: readonly Genre[] = ['puzzle', 'platformer', 'racing', 'shooter', 'rpg', 'battleRoyale', 'mmo'];
export type GameSize = 'small' | 'medium' | 'large' | 'huge';
export const SIZE_IDS: readonly GameSize[] = ['small', 'medium', 'large', 'huge'];
export type BizModel = 'premium' | 'f2p';
export const MODEL_IDS: readonly BizModel[] = ['premium', 'f2p'];
export type ProjectKind = 'game' | 'dlc' | 'update';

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
}

/** A released game (DESIGN §23.3). */
export interface LiveGame {
  id: number;
  title: string;
  genre: Genre;
  size: GameSize;
  model: BizModel;
  /** Rolled at release, 0–100. */
  quality: number;
  /** What players think now, 0–100 (stars = /20). */
  sentiment: number;
  players: number;
  peak: number;
  /** 1 at release, fades toward a floor; content brings it back. */
  freshness: number;
  launchedAt: number;
  /** Ticks left of the launch-day rush. */
  launchTicks: number;
  /** Ticks left of a viral moment. */
  viralTicks: number;
  revenue: number;
  lastRevenue: number;
  /** Share of demand served last tick (1 = smooth, 0 = offline). */
  served: number;
  dlcs: number;
  updates: number;
  sequelOf?: number;
}

/** A retired game, kept for the studio's history. */
export interface PastGame {
  id: number;
  title: string;
  genre: Genre;
  quality: number;
  peak: number;
  revenue: number;
}

/** v0.9 what a dev or live cluster works on: a project id or a game id (DESIGN §23.1). */
export interface Task {
  kind: 'dev' | 'live';
  id: number;
}

/** v0.9 an under-floor network cable between two nodes (racks or Network Switches). */
export interface Cable {
  id: number;
  a: number;
  b: number;
}

export interface Contract {
  id: number;
  client: string;
  type: ClientType;
  compute: number;
  payPerTick: number;
  duration: number;
  remaining: number;
  satisfaction: number;
  /** Allocation order is oldest first, then id. */
  acceptedAtTick: number;
  /** >0 while a Traffic Spike applies. */
  spikeTicks: number;
}

export interface Offer {
  id: number;
  client: string;
  type: ClientType;
  compute: number;
  payPerTick: number;
  duration: number;
}

/** A DDoS attack announced by threat intel, starting at `startsAt` (DESIGN §15.2). */
export interface DdosIncoming {
  strength: number;
  startsAt: number;
}

export interface DdosActive {
  strength: number;
  ticksLeft: number;
  /** Some attack traffic got through at least once. */
  leaked: boolean;
  /** Largest share of public compute knocked out in one tick (0–1). */
  worst: number;
}

export interface ActiveEvent {
  kind: 'heatwave';
  ticksLeft: number;
}

/** v0.7 a bank loan being repaid out of earnings (DESIGN §19.2, BK2). */
export interface Loan {
  /** Cash received. */
  amount: number;
  /** Still to repay. */
  owed: number;
}

export interface LogEntry {
  tick: number;
  text: string;
}

export type ToastLevel = 'info' | 'warn' | 'bad';

export type SimEvent =
  | { type: 'income'; rackId: number; amount: number }
  | { type: 'serverFailed'; rackId: number }
  /** A server's wear crossed BALANCE.wear.failFrom (DESIGN §18.1). */
  | { type: 'serverWorn'; rackId: number }
  | { type: 'toast'; level: ToastLevel; text: string }
  | { type: 'tierUp'; tier: Tier }
  | { type: 'gameOver' }
  | { type: 'won' };

export interface GameState {
  saveVersion: 9;
  tick: number;
  speed: Speed;
  rng: RngState;
  seed: number;
  /** v0.7: where this company is (DESIGN §19.1). */
  location: LocationId;
  cash: number;
  lifetimeEarnings: number;
  reputation: number;
  roomCols: number;
  roomRows: number;
  expansions: number;
  entities: Entity[];
  /** v0.9 network cables (DESIGN §23.1); clusters are derived from them. */
  cables: Cable[];
  /** Row-major roomCols × roomRows, one per floor tile. */
  temps: number[];
  offers: Offer[];
  offersRefreshAt: number;
  contracts: Contract[];
  contractsCompleted: number;
  power: { draw: number; capacity: number; overloaded: boolean; lastOverloadToastTick: number };
  uptimeHistory: boolean[];
  day: { allServed: boolean; hadContract: boolean };
  incomeHistory: number[];
  events: { nextAt: number; active: ActiveEvent[]; log: LogEntry[] };
  negativeCashTicks: number;
  lastHeatToastTick: number;
  tier: Tier;
  licences: LicenceId[];
  /** Every key present; 0 = not bought. */
  upgrades: Record<UpgradeId, number>;
  meta: MetaState;
  /** Crypto price walk on its own RNG stream (DESIGN §14.2). */
  market: { price: number; history: number[]; rng: RngState };
  hosting: { users: number };
  botfarm: { suspicion: number; raids: number };
  /** AI Training: the current run's progress in compute-hours (DESIGN §15.1). */
  training: { progress: number; target: number; checkpoint: number; runs: number; lastCompute: number };
  /** HFT Trading: ticks of unbroken uptime. */
  trading: { streak: number };
  /** DDoS attacks on their own RNG stream (DESIGN §15.2). nextAt 0 = not scheduled yet. */
  ddos: { nextAt: number; incoming: DdosIncoming | null; active: DdosActive | null; attacks: number; repelled: number; rng: RngState };
  /** v0.7 bank loan (DESIGN §19.2): null when none. repaid counts this company's loans paid off. */
  bank: { loan: Loan | null; repaid: number };
  /**
   * v0.8 energy (DESIGN §22): stored is Wh pooled over every Battery Bank. The rest describes the last
   * tick for the UI: W bought from the grid, W from solar, W the batteries gave (+) or took (−), the
   * price multiplier, the bill in $, and saved = $ this company saved against paying the tariff for its whole draw.
   */
  energy: { stored: number; gridW: number; solarW: number; batteryW: number; priceMult: number; lastBill: number; saved: number };
  /** v0.9 Game Studio (DESIGN §23.2): projects in development, live and retired games, fans, the trend. */
  studio: {
    projects: Project[];
    games: LiveGame[];
    past: PastGame[];
    fans: number;
    trend: Genre;
    /** Tick count at which the trend changes (same convention as offersRefreshAt). */
    trendUntil: number;
    /** Releases per genre: experience that raises quality. */
    xp: Record<Genre, number>;
    /** Games, DLCs and updates shipped by this company. */
    releases: number;
    rng: RngState;
  };
  /** v0.6 wear failures on their own RNG stream (DESIGN §18.1); failures counts this company's worn-out failures. */
  wear: { rng: RngState; failures: number; lastToastTick: number };
  /** Income per job in the last tick, for the UI. */
  jobIncome: Record<Job, number>;
  flags: {
    gameOver: boolean;
    won: boolean;
    keepPlaying: boolean;
    hintsDismissed: boolean;
    /** v0.2 one-line tips the player has closed (DESIGN §13.8); kept across companies. No longer shown since M37 (feature guides replace tips); kept for old saves. */
    tipsDismissed: TipId[];
    hints: { accepted: boolean; placedServer: boolean; unpaused: boolean };
    /** Debug: Tier 6 rewards and every licence (DESIGN §13.2). */
    unlockAll: boolean;
    /** Between a company sale or bankruptcy and founding the next one (M12). */
    betweenRuns: boolean;
    /** First-run tutorial step (DESIGN §20); null = finished, skipped, or a save from before M35. */
    tutorialStep: number | null;
    /** Feature guides already shown (DESIGN §21.2); kept across companies. Ids from tutorial.ts GuideId. */
    guidesSeen: string[];
    /** The player turned feature guides off (☰ Menu). */
    guidesOff: boolean;
  };
  nextId: number;
}

function zeroes<K extends string>(keys: readonly K[]): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const k of keys) out[k] = 0;
  return out;
}

export function freshJobIncome(): Record<Job, number> {
  return zeroes(JOB_IDS);
}

export function freshMarket(seed: number): GameState['market'] {
  const M = BALANCE.mining;
  return { price: M.start, history: [], rng: createRng((seed ^ M.rngSalt) >>> 0) };
}

export function freshTraining(): GameState['training'] {
  return { progress: 0, target: BALANCE.training.runBase, checkpoint: 0, runs: 0, lastCompute: 0 };
}

export function freshDdos(seed: number): GameState['ddos'] {
  return { nextAt: 0, incoming: null, active: null, attacks: 0, repelled: 0, rng: createRng((seed ^ BALANCE.ddos.rngSalt) >>> 0) };
}

export function freshWear(seed: number): GameState['wear'] {
  return { rng: createRng((seed ^ BALANCE.wear.rngSalt) >>> 0), failures: 0, lastToastTick: -BALANCE.wear.toastEvery };
}

export function freshEnergy(): GameState['energy'] {
  return { stored: 0, gridW: 0, solarW: 0, batteryW: 0, priceMult: 1, lastBill: 0, saved: 0 };
}

export function freshStudio(seed: number): GameState['studio'] {
  return {
    projects: [],
    games: [],
    past: [],
    fans: 0,
    trend: 'puzzle',
    trendUntil: BALANCE.studio.trendDays * BALANCE.time.ticksPerDay,
    xp: zeroes(GENRE_IDS),
    releases: 0,
    rng: createRng((seed ^ BALANCE.studio.rngSalt) >>> 0),
  };
}

export function freshBank(): GameState['bank'] {
  return { loan: null, repaid: 0 };
}

export function freshUpgrades(): Record<UpgradeId, number> {
  return zeroes(UPGRADE_IDS);
}

export function freshPerks(): Record<PerkId, number> {
  return zeroes(PERK_IDS);
}

export function freshMeta(): MetaState {
  return { runs: 1, founderPoints: 0, perks: zeroes(PERK_IDS), totalLifetime: 0, fastest1MTicks: null, wonEver: false, achievements: [], serviced: 0, locations: [] };
}

/**
 * A new company. Start-of-run perks apply here: Seed Funding cash, Brand Recognition reputation,
 * and `licences` carried over by Patents (DESIGN §13.5). v0.7: the room starts at the location's ambient.
 */
export function createInitialState(seed: number, meta: MetaState = freshMeta(), licences: LicenceId[] = [], location: LocationId = 'hometown'): GameState {
  const B = BALANCE;
  const rng = createRng(seed);
  const pk = meta.perks;
  const ambient = B.heat.ambient + B.locations[location].ambientDelta;
  const state: GameState = {
    saveVersion: 9,
    tick: 0,
    speed: 0, // §3: start paused
    rng,
    seed,
    location,
    cash: B.start.cash + B.perks.seed.perLevel * pk.seed,
    lifetimeEarnings: 0,
    reputation: Math.min(B.contracts.repMax, B.start.reputation + B.perks.brand.perLevel * pk.brand),
    roomCols: B.start.cols + B.perks.prefab.perLevel * pk.prefab, // Prefab Datacenter (DESIGN §17.2)
    roomRows: B.start.rows,
    expansions: 0,
    entities: [],
    cables: [],
    temps: new Array<number>((B.start.cols + B.perks.prefab.perLevel * pk.prefab) * B.start.rows).fill(ambient),
    offers: [],
    offersRefreshAt: B.contracts.refreshEvery,
    contracts: [],
    contractsCompleted: 0,
    power: { draw: 0, capacity: B.start.mainsW + B.perks.grid.perLevel * pk.grid, overloaded: false, lastOverloadToastTick: -B.power.overloadToastEvery },
    uptimeHistory: [],
    day: { allServed: true, hadContract: false },
    incomeHistory: [],
    // §8: the 48–96 tick timer starts at Day 3 (decision E3).
    events: { nextAt: B.events.timerStartsAt + rngInt(rng, B.events.gapMin, B.events.gapMax), active: [], log: [] },
    negativeCashTicks: 0,
    lastHeatToastTick: -B.heat.toastEvery,
    tier: pk.headStart > 0 ? 2 : 1, // Head Start (DESIGN §17.2)
    licences: [...licences],
    upgrades: freshUpgrades(),
    meta: { ...structuredClone(meta), locations: meta.locations.includes(location) ? [...meta.locations] : [...meta.locations, location] },
    market: freshMarket(seed),
    hosting: { users: 0 },
    botfarm: { suspicion: 0, raids: 0 },
    training: freshTraining(),
    trading: { streak: 0 },
    ddos: freshDdos(seed),
    wear: freshWear(seed),
    bank: freshBank(),
    energy: freshEnergy(),
    studio: freshStudio(seed),
    jobIncome: freshJobIncome(),
    flags: {
      gameOver: false,
      won: false,
      keepPlaying: false,
      hintsDismissed: false,
      tipsDismissed: [],
      hints: { accepted: false, placedServer: false, unpaused: false },
      unlockAll: false,
      betweenRuns: false,
      tutorialStep: 0, // a brand-new profile starts the tutorial; new companies copy the old flag
      guidesSeen: [],
      guidesOff: false,
    },
    nextId: 1,
  };
  // §7: the first offer is guaranteed; the other two are generated (decision C3).
  state.offers = [firstOffer(state), generateOffer(state), generateOffer(state)];
  return state;
}

// ---- Read-only helpers (safe on frozen state) ----

export function inRoom(s: GameState, x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < s.roomCols && y < s.roomRows;
}

export function tileIndex(s: GameState, x: number, y: number): number {
  return y * s.roomCols + x;
}

export function entityAt(s: GameState, x: number, y: number): Entity | undefined {
  return s.entities.find((e) => e.x === x && e.y === y);
}

export function findEntity(s: GameState, id: number): Entity | undefined {
  return s.entities.find((e) => e.id === id);
}

export interface PlacedServer {
  server: Server;
  rack: Entity;
  slot: number;
}

export function hasUps(s: GameState): boolean {
  return s.entities.some((e) => e.kind === 'ups');
}

export function rackJob(e: Entity): Job {
  return e.job ?? 'contracts';
}

export function rackBuild(e: Pick<Entity, 'build'>): ServerBuild {
  return e.build ?? DEFAULT_BUILD;
}

export function allServers(s: GameState): PlacedServer[] {
  const out: PlacedServer[] = [];
  for (const rack of s.entities) {
    if (!rack.slots) continue;
    rack.slots.forEach((server, slot) => {
      if (server) out.push({ server, rack, slot });
    });
  }
  return out;
}
