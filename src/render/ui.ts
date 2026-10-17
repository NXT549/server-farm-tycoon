// DOM side panels: top bar, build menu, right-panel tabs, toasts.
// Panels are re-rendered from HTML strings, but only when the string changes (setHTML), and
// buttons act on pointerdown through delegated `data-act` handlers so re-renders can't eat clicks.
import { BALANCE } from '../balance';
import { setSpeed } from '../actions';
import { formatClock, formatMoney, formatNumber, formatSignedMoney } from '../format';
import type { Game, Tab } from '../game';
import type { Speed } from '../state';

const lastHTML = new WeakMap<Element, string>();

export function setHTML(el: Element, html: string): void {
  if (lastHTML.get(el) === html) return;
  lastHTML.set(el, html);
  el.innerHTML = html;
}

export function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing from index.html`);
  return el;
}

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export interface UI {
  update(now: number): void;
}

export function createUI(game: Game): UI {
  const top = byId('topbar');
  const left = byId('left');
  const tabs = byId('tabs');
  const panel = byId('panel');
  const toasts = byId('toasts');

  game.acts.speed = (data) => {
    const speed = Number(data.speed) as Speed;
    if (speed > 0) game.ui.lastSpeed = speed as 1 | 2 | 4;
    game.dispatch(setSpeed(game.state, speed));
  };
  game.acts.tab = (data) => {
    game.ui.tab = data.tab as Tab;
  };

  return {
    update(now: number) {
      setHTML(top, renderTopBar(game));
      setHTML(left, renderBuildMenu(game));
      setHTML(tabs, renderTabs(game));
      setHTML(panel, renderPanel(game));
      game.ui.toasts = game.ui.toasts.filter((t) => t.until > now);
      setHTML(toasts, game.ui.toasts.map((t) => `<div class="toast ${t.level}">${esc(t.text)}</div>`).join(''));
    },
  };
}

function renderTopBar(game: Game): string {
  const s = game.state;
  const hist = s.incomeHistory;
  const income = hist.length ? hist.reduce((a, b) => a + b, 0) / hist.length : 0;
  const uptime = s.uptimeHistory.length
    ? (100 * s.uptimeHistory.filter(Boolean).length) / s.uptimeHistory.length
    : 100;
  const speeds: Speed[] = [0, 1, 2, 4];
  const speedBtns = speeds
    .map(
      (sp) =>
        `<button class="small ${s.speed === sp ? 'active' : ''}" data-act="speed" data-speed="${sp}" title="${
          sp === 0 ? 'Pause (Space)' : `${sp}× (key ${sp === 4 ? 3 : sp})`
        }">${sp === 0 ? '⏸' : `${sp}×`}</button>`,
    )
    .join('');
  return `
    <div class="stat cash ${s.cash < 0 ? 'neg' : ''}">${formatMoney(s.cash)}</div>
    <div class="stat ${income >= 0 ? 'pos' : 'neg'}" title="Net income per tick (${BALANCE.economy.incomeAvgTicks}-tick average)">${formatSignedMoney(income)}/t</div>
    <div class="stat">${formatClock(s.tick)}</div>
    <div class="speeds">${speedBtns}</div>
    <div class="spacer"></div>
    <div class="stat"><span class="label">Rep</span>${Math.round(s.reputation)}</div>
    <div class="stat"><span class="label">Uptime</span>${Math.round(uptime)}%</div>
    <div class="stat ${s.power.overloaded ? 'neg' : ''}"><span class="label">⚡</span>${formatNumber(s.power.draw)} / ${formatNumber(s.power.capacity)}W</div>`;
}

function renderBuildMenu(_game: Game): string {
  return `<h3>Build</h3><div class="muted">Coming in Milestone 2.</div>`;
}

function renderTabs(game: Game): string {
  const tabs: [Tab, string][] = [
    ['info', 'Info'],
    ['contracts', 'Contracts'],
    ['stats', 'Stats'],
  ];
  return tabs
    .map(([t, label]) => `<button class="${game.ui.tab === t ? 'active' : ''}" data-act="tab" data-tab="${t}">${label}</button>`)
    .join('');
}

function renderPanel(game: Game): string {
  switch (game.ui.tab) {
    case 'info':
      return `<div class="muted">Select something in the room.</div>`;
    case 'contracts':
      return `<div class="muted">Contracts arrive in Milestone 4.</div>`;
    case 'stats':
      return `<div class="muted">Stats arrive in Milestone 3.</div>`;
  }
}
