// The browser entry (rebuild step 7.1, docs/ARCHITECTURE.md §2.4): builds the store, loads the newest good save
// (or starts a fresh company), wires the loop, autosave, input and diagnostics, and mounts the UI. Phase 8 adds
// the panels one by one (8.1 shell and 8.2 HUD are in); the room itself is drawn from Phase 9.
import { render } from 'preact';
import { createGame, type Game } from '../core/index';
import { buildReport, capture, installErrorHandlers, reportText, type CapturedError } from './diag/errors';
import { DiagLog } from './diag/log';
import { FrameStats } from './diag/perf';
import { Loop } from './loop';
import { Autosave } from './persist/autosave';
import { loadBest } from './persist/load';
import type { SaveStore } from './persist/store';
import { IdbSaveStore } from './persist/store-idb';
import { LocalSaveStore, readLastChance, writeLastChance } from './persist/store-local';
import { createStore } from './store';
import './styles/main.css';
import { stageFrame } from './ui/Stage';
import { App } from './ui/App';
import { attachFeed, attachHistory, newSeed, say } from './ui/shell';
import { activeScreen } from './vm/screens';
import { createView } from './view/state';
import type { KeyActions, KeyContext } from './input/keys';

const SLOT = 'main';
const APP_VERSION = '3.0.0-rebuild';

function pickStore(): SaveStore {
  return typeof indexedDB === 'undefined' ? new LocalSaveStore(localStorage) : new IdbSaveStore(indexedDB);
}

async function boot(): Promise<void> {
  const diag = new DiagLog(() => Date.now());
  const perf = new FrameStats();
  const saves = pickStore();
  const outcome = await loadBest(saves, SLOT, readLastChance(localStorage, SLOT));
  for (const s of outcome.skipped) diag.warn(`save ${s.gen} (${s.savedAt}) could not be opened`);
  if (outcome.ok) for (const f of outcome.fixes) diag.info(`save repaired: ${f}`);
  const game: Game = outcome.ok ? outcome.game : createGame(newSeed());
  const store = createStore(game);
  const view = createView();
  // The game opens on the main menu, as the legacy did: Continue a save, or start the fresh company.
  view.screen.value = 'menu';
  view.hadSave.value = outcome.ok;

  const autosave = new Autosave({
    store: saves,
    game: () => store.game,
    slot: () => SLOT,
    name: () => 'Company',
    app: APP_VERSION,
    now: () => new Date().toISOString(),
    alert: (message) => {
      view.alert.value = message;
      if (message !== null) diag.warn(message);
    },
    lastChance: (slot, text) => writeLastChance(localStorage, slot, text),
  });
  store.on((events) => {
    for (const e of events) void autosave.event(e);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void autosave.hidden();
  });
  window.addEventListener('pagehide', () => autosave.pageHide());

  const report = (): string =>
    reportText(buildReport(store, view.error.value, { app: APP_VERSION, at: new Date().toISOString(), userAgent: navigator.userAgent, diag: diag.entries(), perf: perf.snapshot() }));

  /** Stops the game and puts the card up. The first error wins: what follows is usually fallout. */
  const crashed = (e: CapturedError): void => {
    diag.error(`${e.source}: ${e.message}`);
    if (view.error.value !== null) return;
    view.error.value = e;
    view.screen.value = 'error';
  };
  installErrorHandlers(window, crashed);

  const actions: KeyActions = {
    toggleDebug: () => undefined,
    openHandbook: () => {
      view.handbook.value = { chapter: view.handbook.value.chapter, back: view.screen.value };
      view.screen.value = 'handbook';
    },
    closeHandbook: () => (view.screen.value = view.handbook.value.back),
    skipCinematic: () => (view.cinematic.value = false),
    toggleMute: () => (view.muted.value = !view.muted.value),
    say: (level, text) => say(view, level, text),
  };
  const c: KeyContext = { store, view, actions };

  let lastFrame = performance.now();
  const loop = new Loop({
    store,
    now: () => performance.now(),
    request: (f) => requestAnimationFrame(f),
    cancel: (h) => cancelAnimationFrame(h),
    // Nothing runs behind a screen, whether the player opened it or the game called for it (legacy main.ts).
    modal: () => activeScreen(store.game, view.screen.value, view.cinematic.value) !== null,
    played: (ms) => void autosave.running(ms),
    frame: (ticks) => {
      const t = performance.now();
      perf.record(t - lastFrame, ticks);
      stageFrame.run(t - lastFrame);
      lastFrame = t;
    },
  });

  attachFeed(store, view);
  attachHistory(store, view);
  const root = document.getElementById('root');
  if (!root) throw new Error('index.html has no #root');
  render(<App c={c} report={report} reload={() => location.reload()} />, root);
  loop.start();

  if (import.meta.env.DEV) {
    const dev = window as unknown as { __game: unknown; __view: unknown; __report: () => string; __crash: (where?: 'event' | 'command' | 'promise') => void };
    dev.__game = store;
    dev.__view = view; // for checking panels in the preview: `__view.selection.value = id`
    dev.__report = report;
    // A DEV-only crash on demand, to see the error card: `__crash()` throws from a timer, `__crash('command')`
    // from inside a store listener while a command is applied, `__crash('promise')` rejects a promise.
    dev.__crash = (where = 'event') => {
      const boom = new Error('DEV test crash');
      if (where === 'promise') void Promise.reject(boom);
      else if (where === 'command') {
        const off = store.on(() => {
          off();
          throw boom;
        });
        try {
          store.dispatch({ t: 'speed', speed: 0 });
        } catch (e) {
          crashed(capture(e, 'command'));
        }
      } else setTimeout(() => {
        throw boom;
      });
    };
  }
}

void boot();
