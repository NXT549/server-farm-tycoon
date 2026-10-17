// DOM side panels: top bar, build menu, right-panel tabs, toasts.
// Panels are re-rendered from HTML strings, but only when the string changes (setHTML), and
// buttons act on pointerdown through delegated `data-act` handlers so re-renders can't eat clicks.
import { BALANCE } from '../balance';
import {
  addServer,
  addServerError,
  canExpand,
  expandCost,
  expandRoom,
  sellEntity,
  sellServer,
  sellValue,
  setSpeed,
} from '../actions';
import { BUILD_DEFS, BUILD_ORDER, SERVER_LABEL, isUnlocked, unlockText } from '../entities';
import { serverDraws, serverWatts } from '../sim/power';
import { formatClock, formatMoney, formatNumber, formatSignedMoney } from '../format';
import type { Game, Tab } from '../game';
import { allServers, findEntity, type Entity, type EntityKind, type GameState, type Server, type ServerKind, type Speed } from '../state';
import { PIP_COLORS } from './canvas';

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
  game.acts.build = (data) => startBuild(game, data.kind as EntityKind);
  game.acts.expand = () => game.dispatch(expandRoom(game.state));
  game.acts['add-server'] = (data) =>
    game.dispatch(addServer(game.state, Number(data.rack), data.kind as ServerKind, Number(data.slot)));
  game.acts['sell-server'] = (data) => game.dispatch(sellServer(game.state, Number(data.rack), Number(data.slot)));
  game.acts.sell = (data) => {
    if (game.dispatch(sellEntity(game.state, Number(data.id)))) game.ui.selectedId = null;
  };

  return {
    update(now: number) {
      if (game.ui.selectedId !== null && !findEntity(game.state, game.ui.selectedId)) game.ui.selectedId = null;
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

/** Enters build mode for `kind` (toggles off if already active). Shared by the build menu and hotkeys. */
export function startBuild(game: Game, kind: EntityKind): void {
  const { ui, state } = game;
  if (ui.buildKind === kind) {
    ui.buildKind = null;
    return;
  }
  const def = BALANCE.entities[kind];
  if (!isUnlocked(state, def.unlock)) return game.toast('warn', `${BUILD_DEFS[kind].label}: ${unlockText(def.unlock)}`);
  if (state.cash < def.cost) return game.toast('warn', `Not enough cash (${formatMoney(def.cost)} needed)`);
  ui.buildKind = kind;
}

function renderBuildMenu(game: Game): string {
  const s = game.state;
  const items = BUILD_ORDER.map((kind) => {
    const def = BUILD_DEFS[kind];
    const stats = BALANCE.entities[kind];
    const locked = !isUnlocked(s, stats.unlock);
    const poor = s.cash < stats.cost;
    const title = locked
      ? unlockText(stats.unlock)
      : `${def.label} — ${formatMoney(stats.cost)} · ${def.blurb}${poor ? ' (not enough cash)' : ''}`;
    const cls = ['build-btn', game.ui.buildKind === kind ? 'active' : '', locked || poor ? 'disabled' : ''].join(' ');
    return `<button class="${cls}" data-act="build" data-kind="${kind}" title="${esc(title)}">
      <span><span class="name">${def.label}</span><br><span class="meta">${locked ? '🔒 ' : ''}${formatMoney(stats.cost)}</span></span>
      <kbd>${def.hotkey}</kbd></button>`;
  }).join('');
  const maxed = !canExpand(s);
  const cost = expandCost(s);
  const expandTitle = maxed
    ? 'The room is at its maximum size'
    : `Adds ${BALANCE.room.expandCols} columns of floor on the right — ${formatMoney(cost)}${s.cash < cost ? ' (not enough cash)' : ''}`;
  return `<h3>Build</h3>${items}
    <h3 style="margin-top:14px">Room</h3>
    <button class="build-btn ${maxed || s.cash < cost ? 'disabled' : ''}" data-act="expand" title="${esc(expandTitle)}">
      <span><span class="name">Expand room →</span><br><span class="meta">${maxed ? 'Max size' : formatMoney(cost)}</span></span></button>
    <div class="hint-line">Shift+click places several.<br>Right-click or Esc cancels.</div>`;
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
      return renderInfo(game);
    case 'contracts':
      return `<div class="muted">Contracts arrive in Milestone 4.</div>`;
    case 'stats':
      return renderStats(game);
  }
}

function renderInfo(game: Game): string {
  const s = game.state;
  const e = game.ui.selectedId !== null ? findEntity(s, game.ui.selectedId) : undefined;
  if (!e) return `<div class="muted">Select something in the room to see its stats and actions.</div>`;
  const def = BUILD_DEFS[e.kind];
  const stats = BALANCE.entities[e.kind];
  const rows: [string, string][] = [];
  switch (e.kind) {
    case 'rack': {
      const servers = (e.slots ?? []).filter((x): x is Server => x !== null);
      const draw = servers.filter(serverDraws).reduce((a, x) => a + serverWatts(x), 0);
      const compute = servers.filter((x) => x.status === 'online').reduce((a, x) => a + BALANCE.servers[x.kind].compute, 0);
      rows.push(['Slots', `${servers.length} / ${stats.slots}`], ['Power', `${formatNumber(draw)}W`], ['Compute', `${compute}`]);
      break;
    }
    case 'fanWall':
    case 'crac':
      rows.push(
        ['Cooling', `${stats.cooling} per tile`],
        ['Radius', `${stats.radius} (${2 * stats.radius + 1}×${2 * stats.radius + 1})`],
        ['Power', `${formatNumber(stats.watts)}W`],
      );
      break;
    case 'pdu':
      rows.push(['Capacity', `+${formatNumber(stats.capacityW)}W`]);
      break;
    case 'ups':
      rows.push(['Power', `${formatNumber(stats.watts)}W`], ['Effect', 'Absorbs Power Flicker events']);
      break;
  }
  rows.push(['Tile', `${e.x}, ${e.y}`]);
  const kv = rows.map(([k, v]) => `<div class="k">${k}</div><div>${esc(v)}</div>`).join('');
  return `<div class="card"><div class="title">${def.label}</div><div class="kv">${kv}</div></div>
    ${e.kind === 'rack' ? renderSlots(game, e) : ''}
    <button class="danger" data-act="sell" data-id="${e.id}">Sell for +${formatMoney(sellValue(s, e.id))}</button>`;
}

const STATUS_TEXT: Record<Server['status'], string> = {
  online: 'online',
  tripped: 'tripped: no power',
  restarting: 'restarting',
  failed: 'failed',
  repairing: 'repairing',
};

function addButton(s: GameState, rack: Entity, slot: number, kind: ServerKind): string {
  const def = BALANCE.servers[kind];
  const err = addServerError(s, rack.id, kind);
  const title = err ?? `${SERVER_LABEL[kind]}: ${def.compute} compute, ${def.watts}W, ${def.heat} heat`;
  return `<button class="small ${err ? 'disabled' : ''}" data-act="add-server" data-rack="${rack.id}" data-slot="${slot}" data-kind="${kind}" title="${esc(title)}">
    + ${kind === 'basic' ? 'Basic' : 'Pro'} ${formatMoney(def.cost)}</button>`;
}

function renderSlots(game: Game, rack: Entity): string {
  const s = game.state;
  const slots = (rack.slots ?? [])
    .map((server, i) => {
      if (!server) {
        return `<div class="slot"><span class="pip" style="background:${PIP_COLORS.empty}"></span>
          <span class="grow muted">Empty</span>${addButton(s, rack, i, 'basic')}${addButton(s, rack, i, 'pro')}</div>`;
      }
      const def = BALANCE.servers[server.kind];
      const timer = server.timer > 0 ? ` (${server.timer}h)` : '';
      const refund = Math.round(def.cost * BALANCE.sellRefund);
      return `<div class="slot"><span class="pip" style="background:${PIP_COLORS[server.status]}"></span>
        <span class="grow">${server.kind === 'basic' ? 'Basic' : 'Pro'} · <span class="muted">${STATUS_TEXT[server.status]}${timer}</span></span>
        <button class="small" data-act="sell-server" data-rack="${rack.id}" data-slot="${i}" title="Refund 50%">Sell +${formatMoney(refund)}</button></div>`;
    })
    .join('');
  return `<div class="card"><div class="title">Servers</div>${slots}</div>`;
}

function computeAvailable(s: GameState): number {
  return allServers(s)
    .filter((p) => p.server.status === 'online')
    .reduce((a, p) => a + BALANCE.servers[p.server.kind].compute, 0);
}

function renderStats(game: Game): string {
  const s = game.state;
  const { draw, capacity, overloaded } = s.power;
  const pct = capacity > 0 ? Math.min(100, (100 * draw) / capacity) : 100;
  const available = computeAvailable(s);
  const used = Math.min(available, computeUsed(s));
  const cpct = available > 0 ? (100 * used) / available : 0;
  return `<div class="card"><div class="row"><span class="title">Power</span>
      <span class="mono ${overloaded ? 'neg' : ''}">${formatNumber(draw)} / ${formatNumber(capacity)}W</span></div>
      <div class="bar ${overloaded ? 'bad' : pct > 85 ? 'warn' : ''}"><div style="width:${pct}%"></div></div>
      ${overloaded ? '<div class="neg">Power overload: servers are tripping. Add a PDU.</div>' : ''}</div>
    <div class="card"><div class="row"><span class="title">Compute</span><span class="mono">${used} / ${available} used</span></div>
      <div class="bar"><div style="width:${cpct}%"></div></div></div>`;
}

/** Compute committed to active contracts this tick (contracts arrive in M4). */
function computeUsed(_s: GameState): number {
  return 0;
}
