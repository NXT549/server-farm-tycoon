// GameState is plain JSON (no classes, Maps or functions), so saving is just JSON.stringify.
import { BALANCE } from './balance';
import { createRng, rngInt, type RngState } from './rng';
import { firstOffer, generateOffer } from './sim/contracts';

export type EntityKind = 'rack' | 'fanWall' | 'crac' | 'pdu' | 'ups';
export type ServerKind = 'basic' | 'pro';
export type ServerStatus = 'online' | 'tripped' | 'restarting' | 'failed' | 'repairing';
export type EventKind = 'heatwave' | 'flicker' | 'spike';
export type Speed = 0 | 1 | 2 | 4;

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
  | { type: 'unlocked'; what: string }
  | { type: 'gameOver' }
  | { type: 'won' };

export interface GameState {
  saveVersion: 1;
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
  unlocksAnnounced: string[];
  flags: {
    gameOver: boolean;
    won: boolean;
    keepPlaying: boolean;
    hintsDismissed: boolean;
    hints: { accepted: boolean; placedServer: boolean; unpaused: boolean };
    unlockAll: boolean;
  };
  nextId: number;
}

export function createInitialState(seed: number): GameState {
  const B = BALANCE;
  const rng = createRng(seed);
  const state: GameState = {
    saveVersion: 1,
    tick: 0,
    speed: 0, // §3: start paused
    rng,
    seed,
    cash: B.start.cash,
    lifetimeEarnings: 0,
    reputation: B.start.reputation,
    roomCols: B.start.cols,
    roomRows: B.start.rows,
    expansions: 0,
    entities: [],
    temps: new Array<number>(B.start.cols * B.start.rows).fill(B.heat.ambient),
    offers: [],
    offersRefreshAt: B.contracts.refreshEvery,
    contracts: [],
    contractsCompleted: 0,
    power: { draw: 0, capacity: B.start.mainsW, overloaded: false, lastOverloadToastTick: -B.power.overloadToastEvery },
    uptimeHistory: [],
    day: { allServed: true, hadContract: false },
    incomeHistory: [],
    // §8: the 48–96 tick timer starts at Day 3 (decision E3).
    events: { nextAt: B.events.timerStartsAt + rngInt(rng, B.events.gapMin, B.events.gapMax), active: [], log: [] },
    negativeCashTicks: 0,
    lastHeatToastTick: -B.heat.toastEvery,
    unlocksAnnounced: [],
    flags: {
      gameOver: false,
      won: false,
      keepPlaying: false,
      hintsDismissed: false,
      hints: { accepted: false, placedServer: false, unpaused: false },
      unlockAll: false,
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
