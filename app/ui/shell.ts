// What the UI does when the player presses something (rebuild step 8.1): commands go to the store, a refusal
// becomes a line in the Log, view changes go to the view. Components call these and nothing else, so no
// component owns a rule. The only timers in the UI live here: the moment window's close and the era flash.
import { BALANCE, type EntityKind } from '../../content/index';
import type { Command, GameEvent, World } from '../../core/index';
import { openLocations } from '../../core/queries/sites';
import type { KeyContext } from '../input/keys';
import { pickBuild, pickCable } from '../input/tools';
import { reasonText } from '../text/en';
import { chatterAt } from '../view/chatter';
import { lineFor, linesFor, momentFrom, pushLines, type LogLine } from '../view/log';
import { recordTick, resetHistory } from '../view/history';
import type { Store } from '../store';
import type { ProgramId, Screen, View } from '../view/state';
import type { HudAction } from '../vm/hud';

const EXPIRY_SLACK_MS = 20;

let nextToast = 1;
const TOAST_MS = 4500;
/** A line already toasted isn't toasted again for this long (M109): an unhappy client's line came round every few hours. */
const TOAST_REPEAT_MS = 60_000;
/** When each line's text was last toasted. */
const toasted = new Map<string, number>();

/** The phone shows the lines that need seeing as a toast: what the game said to the player, and bad news. */
function toastFor(view: View, lines: readonly LogLine[]): void {
  if (!view.compact.value) return;
  const now = performance.now();
  const fresh = (x: LogLine): boolean => x.source === 'you' || now - (toasted.get(x.text) ?? -Infinity) >= TOAST_REPEAT_MS;
  const l = [...lines].reverse().find((x) => (x.source === 'you' || x.level === 'bad' || x.level === 'warn') && fresh(x));
  if (!l) return;
  toasted.set(l.text, now);
  const toast = { id: nextToast++, level: l.level, text: l.text };
  view.toast.value = toast;
  setTimeout(() => {
    if (view.toast.value?.id === toast.id) view.toast.value = null;
  }, TOAST_MS);
}

function addLines(view: View, lines: readonly LogLine[]): void {
  if (lines.length === 0) return;
  view.log.value = pushLines(view.log.value, lines);
  toastFor(view, lines);
  const pop = momentFrom(lines, performance.now());
  if (pop) {
    view.moment.value = pop;
    setTimeout(() => {
      if (view.moment.value === pop) view.moment.value = null;
    }, pop.until - performance.now() + EXPIRY_SLACK_MS);
  }
}

/** A line in the Log answering the player ("SYS -> YOU: Not enough cash"). */
export function say(view: View, level: 'info' | 'warn' | 'bad', text: string): void {
  addLines(view, [lineFor(level, text, null, 'you')]);
}

/** Sends a command. A refusal is told to the player; true when it was accepted. */
export function send(c: KeyContext, cmd: Command): boolean {
  const reason = c.store.dispatch(cmd);
  if (reason) say(c.view, 'warn', reasonText(reason, cmd.t));
  return reason === null;
}

/** Events become lines in the Log (moments pop a small window too); an era move flashes the Start button. */
export function attachFeed(store: Store, view: View): () => void {
  return store.on((events: GameEvent[]) => {
    addLines(view, linesFor(events, store.game.world.tick));
    if (events.some((e) => e.t === 'era')) {
      view.glow.value = true;
      setTimeout(() => (view.glow.value = false), BALANCE.ui.tierGlowMs);
    }
  });
}

/** The living Log (M97): after every hour, someone may speak (app/view/chatter.ts decides, from the state). */
export function attachChatter(store: Store, view: View): () => void {
  return store.onTick((g) => {
    const line = chatterAt(g, g.world.tick);
    if (line) addLines(view, [line]);
  });
}

/**
 * Samples every tick into the Stats history. A new company starts it fresh: a load (a new Game) or a
 * founded or abandoned one (a new World inside the same Game: company.found and company.abandon swap it).
 */
export function attachHistory(store: Store, view: View): () => void {
  let of: World | null = null;
  return store.onTick((g, events) => {
    if (g.world !== of) {
      resetHistory(view.history);
      of = g.world;
    }
    recordTick(view.history, g, events);
  });
}

/** A dock button: picks the item up (or puts it down), or says why not. */
export function pick(c: KeyContext, item: EntityKind): void {
  const r = pickBuild(c.store.game, c.view, item);
  if (r) say(c.view, r.level, r.text);
}

/** The dock's Cable button. */
export function pickCableTool(c: KeyContext): void {
  const r = pickCable(c.store.game, c.view);
  if (r) say(c.view, r.level, r.text);
}

/** Shows a program in the main window (restoring the window if it was minimised). */
export function setProgram(view: View, program: ProgramId): void {
  view.program.value = program;
  view.confirm.value = null;
  view.startOpen.value = false;
  view.pane.value = 'main';
  const l = view.layout.value;
  if (l.mainMin) view.layout.value = { ...l, mainMin: false };
}

/** Closes the inspector (and disarms whatever was armed in it). */
export function deselect(view: View): void {
  view.selection.value = null;
  view.confirm.value = null;
}

/** Arms a two-step button: the next press on the same key does it (app/view/confirm.ts). */
export function arm(view: View, key: string | null): void {
  view.confirm.value = key;
}

/** The objective's button: the Network era's act is choosing a site in the Network tab, the rest is a command. */
export function advanceEra(c: KeyContext, toNetwork: boolean): void {
  if (toNetwork && openLocations(c.store.game.world).length > 0) {
    setProgram(c.view, 'network');
    return;
  }
  send(c, { t: 'era.advance' });
}

export function runHud(c: KeyContext, a: HudAction): void {
  switch (a.k) {
    case 'program':
      setProgram(c.view, a.program);
      return;
    case 'build':
      setProgram(c.view, 'room');
      pick(c, a.item);
      return;
    case 'overlay':
      setProgram(c.view, 'room');
      c.view.overlay.value = c.view.overlay.value === a.overlay ? 'none' : a.overlay;
      return;
    case 'repairAll':
      send(c, { t: 'repairAll' });
      return;
    case 'tuneAll':
      send(c, { t: 'rack.tune', rack: 'all', score: 0 });
      return;
    case 'hostAll':
      send(c, { t: 'client.hostAll' });
      return;
    case 'script':
      send(c, { t: 'script.set', script: a.script, on: true });
      return;
  }
}

/** Speed buttons: remembers the last running speed for Space. */
export function setSpeed(c: KeyContext, speed: 0 | 1 | 2 | 4): void {
  if (speed !== 0) c.view.lastSpeed.value = speed;
  c.store.dispatch({ t: 'speed', speed });
}

// ---- Screens (rebuild step 8.9) ----

/** A seed for a new company. The shell picks it; the core never reads the clock (hard rule 2). */
export function newSeed(): number {
  return (Date.now() ^ (performance.now() * 1000)) >>> 0;
}

/** Shows a screen over the game (null closes it); whatever was armed is disarmed. */
export function showScreen(view: View, screen: Screen): void {
  view.screen.value = screen;
  view.confirm.value = null;
}

/** Leaves the boot menu, or closes the menu: back to the company. */
export function resume(view: View): void {
  view.started.value = true;
  showScreen(view, null);
}

/** Menu "New game" once there is a company: a fresh one in Hometown, keeping skills and ◆ (decision RB2). */
export function abandonCompany(c: KeyContext): void {
  if (send(c, { t: 'company.abandon', seed: newSeed() })) resume(c.view);
}

/** The sale's second press. The skill tree follows from the sold status. */
export function sellCompany(c: KeyContext): void {
  if (send(c, { t: 'company.sell' })) showScreen(c.view, null);
}

/** The skill tree's last button: the next company, where the player picked. */
export function foundCompany(c: KeyContext): void {
  if (send(c, { t: 'company.found', location: c.view.foundLocation.value })) {
    c.view.selectedPerk.value = null;
    resume(c.view);
  }
}
