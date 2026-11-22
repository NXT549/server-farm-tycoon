// What the UI does when the player presses something (rebuild step 8.1): commands go to the store, a refusal
// becomes a note on the feed, view changes go to the view. Components call these and nothing else, so no
// component owns a rule. The only timers in the UI live here: the feed's expiry and the era chip's glow.
import { BALANCE, type EntityKind } from '../../content/index';
import type { Command, GameEvent, World } from '../../core/index';
import { openLocations } from '../../core/queries/sites';
import type { KeyContext } from '../input/keys';
import { pickBuild, pickCable } from '../input/tools';
import { reasonText } from '../text/en';
import { itemsFor, noteItem, pruneItems, pushItems, type FeedItem } from '../view/feed';
import { recordTick, resetHistory } from '../view/history';
import type { Store } from '../store';
import type { NewGamePick, Screen, Tab, View } from '../view/state';
import type { HudAction } from '../vm/hud';

const EXPIRY_SLACK_MS = 20;

function addItems(view: View, items: readonly FeedItem[]): void {
  if (items.length === 0) return;
  view.feed.value = pushItems(view.feed.value, items);
  for (const it of items) {
    setTimeout(() => {
      view.feed.value = pruneItems(view.feed.value, performance.now());
    }, it.until - performance.now() + EXPIRY_SLACK_MS);
  }
}

/** A one-line note on the feed. */
export function say(view: View, level: 'info' | 'warn' | 'bad', text: string): void {
  addItems(view, [noteItem(level, text, performance.now())]);
}

/** Sends a command. A refusal is told to the player; true when it was accepted. */
export function send(c: KeyContext, cmd: Command): boolean {
  const reason = c.store.dispatch(cmd);
  if (reason) say(c.view, 'warn', reasonText(reason, cmd.t));
  return reason === null;
}

/** Events become notes and cards on the feed; an era move makes the era chip glow. Returns the unsubscribe. */
export function attachFeed(store: Store, view: View): () => void {
  return store.on((events: GameEvent[]) => {
    addItems(view, itemsFor(events, performance.now()));
    if (events.some((e) => e.t === 'era')) {
      view.glow.value = true;
      setTimeout(() => (view.glow.value = false), BALANCE.ui.tierGlowMs);
    }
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

export function setTab(view: View, tab: Tab): void {
  view.tab.value = tab;
  view.selection.value = null;
  view.confirm.value = null;
}

/** Closes the inspector (and disarms whatever was armed in it). */
export function deselect(view: View): void {
  view.selection.value = null;
  view.confirm.value = null;
}

/** The Studio's new-game form: fold or unfold it. */
export function toggleNewGame(view: View): void {
  view.newGameOpen.value = !view.newGameOpen.value;
}

/** The new-game form: pick a genre, a size or a model. */
export function pickGame(view: View, part: Partial<NewGamePick>): void {
  view.newGame.value = { ...view.newGame.value, ...part };
}

/** Arms a two-step button: the next press on the same key does it (app/view/confirm.ts). */
export function arm(view: View, key: string | null): void {
  view.confirm.value = key;
}

/** The objective's button: the Network era's act is choosing a site in the Network tab, the rest is a command. */
export function advanceEra(c: KeyContext, toNetwork: boolean): void {
  if (toNetwork && openLocations(c.store.game.world).length > 0) {
    setTab(c.view, 'network');
    return;
  }
  send(c, { t: 'era.advance' });
}

export function runHud(c: KeyContext, a: HudAction): void {
  switch (a.k) {
    case 'tab':
      setTab(c.view, a.tab);
      if (a.company) c.view.companyView.value = a.company;
      return;
    case 'build':
      pick(c, a.item);
      return;
    case 'overlay':
      c.view.overlay.value = c.view.overlay.value === a.overlay ? 'none' : a.overlay;
      return;
    case 'repairAll':
      send(c, { t: 'repairAll' });
      return;
    case 'serviceAll':
      send(c, { t: 'serviceAll' });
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
