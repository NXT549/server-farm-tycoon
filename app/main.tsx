// The browser entry (rebuild step 7.1, docs/ARCHITECTURE.md §2.4): builds the store, loads the newest good save
// (or starts a fresh company), wires the loop, autosave, input and diagnostics, and mounts the UI. Phase 8 adds
// the panels one by one (8.1 shell and 8.2 HUD are in); the room itself is drawn from Phase 9.
import { effect } from '@preact/signals';
import { render } from 'preact';
import { createGame, type Game } from '../core/index';
import { buildReport, capture, installErrorHandlers, reportText, type CapturedError } from './diag/errors';
import { DiagLog } from './diag/log';
import { FrameStats } from './diag/perf';
import { countRenders, renders } from './diag/renders';
import { Loop } from './loop';
import { Autosave } from './persist/autosave';
import { adoptLegacy } from './persist/legacy/import';
import { loadBest } from './persist/load';
import type { SaveStore } from './persist/store';
import { IdbSaveStore } from './persist/store-idb';
import { clearLastChance, LocalSaveStore, readLastChance, writeLastChance } from './persist/store-local';
import { download } from './persist/files';
import { createStore } from './store';
import './styles/tokens.css';
import './styles/kit.css';
import './styles/console.css';
import './styles/programs.css';
import './styles/dialogs.css';
import './styles/phone.css';
import { benchRoom, freezeFrameClock, roomDrawMs, roomFx, roomStaticPaints, stageFrame } from './ui/Stage';
import { App } from './ui/App';
import { attachChatter, attachFeed, attachHistory, newSeed, say } from './ui/shell';
import { attachAudio } from './audio/attach';
import { createAudio } from './audio/engine';
import { attachTutorial } from './ui/tutorial/driver';
import { debugWindow } from './ui/devhook';
import { createSaves, freeSlotId, LAST_SLOT_KEY } from './ui/saves';
import { activeScreen } from './vm/screens';
import { skippedLines } from './vm/saves';
import { readSettings, defaultSettings, SETTINGS_KEY } from './view/settings';
import { numberStyle, setNumberStyle } from './text/format';
import { createView, DEFAULT_SLOT_NAME, MAIN_SLOT } from './view/state';
import { PHONE_FIT_MIN } from './input/camera';
import type { KeyActions, KeyContext } from './input/keys';

const APP_VERSION = '3.0.0-rc.1';

function pickStore(): SaveStore {
  return typeof indexedDB === 'undefined' ? new LocalSaveStore(localStorage) : new IdbSaveStore(indexedDB);
}

async function boot(): Promise<void> {
  const diag = new DiagLog(() => Date.now());
  const perf = new FrameStats();
  const saves = pickStore();
  // The slot played last (the Saves screen can switch), else the main one.
  const last = await saves.kvGet(LAST_SLOT_KEY);
  const slot = typeof last === 'string' && last !== '' ? last : MAIN_SLOT;
  // Phase 11.1 (M102): a first start with the classic game's save on this computer brings it over, once, as slot
  // `main`. Only when the new game has no save of its own yet, so it can never write over one; the classic save
  // stays where it is, and a save that does not import is reported and tried again next start.
  try {
    if ((await saves.list()).length === 0) {
      const adopted = await adoptLegacy(saves, localStorage, { app: APP_VERSION, savedAt: new Date().toISOString() });
      if (adopted === 'imported') diag.info('the classic game\'s save was brought over');
      else if (typeof adopted === 'object') diag.warn(`the classic game's save could not be brought over: ${adopted.reason}`);
    }
  } catch (e) {
    diag.warn(`the classic game's save was not checked: ${String(e)}`);
  }
  const outcome = await loadBest(saves, slot, readLastChance(localStorage, slot));
  for (const s of outcome.skipped) diag.warn(`save ${s.gen} (${s.savedAt}) could not be opened`);
  if (outcome.ok) for (const f of outcome.fixes) diag.info(`save repaired: ${f}`);
  const game: Game = outcome.ok ? outcome.game : createGame(newSeed());
  const store = createStore(game);
  const view = createView();
  // Settings live on this computer, apart from the saves; the first run follows the system's reduced-motion choice.
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  view.settings.value = readSettings(await saves.kvGet(SETTINGS_KEY), defaultSettings(reduce));
  let firstSettings = true;
  effect(() => {
    const s = view.settings.value;
    // Settings › Numbers (M121): every number written from now on, and a redraw so the ones on screen follow.
    if (numberStyle() !== s.numbers) {
      setNumberStyle(s.numbers);
      store.rev.value += 1;
    }
    if (firstSettings) {
      firstSettings = false;
      return;
    }
    void saves.kvSet(SETTINGS_KEY, s).catch((e: unknown) => diag.warn(`settings not kept: ${String(e)}`));
  });
  // The game opens on the main menu, as the legacy did: Continue a save, or start the fresh company. When there were
  // saves and none of them opens, it says so first, and the new company plays in a slot of its own, so its autosaves
  // never write over the ones that would not open (decision RB-L5).
  const broken = !outcome.ok && outcome.reason === 'allFailed';
  const playing = broken ? freeSlotId(new Set((await saves.list()).map((r) => r.slot)), slot) : slot;
  if (broken) await saves.kvSet(LAST_SLOT_KEY, playing);
  view.slot.value = { id: playing, name: outcome.ok ? outcome.envelope.name : DEFAULT_SLOT_NAME };
  view.screen.value = broken ? 'oldsave' : 'menu';
  view.bootFailures.value = outcome.ok ? [] : skippedLines(outcome.skipped);
  view.hadSave.value = outcome.ok;

  const autosave = new Autosave({
    store: saves,
    game: () => store.game,
    slot: () => view.slot.value.id,
    name: () => view.slot.value.name,
    app: APP_VERSION,
    now: () => new Date().toISOString(),
    alert: (message) => {
      view.alert.value = message;
      if (message !== null) diag.warn(message);
    },
    lastChance: (slot, text) => writeLastChance(localStorage, slot, text),
    // Nothing is saved until the player leaves the boot menu (legacy sessionActive).
    enabled: () => view.started.value,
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
    // DEV only (`): the debug window, loaded the first time it is asked for, so production builds never carry it.
    toggleDebug: () => {
      if (!import.meta.env.DEV) return;
      const d = view.debug.value;
      view.debug.value = { ...d, open: !d.open };
      if (debugWindow.value === null) {
        void import('./debug/Debug').then((m) => {
          debugWindow.value = m.createDebugWindow({ perf: () => perf.snapshot(), drawMs: roomDrawMs, renders });
        });
      }
    },
    openHandbook: (chapter) => {
      // Help over Help keeps the screen it returns to.
      const back = view.screen.value === 'handbook' ? view.handbook.value.back : view.screen.value;
      view.handbook.value = { chapter: chapter ?? view.handbook.value.chapter, back };
      view.screen.value = 'handbook';
    },
    closeHandbook: () => (view.screen.value = view.handbook.value.back),
    skipCinematic: () => (view.cinematic.value = false),
    toggleMute: () => (view.muted.value = !view.muted.value),
    say: (level, text) => say(view, level, text),
  };
  const disk = createSaves({
    store,
    view,
    disk: saves,
    autosave,
    app: APP_VERSION,
    now: () => new Date().toISOString(),
    ageOf: (iso) => Date.now() - Date.parse(iso),
    clearLastChance: (s) => clearLastChance(localStorage, s),
    download,
    freshGame: () => createGame(newSeed()),
  });
  void disk.refresh();
  const c: KeyContext = { store, view, actions, saves: disk };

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
  attachChatter(store, view);
  // The phone layout (M103): a narrow or short screen gets one window at a time; it follows rotation and resizing.
  if (typeof matchMedia === 'function') {
    const compact = matchMedia('(max-width: 900px), (max-height: 520px)');
    view.compact.value = compact.matches;
    // A phone starts a step zoomed out, so more of the room shows (a pinch changes it).
    if (compact.matches) view.camera.zoom = PHONE_FIT_MIN;
    compact.addEventListener('change', (e) => (view.compact.value = e.matches));
  }
  const audio = createAudio();
  view.muted.value = audio.settings.muted;
  view.volume.value = { master: audio.settings.master, ambience: audio.settings.ambience, effects: audio.settings.effects };
  attachAudio(store, view, audio);
  const tutorial = attachTutorial(store, view);
  const root = document.getElementById('root');
  if (!root) throw new Error('index.html has no #root');
  render(<App c={c} tutorial={tutorial} report={report} reload={() => location.reload()} />, root);
  loop.start();

  // The hooks the preview and the e2e tests drive the game with: DEV builds and the e2e build (`vite build --mode
  // e2e`, decision RB-L12), never a production build.
  if (import.meta.env.DEV || import.meta.env.MODE === 'e2e') {
    countRenders();
    const dev = window as unknown as {
      __game: unknown;
      __view: unknown;
      __report: () => string;
      __scenario: (name: import('./debug/scenario').ScenarioName, eras?: number) => Promise<string>;
      __perf: { renders: () => number; frames: () => import('./diag/perf').PerfSnapshot };
      __crash: (where?: 'event' | 'command' | 'promise') => void;
      __frame: { freeze: (now: number | null) => void; drawMs: () => number; bench: (frames: number) => number; staticPaints: () => number; fxFill: () => void; fxLive: () => number; fxPlay: (events: import('../core/index').GameEvent[]) => void };
    };
    dev.__game = store;
    dev.__view = view; // for checking panels in the preview: `__view.selection.value = id`
    // The room's clock and timing, for the screenshot baselines and the frame budget (tests/e2e/room.spec.ts).
    dev.__frame = { freeze: freezeFrameClock, drawMs: roomDrawMs, bench: benchRoom, staticPaints: roomStaticPaints, fxFill: () => roomFx.fill(store.game), fxLive: roomFx.live, fxPlay: (events) => roomFx.play(store.game, events) };
    dev.__report = report;
    // Component renders and frame times (Phase 8's check: nothing re-renders while paused).
    dev.__perf = { renders, frames: () => perf.snapshot() };
    // A game set up for checking the UI (the legacy __scenario): __scenario('clients', 2) = the MMO and clients hosted, two eras on.
    // DEV only: the one-file build has no separate chunks to load.
    if (import.meta.env.DEV) dev.__scenario = async (name, eras) => (await import('./debug/scenario')).scenario(store, view, name, eras);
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
