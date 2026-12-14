// The keyboard (rebuild step 7.3, docs/ARCHITECTURE.md §2.4): one keymap table, `{ keys, when, run }`,
// that drives the handler and the Handbook's controls page alike, so the two cannot disagree. A key
// event is plain data (KeyInfo), so resolution is tested without a browser; attachKeys() in the shell
// turns DOM events into KeyInfo.
//
// What is left to the browser: any key with Ctrl, Cmd or Alt held (Ctrl+1, Cmd+A, Alt+Left…), and any
// key typed into a text field.
import type { Store } from '../store';
import type { Saves } from '../ui/saves';
import type { View, SpeedKey } from '../view/state';
import { fitRoom, panBy, resetCamera, zoomAtCentre } from './camera';
import { BUILD_HOTKEYS, BUILD_ORDER, cancel, pickBuild, pickCable, type Refusal } from './tools';
import { activeScreen } from '../vm/screens';

/** A key event as the handler sees it. `key` is KeyboardEvent.key. */
export interface KeyInfo {
  key: string;
  ctrl?: boolean;
  meta?: boolean;
  alt?: boolean;
  repeat?: boolean;
  /** The event came from an <input> or <textarea>. */
  inField?: boolean;
}

/** Things only the shell can do. */
export interface KeyActions {
  toggleDebug(): void;
  /** Opens Help, on `chapter` when given (else where it was left). */
  openHandbook(chapter?: string): void;
  closeHandbook(): void;
  skipCinematic(): void;
  toggleMute(): void;
  /** Tells the player why a key did nothing (a locked item, an empty purse). Optional: tests do without. */
  say?(level: 'info' | 'warn', text: string): void;
}

export interface KeyContext {
  store: Store;
  view: View;
  actions: KeyActions;
  /** The disk: slots, save now, export and import. Optional: tests of keys and panels do without. */
  saves?: Saves;
}

export interface Binding {
  /** Lower-case `KeyboardEvent.key` values that trigger it. */
  keys: readonly string[];
  /** What the Handbook's controls page shows for the key, and what it does. */
  label: string;
  does: string;
  /** Skipped when auto-repeating (held keys). */
  once?: boolean;
  run(c: KeyContext): void;
}

const PAN_KEYS: Readonly<Record<string, readonly [number, number]>> = {
  w: [0, -1], arrowup: [0, -1],
  s: [0, 1], arrowdown: [0, 1],
  a: [-1, 0], arrowleft: [-1, 0],
  d: [1, 0], arrowright: [1, 0],
};

const setSpeed = (c: KeyContext, speed: SpeedKey): void => {
  c.view.lastSpeed.value = speed;
  c.store.dispatch({ t: 'speed', speed });
};

const tell = (c: KeyContext, r: Refusal | null): void => {
  if (r) c.actions.say?.(r.level, r.text);
};

const room = (c: KeyContext): { cols: number; rows: number } => c.store.game.world.room;

export const KEYMAP: readonly Binding[] = [
  { keys: [' '], label: 'Space', does: 'Pause or resume', once: true, run: (c) => (c.store.game.world.speed === 0 ? setSpeed(c, c.view.lastSpeed.value) : void c.store.dispatch({ t: 'speed', speed: 0 })) },
  { keys: ['1'], label: '1', does: 'Normal speed', once: true, run: (c) => setSpeed(c, 1) },
  { keys: ['2'], label: '2', does: 'Double speed', once: true, run: (c) => setSpeed(c, 2) },
  { keys: ['3'], label: '3', does: 'Quadruple speed', once: true, run: (c) => setSpeed(c, 4) },
  { keys: ['w', 'arrowup', 'a', 'arrowleft', 's', 'arrowdown', 'd', 'arrowright'], label: 'W A S D · arrows', does: 'Move the view', run: () => undefined },
  { keys: ['+', '='], label: '+', does: 'Zoom in', once: true, run: (c) => zoomAtCentre(c.view.camera, 1, room(c), c.view.viewport) },
  { keys: ['-', '_'], label: '−', does: 'Zoom out', once: true, run: (c) => zoomAtCentre(c.view.camera, -1, room(c), c.view.viewport) },
  { keys: ['home'], label: 'Home', does: 'Centre the room at 1×', once: true, run: (c) => resetCamera(c.view.camera, room(c), c.view.viewport) },
  { keys: ['0'], label: '0', does: 'Fit the whole room in the window', once: true, run: (c) => fitRoom(c.view.camera, room(c), c.view.viewport) },
  { keys: ['p'], label: 'P', does: 'Power overlay', once: true, run: (c) => (c.view.overlay.value = c.view.overlay.value === 'power' ? 'none' : 'power') },
  { keys: ['h'], label: 'H', does: 'Heat overlay', once: true, run: (c) => (c.view.overlay.value = c.view.overlay.value === 'heat' ? 'none' : 'heat') },
  { keys: ['k'], label: 'K', does: 'Cable tool', once: true, run: (c) => tell(c, pickCable(c.store.game, c.view)) },
  { keys: ['b', 'f1'], label: 'B · F1', does: 'Help (the Handbook)', once: true, run: (c) => c.actions.openHandbook() },
  { keys: ['m'], label: 'M', does: 'Sound on or off', once: true, run: (c) => c.actions.toggleMute() },
  { keys: ['`'], label: '`', does: 'Debug panel (development builds)', once: true, run: (c) => c.actions.toggleDebug() },
  { keys: ['escape'], label: 'Esc', does: 'Step back: cable, armed button, item in hand, selection', once: true, run: (c) => cancel(c.view) },
  // The build hotkeys come from one table, so the dock and this list print the same letters.
  ...BUILD_ORDER.map((kind): Binding => ({ keys: [BUILD_HOTKEYS[kind].toLowerCase()], label: BUILD_HOTKEYS[kind], does: `Pick up: ${kind}`, once: true, run: (c) => tell(c, pickBuild(c.store.game, c.view, kind)) })),
];

const BY_KEY = new Map<string, Binding>();
for (const b of KEYMAP) for (const k of b.keys) BY_KEY.set(k, b);

export interface Handled {
  /** The shell should call preventDefault(). */
  prevent: boolean;
}

/** Held movement keys, and the direction they make. */
export class Held {
  private readonly keys = new Set<string>();

  add(key: string): void {
    this.keys.add(key);
  }

  delete(key: string): void {
    this.keys.delete(key);
  }

  clear(): void {
    this.keys.clear();
  }

  vector(): [number, number] {
    let dx = 0;
    let dy = 0;
    for (const k of this.keys) {
      const v = PAN_KEYS[k];
      if (v) {
        dx += v[0];
        dy += v[1];
      }
    }
    return [dx, dy];
  }
}

/** Is a screen covering the room: a menu, an end screen, the win, a briefing (app/vm/screens.ts activeScreen)? */
function covered(c: KeyContext): boolean {
  return activeScreen(c.store.game, c.view.screen.value, c.view.cinematic.value) !== null;
}

/**
 * Runs the key. Returns what the shell must do about the browser's default, or null when the key is
 * not ours (a modifier chord, a text field, a key nobody bound).
 */
export function handleKey(e: KeyInfo, c: KeyContext, held: Held): Handled | null {
  const key = e.key.toLowerCase();
  // In a text field the keys are the field's, but Esc still closes the window it is in, as in Windows.
  if (e.inField && key !== 'escape') return null;
  // A rebirth cinematic eats every key; Space, Enter and Esc skip it (DESIGN §17.3).
  if (c.view.cinematic.value) {
    if (key === ' ' || key === 'enter' || key === 'escape') {
      c.actions.skipCinematic();
      return { prevent: true };
    }
    return { prevent: false };
  }
  // The menu and the phone's sheets close with Esc, as a menu does (DESIGN §30.2).
  if ((c.view.menuOpen.value || c.view.sheet.value !== null) && key === 'escape') {
    c.view.menuOpen.value = false;
    c.view.sheet.value = null;
    return { prevent: true };
  }
  // The Handbook closes with Esc or B (DESIGN §21).
  if (c.view.screen.value === 'handbook' && (key === 'escape' || key === 'b')) {
    c.actions.closeHandbook();
    return { prevent: false };
  }
  if (covered(c)) return null; // menus and end screens are modal
  // Leave browser shortcuts (Ctrl+1, Cmd+A, Alt+Left…) alone.
  if (e.ctrl || e.meta || e.alt) {
    held.clear();
    return null;
  }
  if (Object.hasOwn(PAN_KEYS, key)) {
    held.add(key);
    return { prevent: true };
  }
  const binding = BY_KEY.get(key);
  if (!binding) return null;
  if (e.repeat && binding.once) return { prevent: false };
  binding.run(c);
  // Space would scroll the page and F1 would open the browser's own help.
  return { prevent: key === ' ' || key === 'f1' };
}

/** Per frame: moves the camera by the held keys. */
export function panHeld(c: KeyContext, held: Held, dtMs: number): void {
  const [dx, dy] = held.vector();
  panBy(c.view.camera, dx, dy, dtMs, c.store.game.world.room, c.view.viewport);
}
