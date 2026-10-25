// GameState is plain JSON (no classes, Maps or functions), so saving is just JSON.stringify.
import { BALANCE } from './balance';
import { createRng, rngInt, type RngState } from './rng';
import { firstOffer, generateOffer } from './sim/contracts';
import type { AchievementId } from './sim/achievements';

export type EntityKind = 'rack' | 'shelf' | 'fanWall' | 'boxFan' | 'crac' | 'pdu' | 'ups' | 'substation' | 'chiller' | 'firewall' | 'battery' | 'netSwitch';
export type ServerKind = 'tower' | 'basic' | 'pro' | 'blade';
export type ServerStatus = 'online' | 'tripped' | 'restarting' | 'failed' | 'repairing';
export type EventKind = 'heatwave' | 'flicker' | 'spike';
export type Speed = 0 | 1 | 2 | 4;
/**
 * v0.9 what a rack works on (DESIGN §23.1, §23.4): client contracts, or its cluster's studio task
 * (developing a project, hosting a game). Replaces the v0.3 rack jobs, retired in v0.9 (decision GS5).
 */
export type Role = 'contracts' | 'dev' | 'live';
export const ROLE_IDS: readonly Role[] = ['contracts', 'dev', 'live'];
/** v0.5 server builds (DESIGN §17.1, decision SB1): every server in a rack shares the rack's build. */
export type CpuId = 'standard' | 'highClock' | 'manyCore';
export type MemId = 'standard' | 'highMem';
export type AccelId = 'none' | 'gpu';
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
/** v0.2–v1.0 licences, retired in v2.0 (decision RT1); old saves still carry them until migrateV11. */
export type LicenceId = keyof typeof BALANCE.progression.legacyLicenceTier;
/** v2.0 tech learned from doing (DESIGN §25.2). */
export type TechId = keyof typeof BALANCE.tech;
export const TECH_IDS = Object.keys(BALANCE.tech) as TechId[];
/** v2.0 experience counters that teach tech and meet era goals (DESIGN §25.2). */
export type ExpId =
  | 'overloads'
  | 'hotHours'
  | 'flickers'
  | 'attacks'
  | 'computeHours'
  | 'peakTariffHours'
  | 'batteries'
  | 'peakPlayers'
  | 'playerHours'
  | 'releases'
  | 'fixes'
  | 'events';
export const EXP_IDS: readonly ExpId[] = ['overloads', 'hotHours', 'flickers', 'attacks', 'computeHours', 'peakTariffHours', 'batteries', 'peakPlayers', 'playerHours', 'releases', 'fixes', 'events'];
/** v2.0 Autonomy: what the company optimises for (DESIGN §25.6). */
export type Course = 'grow' | 'craft' | 'community' | 'harvest';
export const COURSE_IDS: readonly Course[] = ['grow', 'craft', 'community', 'harvest'];
/** v2.0 autopilots, learned in the Global era (DESIGN §25.6). */
export type AutopilotId = 'autoOps' | 'autoScale' | 'autoStudio' | 'autoLiveOps';
export const AUTOPILOT_IDS: readonly AutopilotId[] = ['autoOps', 'autoScale', 'autoStudio', 'autoLiveOps'];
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
  /** Racks only: the parts every server in it has (DESIGN §17.1). Missing means DEFAULT_BUILD. */
  build?: ServerBuild;
  /** v0.9 Racks only: a studio task (develop a project or host a game); none means client contracts (DESIGN §23.1). */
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
/** v1.0 the calendar (DESIGN §24.2). */
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASON_IDS: readonly Season[] = ['spring', 'summer', 'autumn', 'winter'];
export type HolidayId = 'summerSale' | 'winterHolidays';
export const HOLIDAY_IDS: readonly HolidayId[] = ['summerSale', 'winterHolidays'];
/** v1.0 marketing campaigns for a game in development (DESIGN §24.1). */
export type CampaignId = 'teaser' | 'trailer' | 'showcase';
export const CAMPAIGN_IDS: readonly CampaignId[] = ['teaser', 'trailer', 'showcase'];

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
  /** v1.0 (DESIGN §24.1): 0–100, built by campaigns, fading while in development. Always 0 for DLC and updates. */
  hype: number;
  /** Campaigns already run for it (each runs once). */
  campaigns: CampaignId[];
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
  /** v1.0 hype at release (DESIGN §24.1): it swells the launch rush. */
  hype: number;
  /** It fell short of what the hype promised. */
  overhyped: boolean;
  /** v1.0 live events (DESIGN §24.2): ticks left of the running one, the tick the next can start, events run. */
  eventTicks: number;
  eventReadyAt: number;
  events: number;
}

/** v1.0 a rival studio's game (DESIGN §24.3): announced, then out and hot for a while. */
export interface RivalGame {
  /** Index into RIVAL_STUDIOS. */
  studio: number;
  title: string;
  genre: Genre;
  quality: number;
  launchesAt: number;
  hotUntil: number;
}

/** v1.0 one year's Game of the Year (DESIGN §24.3). */
export interface Award {
  year: number;
  result: 'won' | 'nominated' | 'lost' | 'none';
  /** Your best release of the year, if any. */
  title?: string;
  quality?: number;
  /** The rivals' best, if any. */
  rivalTitle?: string;
  rivalStudio?: number;
  rivalQuality?: number;
}

/** v2.0 a remote site (DESIGN §25.5): capacity in another location, copying HQ's blueprint. */
export interface Site {
  id: number;
  location: LocationId;
  modules: number;
  /** 1 = new; capacity scales with it; servicing restores it. */
  health: number;
  /** The live game it hosts, or null (idle, or Auto-scaling's to place). */
  host: number | null;
  /** HQ's watts per compute when the site opened: the blueprint. */
  wattsPerCompute: number;
  openedAt: number;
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
  /** v2.0 a tech was learned (DESIGN §25.2). */
  | { type: 'breakthrough'; tech: TechId }
  /** v2.0 a story beat in the era's voice (DESIGN §25.7). */
  | { type: 'moment'; id: string; title: string; text: string }
  | { type: 'gameOver' }
  | { type: 'won' };

export interface GameState {
  saveVersion: 12;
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
  /** fuseTicks: v2.0 Basement only, ticks left before anything restarts after the fuse blew (DESIGN §25.4). */
  power: { draw: number; capacity: number; overloaded: boolean; lastOverloadToastTick: number; fuseTicks: number };
  uptimeHistory: boolean[];
  day: { allServed: boolean; hadContract: boolean };
  incomeHistory: number[];
  events: { nextAt: number; active: ActiveEvent[]; log: LogEntry[] };
  negativeCashTicks: number;
  lastHeatToastTick: number;
  /** v2.0: the era (DESIGN §25.1); the field keeps its v0.2 name. */
  tier: Tier;
  /** v2.0 tech learned (DESIGN §25.2); replaces licences. */
  tech: TechId[];
  /** v2.0 experience counters for this company (DESIGN §25.2). */
  exp: Record<ExpId, number>;
  /** Every key present; 0 = not bought. */
  upgrades: Record<UpgradeId, number>;
  meta: MetaState;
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
    /** v1.0 rival studios (DESIGN §24.3): announced and hot games; nextAt 0 = not scheduled yet. */
    rivals: { nextAt: number; games: RivalGame[] };
    /** v1.0 this year's best releases, yours and the rivals', for the Game Awards. */
    year: { best: { title: string; quality: number } | null; rivalBest: { studio: number; title: string; quality: number } | null };
    /** v1.0 past Game Awards, oldest first. */
    awards: Award[];
  };
  /** v0.6 wear failures on their own RNG stream (DESIGN §18.1); failures counts this company's worn-out failures. */
  wear: { rng: RngState; failures: number; lastToastTick: number };
  /**
   * v2.0 the company (DESIGN §25.3, §25.6): its flagship MMO, its first player, the Course and the
   * autopilots; and the tech Patents carried over that waits for its era (decision TE3).
   */
  company: { flagship: number | null; firstPlayer: string; course: Course | null; courseSetAt: number; autopilots: Record<AutopilotId, boolean>; patents: TechId[] };
  /** v2.0 remote sites (DESIGN §25.5). */
  sites: Site[];
  /** v2.0 moments seen, the pending Founder's Call and the ones answered, on the story's own RNG stream (DESIGN §25.7). */
  story: { moments: string[]; call: { id: string; until: number } | null; calls: string[]; nextCallAt: number; rng: RngState };
  /** Income in the last tick by source, for the UI and the Stats charts. */
  income: { contracts: number; games: number };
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

export function freshIncome(): GameState['income'] {
  return { contracts: 0, games: 0 };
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
    ...freshRivals(),
  };
}

/** v1.0 the rivals, the year's bests and the awards of a new studio (DESIGN §24.3). */
export function freshRivals(): Pick<GameState['studio'], 'rivals' | 'year' | 'awards'> {
  return { rivals: { nextAt: 0, games: [] }, year: { best: null, rivalBest: null }, awards: [] };
}

export function freshExp(): Record<ExpId, number> {
  return zeroes(EXP_IDS);
}

export function freshCompany(): GameState['company'] {
  const autopilots = {} as Record<AutopilotId, boolean>;
  for (const id of AUTOPILOT_IDS) autopilots[id] = false;
  return { flagship: null, firstPlayer: '', course: null, courseSetAt: 0, autopilots, patents: [] };
}

export function freshStory(seed: number): GameState['story'] {
  return { moments: [], call: null, calls: [], nextCallAt: 0, rng: createRng((seed ^ BALANCE.story.rngSalt) >>> 0) };
}

/** Kit techs granted by reaching `tier` (and every era before it). */
export function kitUpTo(tier: Tier): TechId[] {
  return TECH_IDS.filter((id) => BALANCE.tech[id].exp === 'kit' && BALANCE.tech[id].era <= tier);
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
 * and `tech` carried over by Patents (DESIGN §13.5, §25.2). v0.7: the room starts at the location's ambient. v2.0: the
 * starting era's kit is learned.
 */
export function createInitialState(seed: number, meta: MetaState = freshMeta(), tech: TechId[] = [], location: LocationId = 'hometown'): GameState {
  const B = BALANCE;
  const rng = createRng(seed);
  const pk = meta.perks;
  const ambient = B.heat.ambient + B.locations[location].ambientDelta;
  const startTier: Tier = pk.headStart > 0 ? 2 : 1; // Head Start (DESIGN §17.2)
  const era = B.progression.eras[startTier - 1];
  const cols = era.cols + B.perks.prefab.perLevel * pk.prefab; // Prefab Datacenter (DESIGN §17.2)
  const state: GameState = {
    saveVersion: 12,
    tick: 0,
    speed: 0, // §3: start paused
    rng,
    seed,
    location,
    cash: B.start.cash + B.perks.seed.perLevel * pk.seed,
    lifetimeEarnings: 0,
    reputation: Math.min(B.contracts.repMax, B.start.reputation + B.perks.brand.perLevel * pk.brand),
    roomCols: cols,
    roomRows: era.rows,
    expansions: 0,
    entities: [],
    cables: [],
    temps: new Array<number>(cols * era.rows).fill(ambient),
    offers: [],
    offersRefreshAt: B.contracts.refreshEvery,
    contracts: [],
    contractsCompleted: 0,
    power: { draw: 0, capacity: era.mainsW + B.perks.grid.perLevel * pk.grid, overloaded: false, lastOverloadToastTick: -B.power.overloadToastEvery, fuseTicks: 0 },
    uptimeHistory: [],
    day: { allServed: true, hadContract: false },
    incomeHistory: [],
    // §8: the 48–96 tick timer starts at Day 3 (decision E3).
    events: { nextAt: B.events.timerStartsAt + rngInt(rng, B.events.gapMin, B.events.gapMax), active: [], log: [] },
    negativeCashTicks: 0,
    lastHeatToastTick: -B.heat.toastEvery,
    tier: startTier,
    // Patents (TE3): tech from the old company is usable at once if its era is already here, else on arrival.
    tech: [...new Set([...kitUpTo(startTier), ...tech.filter((id) => B.tech[id].era <= startTier)])],
    exp: freshExp(),
    upgrades: freshUpgrades(),
    meta: { ...structuredClone(meta), locations: meta.locations.includes(location) ? [...meta.locations] : [...meta.locations, location] },
    ddos: freshDdos(seed),
    wear: freshWear(seed),
    bank: freshBank(),
    energy: freshEnergy(),
    studio: freshStudio(seed),
    company: { ...freshCompany(), patents: tech.filter((id) => B.tech[id].era > startTier) },
    sites: [],
    story: freshStory(seed),
    income: freshIncome(),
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

export function rackRole(e: Pick<Entity, 'task'>): Role {
  return e.task?.kind ?? 'contracts';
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
