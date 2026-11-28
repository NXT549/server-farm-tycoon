// View state (rebuild step 7.3, docs/ARCHITECTURE.md §2.4): what the player is looking at and holding,
// as signals. None of it is saved and none of it is the game: selection, the open tab, the tool in
// hand, the overlay, the screen on top, the camera. The store owns the game; this owns the view.
//
// One `confirm` string replaces the nine "armed" flags of the old UI (confirmCancelId, confirmSellId,
// confirmDeleteSave, confirmNew, confirmSale, confirmCancelProject, confirmRetire, …): a two-step button
// arms by setting it to its own key ('sell:12', 'delete-save'), and anything else disarms it.
import { signal, type Signal } from '@preact/signals';
import type { BizModel, EntityKind, GameSize, Genre, LocationId, PerkId } from '../../content/index';
import type { CapturedError } from '../diag/errors';
import type { SaveRef } from '../persist/store';
import type { FeedItem } from './feed';
import { emptyHistory, type History } from './history';

export type Overlay = 'none' | 'heat' | 'power';
/** The side panel's tabs; a selection shows the inspector instead. */
export type Tab = 'studio' | 'gigs' | 'company' | 'network';
export type CompanyView = 'progress' | 'improve' | 'stats';
/** What the stage shows: the HQ room or the Network map. */
export type StageView = 'room' | 'map';

/** Screens that sit over the game. `null` = none; end screens and the rebirth screen follow the world's status. */
export type Screen = 'menu' | 'oldsave' | 'rebirth' | 'perks' | 'handbook' | 'briefing' | 'slots' | 'error' | null;

/** The tool in hand: nothing, an item to place, or the cable tool (with the node the next cable starts from). */
export type Tool = { kind: 'idle' } | { kind: 'build'; item: EntityKind } | { kind: 'cable'; from: number | null };

/** What the Studio's new-game form has picked. */
export interface NewGamePick {
  genre: Genre;
  size: GameSize;
  model: BizModel;
}

export interface Camera {
  /** World-pixel position of the canvas's top-left corner. */
  x: number;
  y: number;
  zoom: number;
}

export interface Viewport {
  w: number;
  h: number;
}

export type SpeedKey = 1 | 2 | 4;

export interface View {
  selection: Signal<number | null>;
  tab: Signal<Tab>;
  tool: Signal<Tool>;
  overlay: Signal<Overlay>;
  screen: Signal<Screen>;
  stage: Signal<StageView>;
  companyView: Signal<CompanyView>;
  /** The armed two-step button, by key, or null. */
  confirm: Signal<string | null>;
  /** The tile under the pointer, for the placement ghost and the hover card. */
  hover: Signal<{ x: number; y: number } | null>;
  /** The Studio's new-game form: open or folded, and what it has picked. */
  newGameOpen: Signal<boolean>;
  newGame: Signal<NewGamePick>;
  /** Moves every frame while panning, so it is a plain object, not a signal: the canvas reads it each frame. */
  camera: Camera;
  /** The canvas's size in CSS pixels. */
  viewport: Viewport;
  /** The speed Space resumes at. */
  lastSpeed: Signal<SpeedKey>;
  /** The Handbook: open chapter, and the screen to return to on close. */
  handbook: Signal<{ chapter: string; back: Screen }>;
  objectiveOpen: Signal<boolean>;
  /** The one-line alert pill: a failed save, for now. */
  alert: Signal<string | null>;
  /** True while a rebirth cinematic plays: it eats every key but Space, Enter and Esc. */
  cinematic: Signal<boolean>;
  /** Sound muted (M). */
  muted: Signal<boolean>;
  /** What crashed, while the error card is up (screen 'error'). */
  error: Signal<CapturedError | null>;
  /** The notes and moment cards on the stage, newest last. */
  feed: Signal<readonly FeedItem[]>;
  /** The era chip glows for a moment after an era move (BALANCE.ui.tierGlowMs). */
  glow: Signal<boolean>;
  /** The Stats charts and event log, sampled every tick. A plain object: the Stats view reads it on each rev. */
  history: History;
  /** The player has left the boot menu (the legacy sessionActive). */
  started: Signal<boolean>;
  /** Boot loaded a save: the boot menu offers Continue, and New game abandons it. */
  hadSave: Signal<boolean>;
  /** The skill tree's selected node, or null for the first one the player can buy. */
  selectedPerk: Signal<PerkId | null>;
  /** Where the next company is founded. */
  foundLocation: Signal<LocationId>;
  /** The save slot being played: where autosave writes, and the name its saves carry. */
  slot: Signal<{ id: string; name: string }>;
  /** Every save on disk, newest first, as the Saves screen and the menu last read it; null before the first read. */
  saveList: Signal<SaveRef[] | null>;
  /** Why boot could not open the slot's saves, one line each (the unopenable-save screen). */
  bootFailures: Signal<string[]>;
}

export function createView(): View {
  return {
    selection: signal(null),
    tab: signal('studio'),
    tool: signal({ kind: 'idle' }),
    overlay: signal('none'),
    screen: signal(null),
    stage: signal('room'),
    companyView: signal('progress'),
    confirm: signal(null),
    hover: signal(null),
    newGameOpen: signal(false),
    newGame: signal({ genre: 'puzzle', size: 'small', model: 'f2p' }),
    camera: { x: 0, y: 0, zoom: 1 },
    viewport: { w: 960, h: 600 },
    lastSpeed: signal(1),
    handbook: signal({ chapter: 'start', back: null }),
    objectiveOpen: signal(false),
    alert: signal(null),
    cinematic: signal(false),
    muted: signal(false),
    error: signal(null),
    feed: signal([]),
    glow: signal(false),
    history: emptyHistory(),
    started: signal(false),
    hadSave: signal(false),
    selectedPerk: signal(null),
    foundLocation: signal('hometown'),
    slot: signal({ id: MAIN_SLOT, name: DEFAULT_SLOT_NAME }),
    saveList: signal(null),
    bootFailures: signal([]),
  };
}

/** The slot a new profile plays in (and the one the v1.0 save is adopted into). */
export const MAIN_SLOT = 'main';
export const DEFAULT_SLOT_NAME = 'Company';
