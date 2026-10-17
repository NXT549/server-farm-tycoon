// GameState is plain JSON (no classes, Maps or functions), so saving is just JSON.stringify.
import { BALANCE } from './balance';
import { createRng, rngInt, type RngState } from './rng';
import { firstOffer, generateOffer } from './sim/contracts';

export type EntityKind = 'rack' | 'fanWall' | 'crac' | 'pdu' | 'ups' | 'substation' | 'chiller';
export type ServerKind = 'basic' | 'pro' | 'blade';
export type ServerStatus = 'online' | 'tripped' | 'restarting' | 'failed' | 'repairing';
export type EventKind = 'heatwave' | 'flicker' | 'spike';
export type Speed = 0 | 1 | 2 | 4;

// v0.2 progression (DESIGN §13.6). Upgrades (M10) and meta (M12) are in the v2 shape from the
// start so later milestones need no further save-version bump (decision SV3).
export type Tier = 1 | 2 | 3 | 4 | 5 | 6;
export type LicenceId = keyof typeof BALANCE.progression.licences;
export type UpgradeId = 'psu' | 'aisles' | 'overclock' | 'energy' | 'bulk' | 'oncall' | 'sales' | 'accounts';
export type PerkId = 'seed' | 'grid' | 'brand' | 'investors' | 'fastTrack' | 'bulkDeals' | 'patents' | 'office';
export type TipId = 'progress' | 'upgrades' | 'sell';

/** Anything the player can build or rack: what availability() and licences talk about. */
export type ItemKind = EntityKind | ServerKind;

export const UPGRADE_IDS: readonly UpgradeId[] = ['psu', 'aisles', 'overclock', 'energy', 'bulk', 'oncall', 'sales', 'accounts'];
export const PERK_IDS: readonly PerkId[] = ['seed', 'grid', 'brand', 'investors', 'fastTrack', 'bulkDeals', 'patents', 'office'];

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
}

export interface Server {
  id: number;
  kind: ServerKind;
  status: ServerStatus;
  /** Ticks left while restarting or repairing (DESIGN §4.0). */
  timer: number;
}

export interface Entity {
  id: number;
  kind: EntityKind;
  x: number;
  y: number;
  /** Racks only: always BALANCE.entities.rack.slots long. */
  slots?: (Server | null)[];
}

export interface Contract {
  id: number;
  client: string;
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
  compute: number;
  payPerTick: number;
  duration: number;
}

export interface ActiveEvent {
  kind: 'heatwave';
  ticksLeft: number;
}

export interface LogEntry {
  tick: number;
  text: string;
}

export type ToastLevel = 'info' | 'warn' | 'bad';

export type SimEvent =
  | { type: 'income'; rackId: number; amount: number }
  | { type: 'serverFailed'; rackId: number }
  | { type: 'toast'; level: ToastLevel; text: string }
  | { type: 'tierUp'; tier: Tier }
  | { type: 'gameOver' }
  | { type: 'won' };

export interface GameState {
  saveVersion: 2;
  tick: number;
  speed: Speed;
  rng: RngState;
  seed: number;
  cash: number;
  lifetimeEarnings: number;
  reputation: number;
  roomCols: number;
  roomRows: number;
  expansions: number;
  entities: Entity[];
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
  flags: {
    gameOver: boolean;
    won: boolean;
    keepPlaying: boolean;
    hintsDismissed: boolean;
    /** v0.2 one-line tips the player has closed (DESIGN §13.8); kept across companies. */
    tipsDismissed: TipId[];
    hints: { accepted: boolean; placedServer: boolean; unpaused: boolean };
    /** Debug: Tier 6 rewards and every licence (DESIGN §13.2). */
    unlockAll: boolean;
    /** Between a company sale or bankruptcy and founding the next one (M12). */
    betweenRuns: boolean;
  };
  nextId: number;
}

function zeroes<K extends string>(keys: readonly K[]): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const k of keys) out[k] = 0;
  return out;
}

export function freshUpgrades(): Record<UpgradeId, number> {
  return zeroes(UPGRADE_IDS);
}

export function freshMeta(): MetaState {
  return { runs: 1, founderPoints: 0, perks: zeroes(PERK_IDS), totalLifetime: 0, fastest1MTicks: null, wonEver: false };
}

/**
 * A new company. Start-of-run perks apply here: Seed Funding cash, Brand Recognition reputation,
 * and `licences` carried over by Patents (DESIGN §13.5).
 */
export function createInitialState(seed: number, meta: MetaState = freshMeta(), licences: LicenceId[] = []): GameState {
  const B = BALANCE;
  const rng = createRng(seed);
  const pk = meta.perks;
  const state: GameState = {
    saveVersion: 2,
    tick: 0,
    speed: 0, // §3: start paused
    rng,
    seed,
    cash: B.start.cash + B.perks.seed.perLevel * pk.seed,
    lifetimeEarnings: 0,
    reputation: Math.min(B.contracts.repMax, B.start.reputation + B.perks.brand.perLevel * pk.brand),
    roomCols: B.start.cols,
    roomRows: B.start.rows,
    expansions: 0,
    entities: [],
    temps: new Array<number>(B.start.cols * B.start.rows).fill(B.heat.ambient),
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
    tier: 1,
    licences: [...licences],
    upgrades: freshUpgrades(),
    meta: structuredClone(meta),
    flags: {
      gameOver: false,
      won: false,
      keepPlaying: false,
      hintsDismissed: false,
      tipsDismissed: [],
      hints: { accepted: false, placedServer: false, unpaused: false },
      unlockAll: false,
      betweenRuns: false,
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
