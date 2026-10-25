// Shell-side context shared by main, input, ui and debug. Not part of the pure core.
import { emptyHistory, type History } from './render/history';
import type { ActionResult } from './actions';
import type { AudioEngine } from './render/audio';
import type { Screen } from './render/screens';
import type { BizModel, EntityKind, GameSize, GameState, Genre, LocationId, PerkId, ToastLevel } from './state';
import type { ChapterId } from './handbook';

export type Overlay = 'none' | 'heat' | 'power';

/** A rebirth cinematic playing over the room (DESIGN §17.3, decision RA1). Times are performance.now() ms. */
export type Cinematic =
  | { kind: 'sale'; start: number; points: number }
  | { kind: 'found'; start: number; company: number; tier: number; skills: number; location: LocationId };
/** v2.0 side-panel tabs (DESIGN §25.9); the selection shows the inspector instead. */
export type Tab = 'studio' | 'gigs' | 'company' | 'network';
/** The Company tab's three views. */
export type CompanyView = 'progress' | 'improve' | 'stats';

export interface Camera {
  /** World-pixel position of the canvas's top-left corner. */
  x: number;
  y: number;
  zoom: number;
}

export interface Toast {
  id: number;
  level: ToastLevel;
  text: string;
  until: number;
  /** v2.0 a moment (DESIGN §25.7): shown as a titled card in the feed. */
  title?: string;
}

export interface UiState {
  camera: Camera;
  canvasW: number;
  canvasH: number;
  hoverTile: { x: number; y: number } | null;
  selectedId: number | null;
  buildKind: EntityKind | null;
  overlay: Overlay;
  tab: Tab;
  lastSpeed: 1 | 2 | 4;
  debugOpen: boolean;
  debugTemps: boolean;
  /** Floating "+$" texts over racks (world tile coords, start time in ms). */
  floaters: { x: number; y: number; text: string; start: number }[];
  /** Income per rack since the last floater flush, and the tick of that flush. */
  pendingIncome: Record<number, number>;
  lastFloatTick: number;
  toasts: Toast[];
  nextToastId: number;
  /** Rack id → time (ms) the failure flash ends. */
  flashes: Record<number, number>;
  /** Contract whose Cancel button is armed (second press confirms). */
  confirmCancelId: number | null;
  /** A rack with servers whose Sell button was pressed once (two-step sell, DESIGN §16.1). */
  confirmSellId: number | null;
  /** Explicit overlay (menu / old-save prompt); game over and win are derived from state. */
  screen: Screen;
  /** v0.7 Handbook (DESIGN §21): the open chapter, and the screen to go back to on close. */
  handbookChapter: ChapterId;
  handbookReturn: Screen;
  /** v2.0: the Company tab's view, the objective card folded or open, the new-game form open. */
  companyView: CompanyView;
  /** v2.0 the stage shows the HQ room or the Network map (DESIGN §25.5). */
  view: 'room' | 'map';
  objectiveOpen: boolean;
  newGameOpen: boolean;
  confirmDeleteSave: boolean;
  /** Main menu "New game" armed: the next press abandons the current company (perks kept). */
  confirmNew: boolean;
  /** Rebirth screen "Sell company" armed: the next press sells. */
  confirmSale: boolean;
  /** Era badge and Company tab glow until this time (ms) after a move. */
  tierGlowUntil: number;
  /** Founder Skill Tree node shown in the detail card (DESIGN §17.2). */
  selectedPerk: PerkId | null;
  /** v0.7: the location picked for the next company on the skill-tree screen. */
  foundLocation: LocationId;
  /** Rebirth cinematic playing, if any (DESIGN §17.3). */
  cinematic: Cinematic | null;
  /** The tree's nodes pop in until this time (ms). */
  treeRevealUntil: number;
  /** The node just bought, for its burst animation. */
  perkBurst: { id: PerkId; at: number; cost: number } | null;
  /** Stats charts (DESIGN §16.2): sampled after every tick, not saved. */
  history: History;
  /** The last state sampled into history (a paused or ended run returns the same object). */
  lastSampled: GameState | null;
  /** v0.9 cable tool (DESIGN §23.1): on, and the node the next cable starts from. */
  cableMode: boolean;
  cableFrom: number | null;
  /** v0.9 Studio tab: the new-game form, and armed two-step buttons (DESIGN §23.2). */
  newGame: { genre: Genre; size: GameSize; model: BizModel };
  confirmCancelProject: number | null;
  confirmRetire: number | null;
}

export type ActHandler = (data: DOMStringMap, el: HTMLElement) => void;

export interface Game {
  state: GameState;
  ui: UiState;
  /** Applies an action result: on success swaps state (and toasts any warning or notice); on failure toasts the reason. */
  dispatch(r: ActionResult): boolean;
  /** Advances the sim n ticks immediately, feeding events to the UI. */
  runTicks(n: number): void;
  toast(level: ToastLevel, text: string): void;
  /** Delegated `data-act` button handlers, registered by ui.ts and debug.ts. */
  acts: Record<string, ActHandler>;
  /** Replaces the whole game (new game / load) and resets the view. */
  reset(state: GameState): void;
  /** Saves now if a game is in progress. */
  saveNow(): void;
  /** True once the player has started or loaded a game this session (gates autosave). */
  sessionActive: boolean;
  /** v0.6 procedural sound (DESIGN §18.4). */
  audio: AudioEngine;
}

export function createUiState(): UiState {
  return {
    camera: { x: 0, y: 0, zoom: 1 },
    canvasW: 0,
    canvasH: 0,
    hoverTile: null,
    selectedId: null,
    buildKind: null,
    overlay: 'none',
    tab: 'studio',
    lastSpeed: 1,
    debugOpen: false,
    debugTemps: false,
    floaters: [],
    pendingIncome: {},
    lastFloatTick: 0,
    toasts: [],
    nextToastId: 1,
    flashes: {},
    confirmCancelId: null,
    confirmSellId: null,
    selectedPerk: null,
    foundLocation: 'hometown',
    cinematic: null,
    treeRevealUntil: 0,
    perkBurst: null,
    history: emptyHistory(),
    lastSampled: null,
    screen: 'menu',
    handbookChapter: 'welcome',
    handbookReturn: null,
    companyView: 'progress',
    view: 'room',
    objectiveOpen: true,
    newGameOpen: false,
    confirmDeleteSave: false,
    confirmNew: false,
    confirmSale: false,
    tierGlowUntil: 0,
    cableMode: false,
    cableFrom: null,
    newGame: { genre: 'puzzle', size: 'small', model: 'f2p' },
    confirmCancelProject: null,
    confirmRetire: null,
  };
}
