// Bootstrap and game loop (spec §2): fixed-timestep sim via an accumulator, rendering on rAF.
import { emptyHistory, recordHistory } from './render/history';
import { clearParticles } from './render/particles';
import './style.css';
import { startNewCompany, type ActionResult } from './actions';
import { createUiState, type Game } from './game';
import { attachInput } from './input';
import { advance } from './loop';
import { BALANCE } from './balance';
import { centerCamera, clampCamera, renderCanvas, tileToScreen } from './render/canvas';
import { activeScreen, createScreens } from './render/screens';
import { createAudio } from './render/audio';
import { createTutorial } from './render/tutorial';
import { byId, createUI } from './render/ui';
import { saveGame } from './save';
import { tick } from './sim/tick';
import type { GameState, SimEvent, ToastLevel } from './state';
import { formatMoney } from './format';
import type { DebugPanel } from './debug';

function newSeed(): number {
  // The shell picks the seed; the sim itself never reads the clock (CLAUDE.md hard rule 2).
  return (Date.now() ^ (performance.now() * 1000)) >>> 0;
}

let acc = 0;
const canvas = byId('room') as HTMLCanvasElement;
const ctx2d = canvas.getContext('2d');
if (!ctx2d) throw new Error('Canvas 2D not supported');
const ctx: CanvasRenderingContext2D = ctx2d;

const game: Game = {
  state: startNewCompany(newSeed()),
  ui: createUiState(),
  acts: {},
  audio: createAudio(),
  dispatch(r: ActionResult): boolean {
    if (!r.ok) {
      game.toast('warn', r.reason);
      game.audio.play('error');
      return false;
    }
    game.state = r.state;
    if (r.warning) game.toast('warn', r.warning);
    if (r.notice) game.toast('info', r.notice);
    return true;
  },
  runTicks(n: number) {
    for (let i = 0; i < n; i++) {
      const r = tick(game.state);
      game.state = r.state;
      consumeEvents(r.events);
      if (r.state !== game.ui.lastSampled) {
        recordHistory(game.ui.history, r.state);
        game.ui.lastSampled = r.state;
      }
    }
  },
  sessionActive: false,
  reset(state: GameState) {
    game.state = state;
    const ui = game.ui;
    ui.selectedId = null;
    ui.buildKind = null;
    ui.confirmCancelId = null;
    ui.toasts = [];
    ui.flashes = {};
    ui.floaters = [];
    ui.pendingIncome = {};
    ui.lastFloatTick = state.tick;
    ui.history = emptyHistory();
    ui.cinematic = null;
    clearParticles();
    ui.camera.zoom = 1;
    centerCamera(game);
    clampCamera(game);
    acc = 0;
  },
  saveNow() {
    // Saved after bankruptcy and between companies too, so the profile (◆, perks) is never lost (RB2).
    if (game.sessionActive) saveGame(game.state);
  },
  toast(level: ToastLevel, text: string) {
    const ui = game.ui;
    ui.toasts.push({ id: ui.nextToastId++, level, text, until: performance.now() + BALANCE.ui.toastMs });
    if (ui.toasts.length > BALANCE.ui.maxToasts) ui.toasts.shift();
  },
};

function consumeEvents(events: SimEvent[]): void {
  const ui = game.ui;
  for (const ev of events) {
    if (ev.type === 'income') ui.pendingIncome[ev.rackId] = (ui.pendingIncome[ev.rackId] ?? 0) + ev.amount;
    else if (ev.type === 'toast') game.toast(ev.level, ev.text);
    else if (ev.type === 'serverFailed') game.ui.flashes[ev.rackId] = performance.now() + BALANCE.ui.flashMs;
    else if (ev.type === 'gameOver') game.saveNow(); // Continue reopens the game over screen and the Perk shop
    else if (ev.type === 'won') game.saveNow();
    else if (ev.type === 'tierUp') ui.tierGlowUntil = performance.now() + BALANCE.ui.tierGlowMs;
    else if (ev.type === 'moment') {
      // v2.0 story beats (DESIGN §25.7) stay longer than notes and get their own card.
      ui.toasts.push({ id: ui.nextToastId++, level: 'info', text: ev.text, title: ev.title, until: performance.now() + BALANCE.ui.momentMs });
      if (ui.toasts.length > BALANCE.ui.maxToasts) ui.toasts.shift();
    }
  }
  game.audio.playEvents(events);
  // Throttle floating income text: one "+$" per rack every few ticks (spec §9).
  if (game.state.tick - ui.lastFloatTick >= BALANCE.ui.moneyTextThrottleTicks) {
    const now = performance.now();
    for (const [id, amount] of Object.entries(ui.pendingIncome)) {
      const rack = game.state.entities.find((e) => e.id === Number(id));
      if (rack && amount >= 1) ui.floaters.push({ x: rack.x, y: rack.y, text: `+${formatMoney(amount)}`, start: now });
    }
    ui.pendingIncome = {};
    ui.lastFloatTick = game.state.tick;
  }
}

// Delegated button handling: act on pointerdown so a panel re-render between press and release can't eat the click.
let lastPress = { act: '', x: 0, y: 0, t: -Infinity };
byId('app').addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el) return;
  e.preventDefault();
  const act = el.dataset.act ?? '';
  const now = performance.now();
  const samePlace =
    Math.abs(e.clientX - lastPress.x) <= BALANCE.ui.doublePressPx && Math.abs(e.clientY - lastPress.y) <= BALANCE.ui.doublePressPx;
  const flipped = samePlace && act !== lastPress.act && now - lastPress.t < BALANCE.ui.doublePressMs;
  lastPress = { act, x: e.clientX, y: e.clientY, t: now };
  if (flipped) return; // the button changed under a double-click; don't act on the new one
  game.audio.play('click');
  game.acts[act]?.(el.dataset, el);
});

let centered = false;
function resize(): void {
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const { ui } = game;
  // Keep the same world point at the centre of the view across resizes.
  const cx = ui.camera.x + ui.canvasW / (2 * ui.camera.zoom);
  const cy = ui.camera.y + ui.canvasH / (2 * ui.camera.zoom);
  ui.canvasW = rect.width;
  ui.canvasH = rect.height;
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  if (!centered && rect.width > 0 && rect.height > 0) {
    centerCamera(game);
    centered = true;
  } else {
    ui.camera.x = cx - ui.canvasW / (2 * ui.camera.zoom);
    ui.camera.y = cy - ui.canvasH / (2 * ui.camera.zoom);
  }
  clampCamera(game);
}

let debug: DebugPanel | null = null;
if (import.meta.env.DEV) {
  void import('./debug').then((m) => {
    debug = m.createDebugPanel(game);
  });
}

const ui = createUI(game);
const screens = createScreens(game, newSeed);
const tutorial = createTutorial(game);

// §11 autosave: every 30s, and when the tab is hidden or closed.
setInterval(() => game.saveNow(), BALANCE.ui.autosaveMs);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') game.saveNow();
});
window.addEventListener('beforeunload', () => game.saveNow());

if (import.meta.env.DEV) (window as unknown as { __game: Game }).__game = game; // console debugging
const input = attachInput(game, canvas, () => debug?.toggle());

// Refresh panels right after any input, so the next click always hits up-to-date buttons
// even if no animation frame ran in between (e.g. a throttled background tab).
const refreshNow = () => {
  ui.update(performance.now());
  screens.update();
  tutorial.update();
  debug?.update();
};
window.addEventListener('pointerdown', () => queueMicrotask(refreshNow));
window.addEventListener('keydown', () => queueMicrotask(refreshNow));
// Browsers only allow audio after a gesture: the first click or key starts the sound engine.
window.addEventListener('pointerdown', () => game.audio.unlock(), { capture: true });
window.addEventListener('keydown', () => game.audio.unlock(), { capture: true });

resize();
new ResizeObserver(resize).observe(canvas);
refreshNow(); // draw the menu immediately rather than waiting for the first frame

// Heat overlay: hover a tile to see its °C (spec §9).
const hoverEl = byId('hover');
function updateHover(): void {
  const h = game.ui.hoverTile;
  const s = game.state;
  const show = game.ui.overlay === 'heat' && h && h.x >= 0 && h.y >= 0 && h.x < s.roomCols && h.y < s.roomRows;
  if (!show || !h) {
    hoverEl.style.display = 'none';
    return;
  }
  const t = s.temps[h.y * s.roomCols + h.x] ?? 0;
  const p = tileToScreen(game, h.x + 1, h.y);
  hoverEl.textContent = `${t.toFixed(1)}°C`;
  hoverEl.style.display = 'block';
  hoverEl.style.left = `${p.x + 4}px`;
  hoverEl.style.top = `${p.y}px`;
}

/** The room hum follows power load; fans follow cooling. Silent while paused or behind a screen. */
function updateAmbience(paused: boolean): void {
  const s = game.state;
  const running = !paused && s.speed > 0 && game.sessionActive;
  const load = s.power.capacity > 0 ? Math.min(1, s.power.draw / s.power.capacity) : 0;
  const fans = s.entities.filter((e) => e.kind === 'boxFan' || e.kind === 'fanWall' || e.kind === 'crac' || e.kind === 'chiller').length;
  game.audio.setAmbience(running ? 0.35 + 0.65 * load : 0, fans);
}

let last = performance.now();
function frame(now: number): void {
  const dt = now - last;
  last = now;
  const step = advance(acc, dt, game.state.speed);
  acc = step.acc;
  const paused = activeScreen(game) !== null; // nothing runs behind a menu or end screen
  for (let i = 0; i < step.ticks && game.state.speed > 0 && !paused; i++) game.runTicks(1);
  input.update(dt);
  updateAmbience(paused);
  renderCanvas(ctx, game, now);
  ui.update(now);
  screens.update();
  tutorial.update();
  updateHover();
  debug?.update();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
