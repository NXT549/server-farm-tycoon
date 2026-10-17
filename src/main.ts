// Bootstrap and game loop (spec §2): fixed-timestep sim via an accumulator, rendering on rAF.
import './style.css';
import type { ActionResult } from './actions';
import { createUiState, type Game } from './game';
import { attachInput } from './input';
import { advance } from './loop';
import { BALANCE } from './balance';
import { centerCamera, clampCamera, renderCanvas, tileToScreen } from './render/canvas';
import { byId, createUI } from './render/ui';
import { tick } from './sim/tick';
import { createInitialState, type SimEvent, type ToastLevel } from './state';
import type { DebugPanel } from './debug';

function newSeed(): number {
  // The shell picks the seed; the sim itself never reads the clock (CLAUDE.md hard rule 2).
  return (Date.now() ^ (performance.now() * 1000)) >>> 0;
}

const canvas = byId('room') as HTMLCanvasElement;
const ctx2d = canvas.getContext('2d');
if (!ctx2d) throw new Error('Canvas 2D not supported');
const ctx: CanvasRenderingContext2D = ctx2d;

const game: Game = {
  state: createInitialState(newSeed()),
  ui: createUiState(),
  acts: {},
  dispatch(r: ActionResult): boolean {
    if (!r.ok) {
      game.toast('warn', r.reason);
      return false;
    }
    game.state = r.state;
    if (r.warning) game.toast('warn', r.warning);
    return true;
  },
  runTicks(n: number) {
    for (let i = 0; i < n; i++) {
      const r = tick(game.state);
      game.state = r.state;
      consumeEvents(r.events);
    }
  },
  toast(level: ToastLevel, text: string) {
    const ui = game.ui;
    ui.toasts.push({ id: ui.nextToastId++, level, text, until: performance.now() + BALANCE.ui.toastMs });
    if (ui.toasts.length > BALANCE.ui.maxToasts) ui.toasts.shift();
  },
};

function consumeEvents(events: SimEvent[]): void {
  for (const ev of events) {
    if (ev.type === 'toast') game.toast(ev.level, ev.text);
    else if (ev.type === 'serverFailed') game.ui.flashes[ev.rackId] = performance.now() + BALANCE.ui.flashMs;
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
const input = attachInput(game, canvas, () => debug?.toggle());

// Refresh panels right after any input, so the next click always hits up-to-date buttons
// even if no animation frame ran in between (e.g. a throttled background tab).
const refreshNow = () => {
  ui.update(performance.now());
  debug?.update();
};
window.addEventListener('pointerdown', () => queueMicrotask(refreshNow));
window.addEventListener('keydown', () => queueMicrotask(refreshNow));

resize();
new ResizeObserver(resize).observe(canvas);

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

let acc = 0;
let last = performance.now();
function frame(now: number): void {
  const dt = now - last;
  last = now;
  const step = advance(acc, dt, game.state.speed);
  acc = step.acc;
  for (let i = 0; i < step.ticks && game.state.speed > 0; i++) game.runTicks(1);
  input.update(dt);
  renderCanvas(ctx, game, now);
  ui.update(now);
  updateHover();
  debug?.update();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
