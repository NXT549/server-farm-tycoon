// View state (rebuild step 7.3, docs/ARCHITECTURE.md §2.4): what the player is looking at and holding,
// as signals. None of it is saved and none of it is the game: selection, the open tab, the tool in
// hand, the overlay, the screen on top, the camera. The store owns the game; this owns the view.
//
// One `confirm` string replaces the nine "armed" flags of the old UI (confirmCancelId, confirmSellId,
// confirmDeleteSave, confirmNew, confirmSale, confirmCancelProject, confirmRetire, …): a two-step button
// arms by setting it to its own key ('sell:12', 'delete-save'), and anything else disarms it.
import { signal, type Signal } from '@preact/signals';
import { BALANCE, type BizModel, type EntityKind, type GameSize, type Genre, type LocationId, type PartSlot, type PerkId, type QueueId, type ServerKind } from '../../content/index';
import type { CapturedError } from '../diag/errors';
import type { SaveRef } from '../persist/store';
import type { LogLine, MomentPop } from './log';
import { defaultSettings, type Settings } from './settings';
import { emptyHistory, type History } from './history';

export type Overlay = 'none' | 'heat' | 'power';
/** The programs the taskbar switches between in the main window (DESIGN §27.4, decision RB-L7). */
export type ProgramId = 'dashboard' | 'room' | 'studio' | 'clients' | 'research' | 'tuneup' | 'network' | 'upgrades' | 'bank' | 'reports';
/** The fixed tiling's caption-button state: which window is maximised, which are minimised to the taskbar. */
export interface Layout {
  max: 'main' | 'hq' | null;
  mainMin: boolean;
  statsMin: boolean;
  hqMin: boolean;
}
/** The HQ window's tabs: the Log console, or a live view of the room. */
export type HqTab = 'log' | 'room';
/** Which kinds of line the Log shows. */
export interface LogShow {
  sys: boolean;
  story: boolean;
  you: boolean;
  /** The living Log's people (M97). */
  people: boolean;
}
/** The Selected column's property sheet tabs (DESIGN §27.4). */
export type PropTab = 'general' | 'servers' | 'parts';
/** The Studio's tabs; null opens where the action is. */
export type StudioTab = 'dev' | 'live' | 'market' | 'history';
/** The Reports program's tabs. */
export type ReportsTab = 'overview' | 'charts' | 'records' | 'timeline' | 'defence' | 'achievements';
/** The Network program's tabs; null opens on the sites once there is one. */
export type NetworkTab = 'sites' | 'open' | 'projects';
/** What the Upgrade Impact box is asked about (DESIGN §27.8.1): a part in one of the four slots, or one more server. */
export type ImpactChoice = { k: 'part'; slot: PartSlot; id: string } | { k: 'server'; kind: ServerKind };
/** The New game dialog's "Build on": a cluster id, 'none' (assign later), or null (the biggest free cluster). */
export type BuildOn = number | 'none' | null;

/** What the stage shows: the HQ room or the Network map. */
export type StageView = 'room' | 'map';

/** Screens that sit over the game. `null` = none; end screens and the rebirth screen follow the world's status. */
export type Screen = 'menu' | 'oldsave' | 'rebirth' | 'perks' | 'handbook' | 'briefing' | 'slots' | 'settings' | 'error' | null;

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
  /** The program in the main window. */
  program: Signal<ProgramId>;
  layout: Signal<Layout>;
  startOpen: Signal<boolean>;
  /**
   * The compact (phone) layout: one window fills the screen. `pane` says which: the program, the Statistics window or
   * the HQ window (set from the taskbar). On a wide screen both are ignored.
   */
  compact: Signal<boolean>;
  /** A message for the phone, which has no Log in view: a refusal or bad news, for a few seconds. */
  toast: Signal<{ id: number; level: 'info' | 'warn' | 'bad'; text: string } | null>;
  pane: Signal<'main' | 'stats' | 'log'>;
  hqTab: Signal<HqTab>;
  tool: Signal<Tool>;
  overlay: Signal<Overlay>;
  screen: Signal<Screen>;
  stage: Signal<StageView>;
  /** The armed two-step button, by key, or null. */
  confirm: Signal<string | null>;
  /** The tile under the pointer, for the placement ghost and the hover card. */
  hover: Signal<{ x: number; y: number } | null>;
  /** The Studio's new-game form: open or folded, and what it has picked. */
  newGameOpen: Signal<boolean>;
  newGame: Signal<NewGamePick>;
  newGameOn: Signal<BuildOn>;
  /** Research (M94): the queue tab shown, and whether the Hire dialog is open. */
  researchTab: Signal<QueueId>;
  hireOpen: Signal<boolean>;
  /** Tune-up (M95): the holder picked in the list, or All racks. */
  tuneHolder: Signal<number | 'all' | null>;
  /** The part or server the pointer is on in the Selected column: the Impact box shows what it would change. */
  impact: Signal<ImpactChoice | null>;
  propTab: Signal<PropTab>;
  studioTab: Signal<StudioTab | null>;
  reportsTab: Signal<ReportsTab>;
  networkTab: Signal<NetworkTab | null>;
  /** Moves every frame while panning, so it is a plain object, not a signal: the canvas reads it each frame. */
  camera: Camera;
  /** The canvas's size in CSS pixels. */
  viewport: Viewport;
  /** The speed Space resumes at. */
  lastSpeed: Signal<SpeedKey>;
  /** The Handbook: open chapter, and the screen to return to on close. */
  handbook: Signal<{ chapter: string; back: Screen }>;
  /** The one-line alert pill: a failed save, for now. */
  alert: Signal<string | null>;
  /** True while a rebirth cinematic plays: it eats every key but Space, Enter and Esc. */
  cinematic: Signal<boolean>;
  /** Sound muted (M). */
  muted: Signal<boolean>;
  /** The three volumes, 0–1 (M100): set from the engine's saved ones at boot, changed in Settings. */
  volume: Signal<{ master: number; ambience: number; effects: number }>;
  /** Display settings (the Settings dialog), kept on this computer in the kv (app/view/settings.ts). */
  settings: Signal<Settings>;
  /** What crashed, while the error card is up (screen 'error'). */
  error: Signal<CapturedError | null>;
  /** The Log's lines, newest last (app/view/log.ts). */
  log: Signal<readonly LogLine[]>;
  logShow: Signal<LogShow>;
  /** A story moment in its own small window for a while. */
  moment: Signal<MomentPop | null>;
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
  /** DEV: the debug window is up, and its Show temperatures is on. */
  debug: Signal<{ open: boolean; temps: boolean }>;
  /** Every save on disk, newest first, as the Saves screen and the menu last read it; null before the first read. */
  saveList: Signal<SaveRef[] | null>;
  /** Why boot could not open the slot's saves, one line each (the unopenable-save screen). */
  bootFailures: Signal<string[]>;
}

export function createView(): View {
  return {
    selection: signal(null),
    program: signal('room'),
    layout: signal({ max: null, mainMin: false, statsMin: false, hqMin: false }),
    startOpen: signal(false),
    compact: signal(false),
    toast: signal(null),
    pane: signal('main'),
    hqTab: signal('log'),
    tool: signal({ kind: 'idle' }),
    overlay: signal('none'),
    screen: signal(null),
    stage: signal('room'),
    confirm: signal(null),
    hover: signal(null),
    newGameOpen: signal(false),
    newGame: signal({ genre: 'puzzle', size: 'small', model: 'f2p' }),
    newGameOn: signal(null),
    researchTab: signal('hardware'),
    hireOpen: signal(false),
    tuneHolder: signal(null),
    impact: signal(null),
    propTab: signal('general'),
    studioTab: signal(null),
    reportsTab: signal('overview'),
    networkTab: signal(null),
    camera: { x: 0, y: 0, zoom: 1 },
    viewport: { w: 960, h: 600 },
    lastSpeed: signal(1),
    handbook: signal({ chapter: 'welcome', back: null }), // the Handbook's first chapter
    alert: signal(null),
    cinematic: signal(false),
    muted: signal(false),
    volume: signal({ master: BALANCE.audio.master, ambience: BALANCE.audio.ambience, effects: BALANCE.audio.effects }),
    settings: signal(defaultSettings()),
    error: signal(null),
    log: signal([]),
    logShow: signal({ sys: true, story: true, you: true, people: true }),
    moment: signal(null),
    glow: signal(false),
    history: emptyHistory(),
    started: signal(false),
    hadSave: signal(false),
    selectedPerk: signal(null),
    foundLocation: signal('hometown'),
    slot: signal({ id: MAIN_SLOT, name: DEFAULT_SLOT_NAME }),
    debug: signal({ open: false, temps: false }),
    saveList: signal(null),
    bootFailures: signal([]),
  };
}

/** The slot a new profile plays in (and the one the v1.0 save is adopted into). */
export const MAIN_SLOT = 'main';
export const DEFAULT_SLOT_NAME = 'Company';
