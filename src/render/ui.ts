// DOM side panels: top bar, build menu, right-panel tabs, toasts.
// Panels are re-rendered from HTML strings, but only when the string changes (setHTML), and
// buttons act on pointerdown through delegated `data-act` handlers so re-renders can't eat clicks.
import { BALANCE } from '../balance';
import {
  acceptOffer,
  acceptOfferError,
  cancelContract,
  cutCable,
  cancelPenalty,
  addServer,
  addServerError,
  buyLicence,
  expandRack,
  expandRackError,
  expandRackPrice,
  nextRackSize,
  setRackJob,
  setRackJobError,
  salePoints,
  nextPointAt,
  sellCompanyError,
  buyUpgrade,
  buyUpgradeError,
  expandBlock,
  expandCost,
  expandTierBlocked,
  expandRoom,
  sellEntity,
  sellServer,
  dismissHints,
  dismissTip,
  repairCost,
  repairServer,
  failedServers,
  fillRack,
  fillRackError,
  fillRackPlan,
  repairAll,
  repairAllCost,
  serviceAll,
  serviceAllCost,
  loanAmount,
  loanOwed,
  repayLoan,
  takeLoan,
  takeLoanError,
  serviceRack,
  serviceRackCost,
  serviceRackError,
  wornRacks,
  partOpen,
  refitCost,
  serverRefund,
  setRackBuild,
  setRackBuildError,
  sellValue,
  setSpeed,
} from '../actions';
import { LOCATION_ICON, LOCATION_LABEL, locationEffects, PART_BLURB, PART_LABEL, PART_SLOT_LABEL, BUILD_DEFS, BUILD_ORDER, CLIENT_LABEL, CLIENT_RULE, JOB_BLURB, JOB_LABEL, SERVER_KINDS, SERVER_LABEL, SERVER_SHORT, UPGRADE_LABEL } from '../entities';
import { allocate, contractNeed, contractSlots, jobCompute, rackCompute } from '../sim/contracts';
import { effectiveMining, hostingCap, hostingServed, raidChance, scienceRep, trainingPayout, trainingRate, tradingHealthy, tradingMult } from '../sim/workloads';
import {
  MAX_TIER,
  coolingOf,
  effectivePay,
  effectiveTier,
  mods,
  modsWith,
  priceOf,
  tierDef,
  upgradePrice,
  type Mods,
} from '../sim/modifiers';
import { batteryCapacity, batteryCount, batteryMode, electricityRate, hourOf, tariffBand, tariffMult, tariffOn } from '../sim/energy';
import { ddosFactor, ddosLeak, defenceOf, filteredStrength, firewallCount, publicCompute } from '../sim/ddos';
import {
  LICENCE_IDS,
  availability,
  buyLicenceError,
  itemLabel,
  licenceOf,
  licencesOpenedAt,
  v03UnlockLines,
  upgradesOpenedAt,
  lockText,
  nextTier,
  tierGoals,
  tierLabel,
  type Goal,
} from '../sim/progression';
import { hottestTile } from '../sim/heat';
import { pue, serverDraws, serverWatts } from '../sim/power';
import { partDef, partIds, partPrice, placedStats, serverPriceIn } from '../sim/modifiers';
import { ACHIEVEMENTS } from '../sim/achievements';
import { formatClock, formatMoney, formatNumber, formatSignedMoney } from '../format';
import type { Game, Tab } from '../game';
import {
  findEntity,
  JOB_IDS,
  PART_SLOTS,
  rackBuild,
  rackJob,
  type PartSlot,
  type ServerBuild,
  type ClientType,
  type Entity,
  type Job,
  type EntityKind,
  type GameState,
  type ItemKind,
  type LicenceId,
  type Server,
  type ServerKind,
  type Speed,
  type Tier,
  type TipId,
  type UpgradeId,
  UPGRADE_IDS,
} from '../state';
import { clusterColor, entityThumb } from './art';
import { attachStudio, clusterRoleButtons, renderStudio } from './studio';
import { cableRefund, cablesOf, clusterOf, clusters, clusterTask, isNode, overheadOf, portsOf, rawClusterCompute } from '../sim/network';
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
  const hints = byId('hints');
  game.acts['dismiss-hints'] = () => game.dispatch(dismissHints(game.state));

  game.acts.speed = (data) => {
    const speed = Number(data.speed) as Speed;
    if (speed > 0) game.ui.lastSpeed = speed as 1 | 2 | 4;
    game.dispatch(setSpeed(game.state, speed));
  };
  game.acts.tab = (data) => {
    game.ui.tab = data.tab as Tab;
    game.ui.confirmCancelId = null;
  };
  game.acts['dismiss-tip'] = (data) => game.dispatch(dismissTip(game.state, data.id as TipId));
  game.acts.build = (data) => startBuild(game, data.kind as EntityKind);
  game.acts['cable-tool'] = () => toggleCableTool(game);
  attachStudio(game);
  game.acts['cut-cable'] = (data) => game.dispatch(cutCable(game.state, Number(data.id)));
  game.acts.expand = () => game.dispatch(expandRoom(game.state));
  game.acts['add-server'] = (data) => {
    const kind = data.kind as ServerKind;
    if (!openLicence(game, kind)) game.dispatch(addServer(game.state, Number(data.rack), kind, Number(data.slot)));
  };
  game.acts['expand-rack'] = (data) => game.dispatch(expandRack(game.state, Number(data.rack)));
  game.acts['set-job'] = (data) => game.dispatch(setRackJob(game.state, Number(data.rack), data.job as Job));
  game.acts['buy-licence'] = (data) => game.dispatch(buyLicence(game.state, data.id as LicenceId));
  game.acts['buy-upgrade'] = (data) => game.dispatch(buyUpgrade(game.state, data.id as UpgradeId));
  game.acts['repair-server'] = (data) => game.dispatch(repairServer(game.state, Number(data.rack), Number(data.slot)));
  game.acts['sell-server'] = (data) => game.dispatch(sellServer(game.state, Number(data.rack), Number(data.slot)));
  game.acts.accept = (data) => game.dispatch(acceptOffer(game.state, Number(data.id)));
  // Manual cancel is two-step in the panel: Cancel arms it, "Confirm cancel" applies it.
  game.acts['cancel-contract'] = (data) => {
    game.ui.confirmCancelId = Number(data.id);
  };
  game.acts['confirm-cancel'] = (data) => {
    game.ui.confirmCancelId = null;
    game.dispatch(cancelContract(game.state, Number(data.id)));
  };
  game.acts['keep-contract'] = () => {
    game.ui.confirmCancelId = null;
  };
  game.acts.sell = (data) => {
    const id = Number(data.id);
    // A rack with servers takes two presses (DESIGN §16.1): the first arms it.
    const hasServers = findEntity(game.state, id)?.slots?.some((x) => x !== null) ?? false;
    if (hasServers && game.ui.confirmSellId !== id) {
      game.ui.confirmSellId = id;
      return;
    }
    game.ui.confirmSellId = null;
    if (game.dispatch(sellEntity(game.state, id))) game.ui.selectedId = null;
  };
  game.acts['keep-entity'] = () => {
    game.ui.confirmSellId = null;
  };
  game.acts['fill-rack'] = (data) => {
    const kind = data.kind as ServerKind;
    if (!openLicence(game, kind)) game.dispatch(fillRack(game.state, Number(data.rack), kind));
  };
  game.acts['repair-all'] = () => game.dispatch(repairAll(game.state));
  game.acts['service-all'] = () => game.dispatch(serviceAll(game.state));
  game.acts['take-loan'] = () => game.dispatch(takeLoan(game.state));
  game.acts['repay-loan'] = () => game.dispatch(repayLoan(game.state));
  game.acts['service-rack'] = (data) => game.dispatch(serviceRack(game.state, Number(data.rack)));
  game.acts['set-part'] = (data) => {
    const rack = findEntity(game.state, Number(data.rack));
    if (!rack) return;
    const build = { ...rackBuild(rack), [data.slot as PartSlot]: data.part };
    game.dispatch(setRackBuild(game.state, rack.id, build as ServerBuild));
  };

  return {
    update(now: number) {
      if (game.ui.selectedId !== null && !findEntity(game.state, game.ui.selectedId)) game.ui.selectedId = null;
      if (game.ui.confirmSellId !== null && game.ui.confirmSellId !== game.ui.selectedId) game.ui.confirmSellId = null;
      if (game.ui.confirmCancelId !== null && !game.state.contracts.some((c) => c.id === game.ui.confirmCancelId)) {
        game.ui.confirmCancelId = null;
      }
      setHTML(top, renderTopBar(game, now));
      setHTML(left, renderBuildMenu(game));
      setHTML(tabs, renderTabs(game, now));
      setHTML(panel, renderPanel(game, now));
      setHTML(hints, renderHints(game));
      game.ui.toasts = game.ui.toasts.filter((t) => t.until > now);
      setHTML(toasts, game.ui.toasts.map((t) => `<div class="toast ${t.level}">${esc(t.text)}</div>`).join(''));
    },
  };
}

function renderTopBar(game: Game, now: number): string {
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
    <div class="stat cash ${s.cash < 0 ? 'neg' : ''}" title="Cash on hand. Buying never takes you below $0; power bills and penalties can.">${formatMoney(Math.floor(s.cash))}</div>
    <div class="stat ${income >= 0 ? 'pos' : 'neg'}" title="Net income per tick (${BALANCE.economy.incomeAvgTicks}-tick average)">${formatSignedMoney(income)}/t</div>
    <div class="stat" title="1 tick = 1 in-game hour">${formatClock(s.tick)}</div>
    ${renderPriceChip(s)}
    ${s.energy.solarW > 0 ? `<div class="stat solar-chip" title="Rooftop Solar is making ${formatNumber(s.energy.solarW)}W right now (up to ${formatNumber(mods(s).solarPeakW)}W at noon). It powers the room first; spare sun charges your batteries.">☀ ${(s.energy.solarW / 1000).toFixed(1)} kW</div>` : ''}
    ${s.events.active.map((e) => `<div class="stat warn-text event-chip" title="Server heat ×${BALANCE.events.heatwave.mult}">🔥 Heatwave ${e.ticksLeft}h</div>`).join('')}
    <div class="speeds">${speedBtns}</div>
    <div class="spacer"></div>
    <div class="stat" title="Reputation (0–100): higher means bigger contract offers. Earned by completing contracts and perfect-uptime days; lost when contracts are cancelled."><span class="label">Rep</span>${Math.round(s.reputation)}</div>
    ${renderTierChip(game, now)}
    ${jobCompute(s, 'botfarm') > 0 || s.botfarm.suspicion > 0 ? `<div class="stat ${s.botfarm.suspicion >= 50 ? 'warn-text' : 'job-botfarm'}" title="Bot farm suspicion: raids get likelier as it rises (${Math.round(raidChance(s) * 100)}% chance at midnight)">🕵 ${Math.round(s.botfarm.suspicion)}%</div>` : ''}
    ${renderRepairAll(s)}
    ${renderServiceAll(s)}
    ${renderLoanChip(s)}
    ${renderDdosChip(s)}
    ${s.meta.runs > 1 || s.meta.founderPoints > 0 ? `<div class="stat meta-chip" title="Founder Points: spend them on perks between companies (company #${s.meta.runs})">◆ ${s.meta.founderPoints}</div>` : ''}
    <div class="stat" title="Share of the last 24 hours in which every active contract was fully served"><span class="label">Uptime</span>${Math.round(uptime)}%</div>
    <div class="stat power-stat ${s.power.overloaded ? 'neg' : ''}" title="Power draw / capacity. Over capacity, the newest servers trip. Add a PDU (E) for +3,000W."><span class="label">⚡</span>${formatNumber(s.power.draw)} / ${formatNumber(s.power.capacity)}W</div>
    <button class="small" data-act="audio-mute" title="Sound ${game.audio.settings.muted ? 'off' : 'on'} (M to toggle; volumes in the menu)">${game.audio.settings.muted ? '🔇' : '🔊'}</button>
    <button class="small" data-act="open-handbook" title="Handbook: every system explained (B)">📖</button>
    <button class="small" data-act="open-menu" title="Save and open the menu">☰ Menu</button>`;
}

/** Top-bar Repair-all button while any server has failed (DESIGN §16.1). */
function renderRepairAll(s: GameState): string {
  const failed = failedServers(s).length;
  if (!failed) return '';
  const cost = repairAllCost(s);
  const poor = s.cash < cost;
  const title = `${failed} failed server${failed > 1 ? 's' : ''}. Repair all for ${formatMoney(cost)}${poor ? ' (cash covers only some: cheapest ids first)' : ''}`;
  return `<button class="small ${poor ? 'warn-text' : ''}" data-act="repair-all" title="${esc(title)}">🔧 ${failed} · ${formatMoney(cost)}</button>`;
}

/** Top-bar loan chip while a loan is being repaid (DESIGN §19.2). */
function kwh(wh: number): string {
  return (wh / 1000).toFixed(1);
}

/** v0.8 top-bar price chip (DESIGN §22.1): the price for the coming hour, and the battery pool. */
function renderPriceChip(s: GameState): string {
  const band = tariffBand(s);
  if (band === 'flat') return '';
  const E = BALANCE.energy;
  const hour = hourOf(s.tick);
  const next = band === 'night' ? E.nightUntil : band === 'peak' ? E.peakUntil : hour < E.peakFrom ? E.peakFrom : BALANCE.time.ticksPerDay;
  const label = band === 'night' ? '🌙 Night' : band === 'peak' ? '⚡ Peak' : '☀ Day';
  const title = `Electricity price ×${tariffMult(s)} until ${String(next % BALANCE.time.ticksPerDay).padStart(2, '0')}:00. Night ×${E.nightMult}, peak ${E.peakFrom}:00–${E.peakUntil}:00 ×${E.peakMult}. Battery Banks buy at night and power the room at peak.`;
  const cap = batteryCapacity(s);
  const battery = cap > 0 ? ` 🔋${Math.round((100 * s.energy.stored) / cap)}%` : '';
  return `<div class="stat price-chip ${band === 'peak' ? 'warn-text' : band === 'night' ? 'pos' : ''}" title="${esc(title)}">${label} ×${tariffMult(s)}${battery}</div>`;
}

function renderLoanChip(s: GameState): string {
  const loan = s.bank.loan;
  if (!loan) return '';
  const share = Math.round(BALANCE.bank.repayShare * 100);
  const title = `Bank loan: ${formatMoney(loan.owed)} left. The bank takes ${share}% of what you earn until it's paid (Upgrades tab).`;
  return `<div class="stat" title="${esc(title)}">🏦 ${formatMoney(loan.owed)}</div>`;
}

/** Top-bar Service-all button while any rack has a worn server (DESIGN §18.3). */
function renderServiceAll(s: GameState): string {
  const racks = wornRacks(s).length;
  if (!racks) return '';
  const cost = serviceAllCost(s);
  const poor = s.cash < cost;
  const title = `${racks} rack${racks > 1 ? 's' : ''} with worn servers that may fail. Service all for ${formatMoney(cost)}${poor ? ' (cash covers only some: most worn first)' : ''}`;
  return `<button class="small warn-text" data-act="service-all" title="${esc(title)}">🧰 ${racks} · ${formatMoney(cost)}</button>`;
}

/** Health bar for one server: 100% − wear, amber from the worn line (DESIGN §18.3). */
function healthBar(server: Server): string {
  const health = Math.round(100 * (1 - server.wear));
  const worn = server.wear >= BALANCE.wear.failFrom;
  const title = worn ? `Health ${health}%: worn, may fail. Service the rack.` : `Health ${health}%. Servers wear faster when hot.`;
  return `<span class="wear-bar ${worn ? 'worn' : ''}" title="${title}"><i style="width:${health}%"></i></span>`;
}

/** Top-bar DDoS chip: incoming (amber), leaking (red) or blocked (green) (DESIGN §15.4). */
function renderDdosChip(s: GameState): string {
  const m = mods(s);
  const def = Math.round(defenceOf(s, m));
  const inc = s.ddos.incoming;
  const act = s.ddos.active;
  if (act) {
    const eff = Math.round(filteredStrength(act.strength, m));
    const lost = Math.round((1 - ddosFactor(s, m)) * 100);
    const leak = ddosLeak(s, m) > 0;
    const title = `DDoS attack: ${eff} against your defence of ${def}, ${act.ticksLeft}h left. ${leak ? `Public services are down ${lost}%. Switch racks to DDoS Shield or build Firewalls (X).` : 'Fully absorbed: hold it to the end for +rep.'}`;
    return `<div class="stat ddos-chip ${leak ? 'neg' : 'pos'}" title="${esc(title)}">${leak ? `⚠ DDoS −${lost}%` : '🛡 Blocked'} ${act.ticksLeft}h</div>`;
  }
  if (inc) {
    const eff = Math.round(filteredStrength(inc.strength, m));
    const hrs = Math.max(0, inc.startsAt - s.tick);
    const title = `Threat intel: a DDoS attack of ${eff} in ${hrs}h. Your defence: ${def}. Firewalls (X) and DDoS Shield racks absorb it.`;
    return `<div class="stat ddos-chip ${def >= eff ? 'pos' : 'warn-text'}" title="${esc(title)}">🛡 DDoS in ${hrs}h · ${eff} vs ${def}</div>`;
  }
  return '';
}

function goalText(g: Goal): string {
  const fmt = (n: number) => (g.kind === 'lifetime' ? formatMoney(Math.floor(n)) : formatNumber(Math.floor(n)));
  return `${fmt(Math.min(g.have, g.need))} / ${fmt(g.need)}`;
}

function renderTierChip(game: Game, now: number): string {
  const s = game.state;
  const tier = effectiveTier(s);
  const next = nextTier(s);
  const title = next
    ? [
        `${tierLabel(tier)}. Next: ${tierLabel(next)}`,
        ...tierGoals(s, next).map((g) => `${g.met ? '✓' : '·'} ${g.label} ${goalText(g)}`),
        'Open the Progress tab for details.',
      ].join('\n')
    : `${tierLabel(tier)}: the top tier`;
  const glow = now < game.ui.tierGlowUntil ? 'glow' : '';
  const loc = s.location === 'hometown' ? '' : `<div class="stat loc-chip" title="${esc(`${LOCATION_LABEL[s.location]}: ${locationEffects(s.location).join(', ')}`)}">${LOCATION_ICON[s.location]}</div>`;
  return `${loc}<div class="stat tier-chip ${glow}" title="${esc(title)}">T${tier} ${tierDef(tier).name}</div>`;
}

/**
 * Licence-locked item: opens the Progress tab and highlights its licence row (DESIGN §13.3).
 * Returns true if it did, so the caller skips the action.
 */
function openLicence(game: Game, item: ItemKind): boolean {
  const avail = availability(game.state, item);
  const id = licenceOf(item);
  if (avail.ok || avail.reason !== 'licence' || id === null) return false;
  game.ui.tab = 'progress';
  game.ui.buildKind = null;
  game.ui.highlightLicence = { id, until: performance.now() + BALANCE.ui.highlightMs };
  game.toast('info', `${itemLabel(item)} needs a licence: ${formatMoney(avail.cost)}`);
  return true;
}

/** Enters build mode for `kind` (toggles off if already active). Shared by the build menu and hotkeys. */
/** v0.9 cable tool on or off (K, or the Cable button). Leaves build mode (DESIGN §23.1). */
export function toggleCableTool(game: Game): void {
  game.ui.cableMode = !game.ui.cableMode;
  game.ui.cableFrom = null;
  game.ui.buildKind = null;
}

export function startBuild(game: Game, kind: EntityKind): void {
  const { ui, state } = game;
  ui.cableMode = false;
  ui.cableFrom = null;
  if (ui.buildKind === kind) {
    ui.buildKind = null;
    return;
  }
  if (openLicence(game, kind)) return;
  const avail = availability(state, kind);
  if (!avail.ok) return game.toast('warn', `${BUILD_DEFS[kind].label}: ${lockText(avail)}`);
  const price = priceOf(state, kind);
  if (state.cash < price) return game.toast('warn', `Not enough cash (${formatMoney(price)} needed)`);
  ui.buildKind = kind;
}

function renderBuildMenu(game: Game): string {
  const s = game.state;
  const items = BUILD_ORDER.map((kind) => {
    const def = BUILD_DEFS[kind];
    const price = priceOf(s, kind);
    const avail = availability(s, kind);
    const poor = s.cash < price;
    const title = !avail.ok
      ? `${def.label}: ${lockText(avail)}`
      : `${def.label} — ${formatMoney(price)} · ${blurbOf(s, kind)}${poor ? ' (not enough cash)' : ''}`;
    const meta = avail.ok ? formatMoney(price) : avail.reason === 'tier' ? `🔒 Tier ${avail.tier}` : '🔒 Licence';
    const cls = ['build-btn', game.ui.buildKind === kind ? 'active' : '', !avail.ok || poor ? 'disabled' : ''].join(' ');
    return `<button class="${cls}" data-act="build" data-kind="${kind}" title="${esc(title)}">
      <img class="thumb" src="${entityThumb(kind)}" alt="" draggable="false">
      <span class="grow"><span class="name">${def.label}</span><br><span class="meta">${meta}</span></span>
      <kbd>${def.hotkey}</kbd></button>`;
  }).join('');
  const block = expandBlock(s);
  const maxed = block !== null;
  const tierCapped = expandTierBlocked(s);
  const cost = expandCost(s);
  const expandTitle = block
    ? block
    : `Adds ${BALANCE.room.expandCols} columns of floor on the right — ${formatMoney(cost)}${s.cash < cost ? ' (not enough cash)' : ''}`;
  const NC = BALANCE.network.cable;
  const cable = `<button class="build-btn ${game.ui.cableMode ? 'active' : ''}" data-act="cable-tool" title="${esc(`Cable: link racks and Network Switches into a cluster. ${formatMoney(NC.base)} + ${formatMoney(NC.perTile)} per tile, up to ${NC.maxTiles} tiles. Click one, then the next.`)}">
      <span class="thumb cable-thumb">🔌</span>
      <span class="grow"><span class="name">Cable</span><br><span class="meta">${formatMoney(NC.base)} + ${formatMoney(NC.perTile)}/tile</span></span>
      <kbd>K</kbd></button>`;
  return `<h3>Build</h3>${items}${cable}
    <h3 style="margin-top:14px">Room</h3>
    <button class="build-btn ${maxed || s.cash < cost ? 'disabled' : ''}" data-act="expand" title="${esc(expandTitle)}">
      <span><span class="name">Expand room →</span><br><span class="meta">${tierCapped !== null ? `🔒 Tier ${tierCapped}` : maxed ? 'Max size' : formatMoney(cost)}</span></span></button>
    <div class="hint-line">Shift+click places several.<br>Right-click or Esc cancels.</div>`;
}

function renderTabs(game: Game, now: number): string {
  const tabs: [Tab, string][] = [
    ['info', 'Info'],
    ['studio', '🎮 Studio'],
    ['contracts', 'Contracts'],
    ['progress', 'Progress'],
    ['upgrades', 'Upgrades'],
    ['stats', 'Stats'],
  ];
  const glow = now < game.ui.tierGlowUntil;
  return tabs
    .map(([t, label]) => {
      const cls = [game.ui.tab === t ? 'active' : '', glow && t === 'progress' ? 'glow' : ''].join(' ');
      return `<button class="${cls}" data-act="tab" data-tab="${t}">${label}</button>`;
    })
    .join('');
}

function renderPanel(game: Game, now: number): string {
  switch (game.ui.tab) {
    case 'info':
      return renderInfo(game);
    case 'studio':
      return renderStudio(game);
    case 'contracts':
      return renderContracts(game);
    case 'progress':
      return renderProgress(game, now);
    case 'upgrades':
      return renderUpgrades(game);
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
      const draw = servers.filter(serverDraws).reduce((a, x) => a + serverWatts(s, x, e), 0);
      const compute = formatNumber(rackCompute(s, e));
      const temp = s.temps[e.y * s.roomCols + e.x] ?? BALANCE.heat.ambient;
      rows.push(['Job', JOB_LABEL[rackJob(e)]], ['Slots', `${servers.length} / ${(e.slots ?? []).length}`], ['Power', `${formatNumber(draw)}W`], ['Compute', `${compute}`], ['Temp', `${temp.toFixed(1)}°C`]);
      break;
    }
    case 'fanWall':
    case 'crac':
    case 'chiller':
      rows.push(
        ['Cooling', `${trim(coolingOf(s, e.kind))} per tile`],
        ['Radius', `${stats.radius} (${2 * stats.radius + 1}×${2 * stats.radius + 1})`],
        ['Power', `${formatNumber(stats.watts)}W`],
      );
      break;
    case 'pdu':
    case 'substation':
      rows.push(['Capacity', `+${formatNumber(stats.capacityW)}W`]);
      break;
    case 'ups':
      rows.push(['Power', `${formatNumber(stats.watts)}W`], ['Effect', 'Absorbs Power Flicker events']);
      break;
    case 'battery': {
      const cap = batteryCapacity(s);
      const mode = batteryMode(s);
      const w = Math.abs(s.energy.batteryW);
      rows.push(
        ['Stored', `${kwh(s.energy.stored)} / ${kwh(cap)} kWh (${cap > 0 ? Math.round((100 * s.energy.stored) / cap) : 0}%)`],
        ['Now', mode === 'charging' ? `charging at ${formatNumber(w)}W` : mode === 'discharging' ? `powering the room at ${formatNumber(w)}W` : 'idle'],
        ['Batteries', `${batteryCount(s)} · up to ${formatNumber(batteryCount(s) * BALANCE.energy.battery.rateW)}W`],
        ['Saved', `${formatMoney(s.energy.saved)} this company`],
      );
      break;
    }
    case 'netSwitch':
      rows.push(['Ports', `${cablesOf(s, e.id).length} / ${portsOf(e.kind)} used`], ['Power', `${formatNumber(stats.watts)}W`]);
      break;
    case 'firewall':
      rows.push(['Power', `${formatNumber(stats.watts)}W`], ['Absorbs', `${BALANCE.ddos.firewallAbsorb} attack units`], ['All defence', formatNumber(defenceOf(s))]);
      break;
  }
  rows.push(['Tile', `${e.x}, ${e.y}`]);
  const kv = rows.map(([k, v]) => `<div class="k">${k}</div><div>${esc(v)}</div>`).join('');
  return `<div class="card"><div class="title">${def.label}</div><div class="kv">${kv}</div></div>
    ${isNode(e.kind) ? renderClusterCard(s, e) : ''}
    ${e.kind === 'rack' ? renderRackControls(s, e) + renderRackBuild(s, e) + renderSlots(game, e) : ''}
    ${game.ui.confirmSellId === e.id
      ? `<div class="card"><div class="warn-text">Sell this rack and all its servers for +${formatMoney(sellValue(s, e.id))}?</div>
          <div class="row" style="margin-top:6px"><button class="danger" data-act="sell" data-id="${e.id}">Confirm sell</button><button data-act="keep-entity">Keep it</button></div></div>`
      : `<button class="danger" data-act="sell" data-id="${e.id}">Sell for +${formatMoney(sellValue(s, e.id))}</button>`}`;
}

/** v0.9 Cluster card (DESIGN §23.1): what this rack or switch is linked to, and its cables. */
function renderClusterCard(s: GameState, e: Entity): string {
  const all = clusters(s);
  const c = clusterOf(s, e.id, all);
  const cables = cablesOf(s, e.id)
    .map((cb) => {
      const other = findEntity(s, cb.a === e.id ? cb.b : cb.a);
      const name = other ? `${BUILD_DEFS[other.kind].label} (${other.x}, ${other.y})` : '?';
      return `<div class="row"><span>🔌 ${esc(name)}</span><button class="small" data-act="cut-cable" data-id="${cb.id}" title="Cut this cable: +${formatMoney(cableRefund(s, cb))}">✂ Cut</button></div>`;
    })
    .join('');
  if (!c) return `<div class="card"><div class="title">Network</div><div class="muted">No rack linked yet. Press <kbd>K</kbd> (🔌 Cable), click this switch, then a rack.</div>${cables}</div>`;
  const raw = rawClusterCompute(s, c);
  const oh = overheadOf(c);
  const task = clusterTask(s, c);
  const name = task?.kind === 'dev' ? s.studio.projects.find((p) => p.id === task.id)?.title : task?.kind === 'live' ? s.studio.games.find((g) => g.id === task.id)?.title : undefined;
  const work = task === null ? 'Contracts' : `${task.kind === 'dev' ? '🔨 Developing' : '🎮 Hosting'} ${esc(name ?? '?')}`;
  const lone = c.racks.length === 1 && c.switches.length === 0;
  return `<div class="card cluster-card"><div class="row"><span class="title"><span class="cluster-dot" style="background:${clusterColor(c.id)}"></span>Cluster #${c.id}</span>
      <span class="muted">${c.racks.length} rack${c.racks.length === 1 ? '' : 's'}${c.switches.length ? ` · ${c.switches.length} switch${c.switches.length === 1 ? '' : 'es'}` : ''}</span></div>
    <div class="kv"><div class="k">Compute</div><div>${formatNumber(raw * (1 - oh))}${oh > 0 ? ` <span class="warn-text">(−${Math.round(oh * 100)}% network, ${c.diameter} hops)</span>` : ''}</div>
      <div class="k">Work</div><div>${work}</div></div>
    ${e.kind === 'rack' ? clusterRoleButtons(s, c.id) : ''}
    ${lone ? '<div class="muted">Press <kbd>K</kbd> (🔌 Cable) to link this rack to others: linked racks pool their compute into one cluster.</div>' : ''}
    ${cables}</div>`;
}

const STATUS_TEXT: Record<Server['status'], string> = {
  online: 'online',
  tripped: 'tripped: no power',
  restarting: 'restarting',
  failed: 'failed',
  repairing: 'repairing',
};

function addButton(s: GameState, rack: Entity, slot: number, kind: ServerKind): string {
  const st = placedStats(s, kind, rack);
  const err = addServerError(s, rack.id, kind);
  const title = err ?? `${SERVER_LABEL[kind]} with this rack's build: ${trim(st.compute)} compute, ${st.watts}W, ${trim(st.heat)} heat`;
  return `<button class="small ${err ? 'disabled' : ''}" data-act="add-server" data-rack="${rack.id}" data-slot="${slot}" data-kind="${kind}" title="${esc(title)}">
    + ${SERVER_SHORT[kind]} ${availability(s, kind).ok ? formatMoney(serverPriceIn(s, kind, rack)) : '🔒'}</button>`;
}

/** Basic and Pro always show; later kinds appear once their tier is reached, to keep slot rows short. */
function showServerButton(s: GameState, kind: ServerKind): boolean {
  if (kind === 'basic' || kind === 'pro') return true;
  const a = availability(s, kind);
  return a.ok || a.reason !== 'tier';
}

function renderSlots(game: Game, rack: Entity): string {
  const s = game.state;
  const slots = (rack.slots ?? [])
    .map((server, i) => {
      if (!server) {
        return `<div class="slot"><span class="pip" style="background:${PIP_COLORS.empty}"></span>
          <span class="grow muted">Empty</span>${SERVER_KINDS.filter((k) => showServerButton(s, k)).map((k) => addButton(s, rack, i, k)).join('')}</div>`;
      }
      const timer = server.timer > 0 ? ` (${server.timer}h)` : '';
      const refund = serverRefund(s, server.kind, rack);
      return `<div class="slot"><span class="pip" style="background:${PIP_COLORS[server.status]}"></span>
        <span class="grow">${SERVER_SHORT[server.kind]} · <span class="muted">${STATUS_TEXT[server.status]}${timer}</span></span>
        ${healthBar(server)}
        ${server.status === 'failed' ? repairButton(s, rack, i, server) : ''}
        <button class="small" data-act="sell-server" data-rack="${rack.id}" data-slot="${i}" title="Refund 50%">Sell +${formatMoney(refund)}</button></div>`;
    })
    .join('');
  return `<div class="card"><div class="row"><span class="title">Servers</span>${serviceButton(s, rack)}</div>${slots}</div>`;
}

/** Service the whole rack: resets wear on working servers, no downtime (DESIGN §18.2). */
function serviceButton(s: GameState, rack: Entity): string {
  const cost = serviceRackCost(s, rack.id);
  if (cost <= 0) return '';
  const err = serviceRackError(s, rack.id);
  return `<button class="small ${err ? 'disabled' : ''}" data-act="service-rack" data-rack="${rack.id}" title="${esc(err ?? 'Service every working server: health back to 100%, no downtime')}">🧰 Service ${formatMoney(cost)}</button>`;
}

function repairButton(s: GameState, rack: Entity, slot: number, server: Server): string {
  const cost = repairCost(s, server.kind);
  const poor = s.cash < cost;
  const title = poor ? `Not enough cash (${formatMoney(cost)} needed)` : `Repair: ${formatMoney(cost)}, ${mods(s).repairTicks} hours`;
  return `<button class="small ${poor ? 'disabled' : ''}" data-act="repair-server" data-rack="${rack.id}" data-slot="${slot}" title="${title}">Repair ${formatMoney(cost)}</button>`;
}

/** Product of every part's multiplier in a build, for a job (summary line). */
function buildMults(build: ServerBuild, job: Job): { compute: number; watts: number; heat: number } {
  let compute = 1;
  let watts = 1;
  let heat = 1;
  for (const slot of PART_SLOTS) {
    const def = partDef(slot, build[slot]);
    compute *= def.compute[job] ?? 1;
    watts *= def.watts;
    heat *= def.heat;
  }
  return { compute, watts, heat };
}

function mult(x: number): string {
  return `×${x.toFixed(2)}`;
}

/** The rack's build: one row of part buttons per slot (DESIGN §17.1). */
function renderRackBuild(s: GameState, rack: Entity): string {
  const build = rackBuild(rack);
  const job = rackJob(rack);
  const servers = (rack.slots ?? []).filter((x) => x !== null).length;
  const rows = PART_SLOTS.map((slot) => {
    const buttons = partIds(slot)
      .map((id) => {
        const current = build[slot] === id;
        const next = { ...build, [slot]: id } as ServerBuild;
        const def = partDef(slot, id);
        const open = partOpen(s, slot, id);
        const err = current ? null : setRackBuildError(s, rack.id, next);
        const cost = current ? 0 : refitCost(s, rack.id, next);
        const here = def.compute[job] ?? 1;
        const effect = `Here (${JOB_LABEL[job]}): ${mult(here)} compute, ${mult(def.watts)} power, ${mult(def.heat)} heat per server`;
        const price = partPrice(s, 'basic', slot, id);
        const title = current
          ? `Fitted. ${PART_BLURB[id]}. ${effect}`
          : (err ?? `${PART_BLURB[id]}. ${effect}. ${servers ? `Refit ${servers} server${servers > 1 ? 's' : ''}: ${cost >= 0 ? formatMoney(cost) : `+${formatMoney(-cost)} back`}. ` : ''}New servers cost more with it (${formatMoney(price)} on a Basic). Refitting reboots the rack.`);
        const label = !open ? `🔒 ${PART_LABEL[id]}` : current || !servers || cost === 0 ? PART_LABEL[id] : `${PART_LABEL[id]} ${cost > 0 ? formatMoney(cost) : `+${formatMoney(-cost)}`}`;
        return `<button class="small ${current ? 'active' : ''} ${err && !current ? 'disabled' : ''}" data-act="set-part" data-rack="${rack.id}" data-slot="${slot}" data-part="${id}" title="${esc(title)}">${esc(label)}</button>`;
      })
      .join('');
    return `<div class="part-row"><span class="muted">${PART_SLOT_LABEL[slot]}</span><div class="part-buttons">${buttons}</div></div>`;
  }).join('');
  const m = buildMults(build, job);
  return `<div class="card"><div class="row"><span class="title">Build</span><span class="mono" title="Every server in this rack, for its current job">${mult(m.compute)} compute · ${mult(m.watts)} W · ${mult(m.heat)} heat</span></div>
    ${rows}<div class="muted" style="font-size:12px">Every server in this rack gets these parts. Refitting reboots them.</div></div>`;
}

/** Rack size and job (DESIGN §14.1, §14.2, §14.5). */
function renderRackControls(s: GameState, rack: Entity): string {
  const step = nextRackSize(s, rack.id);
  const expandErr = expandRackError(s, rack.id);
  const expand = step
    ? `<button class="small ${expandErr ? 'disabled' : ''}" data-act="expand-rack" data-rack="${rack.id}" title="${esc(expandErr ?? `More servers on one tile: more heat there too`)}">Expand to ${step.slots} slots · ${formatMoney(expandRackPrice(s, rack.id) ?? 0)}</button>`
    : '<span class="muted">Largest size</span>';
  const current = rackJob(rack);
  const jobs = JOB_IDS.map((job) => {
    const err = job === current ? null : setRackJobError(s, rack.id, job);
    const locked = err?.startsWith('Reach');
    const label = locked ? `🔒 ${JOB_LABEL[job]}` : JOB_LABEL[job];
    const title = job === current ? `Current job. ${JOB_BLURB[job]}` : (err ?? `${JOB_BLURB[job]}. Switching reboots the rack's servers.`);
    return `<button class="${job === current ? 'active' : ''} ${err ? 'disabled' : ''}" data-act="set-job" data-rack="${rack.id}" data-job="${job}" title="${esc(title)}">${label}</button>`;
  }).join('');
  const empty = (rack.slots ?? []).filter((x) => x === null).length;
  const fills = empty >= 2
    ? SERVER_KINDS.filter((k) => showServerButton(s, k))
        .map((k) => {
          const err = fillRackError(s, rack.id, k);
          const plan = fillRackPlan(s, rack.id, k);
          const label = err ? `Fill ${SERVER_SHORT[k]}` : `Fill ${plan.count}× ${SERVER_SHORT[k]} · ${formatMoney(plan.cost)}`;
          const title = err ?? `Adds ${plan.count} ${SERVER_LABEL[k]}${plan.count > 1 ? 's' : ''} to the empty slots${plan.count < empty ? ' (as many as your cash allows)' : ''}`;
          return `<button class="small ${err && !err.startsWith(SERVER_LABEL[k]) ? 'disabled' : ''}" data-act="fill-rack" data-rack="${rack.id}" data-kind="${k}" title="${esc(title)}">${esc(label)}</button>`;
        })
        .join('')
    : '';
  return `<div class="card"><div class="row"><span class="title">Rack</span>${expand}</div>
    ${fills ? `<div class="fill-buttons">${fills}</div>` : ''}
    <div class="muted" style="margin-top:6px">Job: ${esc(JOB_BLURB[current])}</div>
    <div class="job-buttons">${jobs}</div></div>`;
}

// ---- History charts (DESIGN §16.2) ----

const CHART_W = 100;
const CHART_H = 34;

/** SVG points for `values` scaled to [0, max], oldest on the left, newest at the right edge. */
function chartPoints(values: readonly number[], max: number, len: number): string {
  const n = Math.max(2, len);
  const off = n - values.length;
  return values.map((v, i) => `${(((off + i) / (n - 1)) * CHART_W).toFixed(1)},${(CHART_H - 1 - (Math.min(v, max) / max) * (CHART_H - 2)).toFixed(1)}`).join(' ');
}

/** A closed area under `top`, down to `base` (stacked) or to the axis. */
function areaPath(top: readonly number[], base: readonly number[] | null, max: number, len: number): string {
  if (top.length < 2) return '';
  const upper = chartPoints(top, max, len).split(' ');
  let lower: string[];
  if (base) {
    lower = chartPoints(base, max, len).split(' ').reverse();
  } else {
    const x = (p: string | undefined) => (p ?? '0,0').split(',')[0];
    lower = [`${x(upper[upper.length - 1])},${CHART_H}`, `${x(upper[0])},${CHART_H}`];
  }
  return `M${[...upper, ...lower].join(' L')} Z`;
}

function guide(value: number, max: number, cls: string): string {
  const y = (CHART_H - 1 - (Math.min(value, max) / max) * (CHART_H - 2)).toFixed(1);
  return `<line class="${cls}" x1="0" x2="${CHART_W}" y1="${y}" y2="${y}" />`;
}

function chart(body: string): string {
  return `<svg class="chart" viewBox="0 0 ${CHART_W} ${CHART_H}" preserveAspectRatio="none">${body}</svg>`;
}

/** Income, power and heat over the last 72 ticks, plus PUE. */
function renderHistory(game: Game): string {
  const h = game.ui.history;
  const s = game.state;
  const len = BALANCE.ui.historyTicks;
  if (h.draw.length < 2) return `<div class="card"><div class="title">History</div><div class="muted">Charts fill in as the clock runs.</div></div>`;
  const total = h.contracts.map((c, i) => c + (h.jobs[i] ?? 0));
  const incMax = Math.max(1, ...total) * 1.1;
  const incNow = total[total.length - 1] ?? 0;
  const pwrMax = Math.max(1, ...h.capacity, ...h.draw) * 1.05;
  const H = BALANCE.heat;
  const tMax = Math.max(H.crit + 5, ...h.hottest);
  const hotNow = h.hottest[h.hottest.length - 1] ?? H.ambient;
  const p = pue(s);
  const pueText = p === null ? 'n/a' : p.toFixed(2);
  const pueCls = p === null ? '' : p <= 1.3 ? 'pos' : p <= 1.6 ? 'warn-text' : 'neg';
  return `<div class="card"><div class="title">History · last ${len / BALANCE.time.ticksPerDay} days</div>
    <div class="row"><span>Income <span class="legend contracts">contracts</span> <span class="legend jobs">jobs</span></span><span class="mono">${formatMoney(incNow, 0)}/t</span></div>
    ${chart(`<path class="area-contracts" d="${areaPath(h.contracts, null, incMax, len)}" /><path class="area-jobs" d="${areaPath(total, h.contracts, incMax, len)}" />`)}
    <div class="row" title="Solid: power draw. Dashed: capacity."><span>Power</span><span class="mono">${formatNumber(s.power.draw)} / ${formatNumber(s.power.capacity)}W</span></div>
    ${chart(`<polyline class="line-cap" points="${chartPoints(h.capacity, pwrMax, len)}" /><polyline class="line-draw" points="${chartPoints(h.draw, pwrMax, len)}" />`)}
    <div class="row"><span>Hottest tile</span><span class="mono ${hotNow > H.crit ? 'neg' : hotNow > H.warn ? 'warn-text' : ''}">${hotNow.toFixed(1)}°C</span></div>
    ${chart(`${guide(H.warn, tMax, 'guide-warn')}${guide(H.crit, tMax, 'guide-crit')}<polyline class="line-heat" points="${chartPoints(h.hottest, tMax, len)}" />`)}
    ${renderEnergyChart(game, len)}
    <div class="row" title="Power Usage Effectiveness: total draw ÷ server draw. 1.00 means every watt reaches a server; cooling, Firewalls and the UPS add overhead. Real data centres aim for 1.1–1.5."><span>PUE</span><span class="mono ${pueCls}">${pueText}</span></div></div>`;
}

/** v0.8 Energy chart (DESIGN §22.5): draw, what the grid supplied, and Rooftop Solar. */
function renderEnergyChart(game: Game, len: number): string {
  const s = game.state;
  const h = game.ui.history;
  if (!tariffOn(s) && batteryCount(s) === 0 && mods(s).solarPeakW === 0) return '';
  const max = Math.max(1, ...h.draw, ...h.grid, ...h.solar) * 1.05;
  return `<div class="row" title="How your power was paid for: draw (all your machines), grid (what you bought; batteries charging add to it, discharging takes from it) and solar."><span>Energy <span class="legend draw">draw</span> <span class="legend grid">grid</span> <span class="legend solar">solar</span></span><span class="mono">saved ${formatMoney(s.energy.saved)}</span></div>
    ${chart(`<path class="area-solar" d="${areaPath(h.solar, null, max, len)}" /><polyline class="line-draw" points="${chartPoints(h.draw, max, len)}" /><polyline class="line-grid" points="${chartPoints(h.grid, max, len)}" />`)}`;
}

/** Inline SVG sparkline of the coin price. */
function sparkline(values: readonly number[]): string {
  if (values.length < 2) return '';
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(30 - ((v - min) / span) * 28).toFixed(1)}`).join(' ');
  return `<svg class="spark" viewBox="0 0 100 32" preserveAspectRatio="none"><polyline points="${pts}" /></svg>`;
}

/** Jobs card for the Stats tab (DESIGN §14.5). Only shows once some job besides contracts is open. */
function renderJobs(s: GameState): string {
  const open = JOB_IDS.filter((j) => j !== 'contracts' && effectiveTier(s) >= BALANCE.jobs[j].tier);
  if (!open.length) return '';
  const m = mods(s);
  const rows = JOB_IDS.filter((j) => j === 'contracts' || open.includes(j))
    .map((j) => {
      const c = jobCompute(s, j, m);
      const tail = j === 'shield' ? `absorbs ${formatNumber(c * BALANCE.ddos.shieldPerCompute)}` : `${formatMoney(s.jobIncome[j], 2)}/t`;
      return `<div class="k ${j === 'contracts' ? '' : `job-${j}`}">${JOB_LABEL[j]}</div><div>${formatNumber(c)} compute · ${tail}</div>`;
    })
    .join('');
  const hist = s.market.history;
  const prev = hist.length > 1 ? (hist[hist.length - 2] ?? s.market.price) : s.market.price;
  const trend = s.market.price > prev ? '<span class="pos">▲</span>' : s.market.price < prev ? '<span class="neg">▼</span>' : '';
  const mining = jobCompute(s, 'mining', m);
  const eff = mining > 0 ? ` · ${Math.round((100 * effectiveMining(mining)) / mining)}% efficient` : '';
  return `<div class="card"><div class="title">Jobs</div><div class="kv">${rows}</div>
    ${open.includes('mining') ? `<div class="row" style="margin-top:6px"><span class="job-mining">Coin price</span><span class="mono">${trend} ${formatMoney(s.market.price, 3)} per compute${eff}</span></div>${sparkline(hist)}` : ''}
    ${open.includes('hosting') ? renderHostingStats(s, m) : ''}
    ${open.includes('botfarm') ? renderBotfarmStats(s) : ''}
    ${open.includes('science') ? renderScienceStats(s, m) : ''}
    ${open.includes('training') ? renderTrainingStats(s, m) : ''}
    ${open.includes('trading') ? renderTradingStats(s, m) : ''}</div>`;
}

/** Defence card (DESIGN §15.4): from the tier attacks start at. */
function renderDefence(s: GameState): string {
  const D = BALANCE.ddos;
  if (effectiveTier(s) < D.fromTier && !s.ddos.incoming && !s.ddos.active) return '';
  const m = mods(s);
  const fw = firewallCount(s) * D.firewallAbsorb;
  const shield = jobCompute(s, 'shield', m) * D.shieldPerCompute;
  const pub = publicCompute(s, m);
  const typical = `${formatNumber(Math.round(filteredStrength(pub * D.fracMin, m)))}–${formatNumber(Math.round(filteredStrength(pub * D.fracMax, m)))}`;
  const inc = s.ddos.incoming;
  const act = s.ddos.active;
  const status = act
    ? `<div class="${ddosLeak(s, m) > 0 ? 'neg' : 'pos'}">Under attack: ${formatNumber(Math.round(filteredStrength(act.strength, m)))} for ${act.ticksLeft}h more${ddosLeak(s, m) > 0 ? `, public compute −${Math.round((1 - ddosFactor(s, m)) * 100)}%` : ', fully absorbed'}</div>`
    : inc
      ? `<div class="warn-text">Incoming in ${Math.max(0, inc.startsAt - s.tick)}h: ${formatNumber(Math.round(filteredStrength(inc.strength, m)))}</div>`
      : '<div class="muted">No attack announced. Threat intel warns you 3 hours ahead.</div>';
  return `<div class="card"><div class="row"><span class="title">DDoS defence</span><span class="mono">${formatNumber(fw + shield)}</span></div>
    <div class="kv"><div class="k">Firewalls</div><div>${firewallCount(s)} × ${D.firewallAbsorb} = ${formatNumber(fw)}</div>
    <div class="k job-shield">DDoS Shield</div><div>${formatNumber(shield)}</div>
    <div class="k">Filtering</div><div>${pct(m.ddosMult)} attack strength</div>
    <div class="k">Typical attack</div><div>${typical} (scales with public compute)</div>
    <div class="k">Record</div><div>${s.ddos.repelled} repelled of ${s.ddos.attacks}</div></div>
    ${status}</div>`;
}

function renderScienceStats(s: GameState, m: ReturnType<typeof mods>): string {
  const perDay = scienceRep(s, m) * BALANCE.time.ticksPerDay;
  return `<div class="row" style="margin-top:6px"><span class="job-science">Science Grid</span><span class="mono">${perDay > 0 ? `+${perDay.toFixed(2)} rep/day` : 'idle'}</span></div>`;
}

/** Run progress with a tick mark at every checkpoint (DESIGN §15.4). */
function renderTrainingStats(s: GameState, m: ReturnType<typeof mods>): string {
  const t = s.training;
  const pct = Math.min(100, (100 * t.progress) / t.target);
  const rate = trainingRate(s, m);
  const eta = rate > 0 ? `${Math.ceil((t.target - t.progress) / rate)}h left` : 'paused';
  const marks = [1, 2, 3].map((i) => `<i style="left:${i * BALANCE.training.checkpointFrac * 100}%"></i>`).join('');
  return `<div class="row" style="margin-top:6px"><span class="job-training">AI Training run ${t.runs + 1}</span><span class="mono">pays ${formatMoney(trainingPayout(t.target))}</span></div>
    <div class="bar marks"><div style="width:${pct}%"></div>${marks}</div>
    <div class="row muted"><span>${formatNumber(Math.floor(t.progress))} / ${formatNumber(t.target)} · saved ${Math.round((100 * t.checkpoint) / t.target)}%</span><span>${eta}</span></div>`;
}

function renderTradingStats(s: GameState, m: ReturnType<typeof mods>): string {
  const TD = BALANCE.trading;
  const streak = s.trading.streak;
  const status = !s.entities.some((e) => e.kind === 'ups')
    ? '<span class="neg">needs a UPS</span>'
    : jobCompute(s, 'trading', m) > 0 && !tradingHealthy(s)
      ? '<span class="neg">a server is down</span>'
      : `streak ${hours(streak)}`;
  return `<div class="row" style="margin-top:6px"><span class="job-trading">HFT multiplier</span><span class="mono">×${tradingMult(streak).toFixed(2)} / ×${TD.maxMult}</span></div>
    <div class="bar"><div style="width:${(100 * Math.min(streak, TD.streakFull)) / TD.streakFull}%"></div></div>
    <div class="row muted"><span>Unbroken uptime raises pay</span><span>${status}</span></div>`;
}

function renderHostingStats(s: GameState, m: ReturnType<typeof mods>): string {
  const users = s.hosting.users;
  const need = users * BALANCE.hosting.computePerUser;
  const served = hostingServed(s, m);
  const status =
    users <= 0 && jobCompute(s, 'hosting', m) <= 0
      ? 'Set a rack to Own Hosting to launch your service'
      : served >= 1
        ? '<span class="pos">growing</span>'
        : `<span class="neg">${Math.round(served * 100)}% served: users are leaving</span>`;
  return `<div class="row" style="margin-top:6px"><span class="job-hosting">Hosting users</span><span class="mono">${formatNumber(Math.floor(users))} / ${formatNumber(hostingCap(s))}</span></div>
    <div class="row muted"><span>Needs ${formatNumber(Math.ceil(need))} compute</span><span>${status}</span></div>`;
}

function renderBotfarmStats(s: GameState): string {
  const sus = s.botfarm.suspicion;
  const cls = sus >= 80 ? 'bad' : sus >= 50 ? 'warn' : '';
  return `<div class="row" style="margin-top:6px"><span class="job-botfarm">Bot farm suspicion</span><span class="mono">${Math.round(sus)}% · raid ${Math.round(raidChance(s) * 100)}%/day</span></div>
    <div class="bar ${cls}"><div style="width:${sus}%"></div></div>
    ${s.botfarm.raids ? `<div class="muted">Raids so far: ${s.botfarm.raids}</div>` : ''}`;
}

function renderStats(game: Game): string {
  const s = game.state;
  const { draw, capacity, overloaded } = s.power;
  const pct = capacity > 0 ? Math.min(100, (100 * draw) / capacity) : 100;
  const { available, used } = allocate(s);
  const cpct = available > 0 ? (100 * used) / available : 0;
  // Contract compute only; other jobs show in the Jobs card.
  return `<div class="card"><div class="row"><span class="title">Power</span>
      <span class="mono ${overloaded ? 'neg' : ''}">${formatNumber(draw)} / ${formatNumber(capacity)}W</span></div>
      <div class="bar ${overloaded ? 'bad' : pct > 85 ? 'warn' : ''}"><div style="width:${pct}%"></div></div>
      <div class="row muted"><span>Electricity</span><span class="mono">${formatMoney(s.tick > 0 ? s.energy.lastBill : draw * electricityRate(mods(s)) * tariffMult(s), 2)}/tick${s.energy.priceMult !== 1 ? ` (×${s.energy.priceMult})` : ''}</span></div>
      ${s.energy.saved !== 0 ? `<div class="row muted"><span>Saved by solar and batteries</span><span class="mono">${formatMoney(s.energy.saved)}</span></div>` : ''}
      ${overloaded ? '<div class="neg">Power overload: servers are tripping. Add a PDU.</div>' : ''}</div>
    <div class="card"><div class="row"><span class="title">Contract compute</span><span class="mono">${formatNumber(Math.round(used))} / ${formatNumber(Math.floor(available))} used</span></div>
      <div class="bar"><div style="width:${cpct}%"></div></div></div>
    ${renderHistory(game)}
    ${renderJobs(s)}
    ${renderDefence(s)}
    ${renderHottest(s)}
    ${renderEventLog(s)}`;
}

function hours(ticks: number): string {
  const perDay = BALANCE.time.ticksPerDay;
  return ticks >= perDay ? `${(ticks / perDay).toFixed(1)}d` : `${ticks}h`;
}

function renderContracts(game: Game): string {
  const s = game.state;
  const alloc = allocate(s);
  const slots = contractSlots(s);
  const spare = alloc.available - alloc.used;

  const active = [...s.contracts]
    .sort((a, b) => a.acceptedAtTick - b.acceptedAtTick || a.id - b.id)
    .map((c) => {
      const need = contractNeed(c, s.tick);
      const f = alloc.fraction[c.id] ?? 0;
      // Partial service (C7): amber with the share served.
      const status = f >= 1 ? '<span class="pos">● served</span>' : f > 0 ? `<span class="warn-text">● served ${Math.floor(f * 100)}%</span>` : '<span class="neg">● not served</span>';
      const sat = Math.max(0, c.satisfaction);
      const barCls = sat <= 30 ? 'bad' : sat <= BALANCE.contracts.unhappyAt ? 'warn' : '';
      const hourly = c.type === 'streaming' && need !== c.compute && c.spikeTicks === 0 ? ` <span class="muted">(${need > c.compute ? 'evening peak' : 'night lull'})</span>` : '';
      return `<div class="card">
        <div class="row"><span class="title">${esc(c.client)}</span>${status}</div>
        ${clientBadge(c.type)}
        <div class="kv"><div class="k">Compute</div><div>${need}${c.spikeTicks > 0 ? ' <span class="warn-text">(traffic spike)</span>' : ''}${hourly}</div>
          <div class="k">Pay</div><div>${formatMoney(effectivePay(s, c), 2)}/tick</div>
          <div class="k">Remaining</div><div>${hours(c.remaining)} (${c.remaining} ticks)</div></div>
        <div class="row" style="margin-top:4px"><span class="muted">Satisfaction</span><span class="mono">${Math.round(sat)}%</span></div>
        <div class="bar ${barCls}"><div style="width:${sat}%"></div></div>
        ${
          game.ui.confirmCancelId === c.id
            ? `<div class="row"><button class="small danger" data-act="confirm-cancel" data-id="${c.id}">Confirm cancel: −${formatMoney(cancelPenalty(s, c), 2)}, −${BALANCE.contracts.repManualCancel} rep</button>
               <button class="small" data-act="keep-contract">Keep</button></div>`
            : `<button class="small danger" data-act="cancel-contract" data-id="${c.id}" title="Penalty ${formatMoney(cancelPenalty(s, c), 2)}, −${BALANCE.contracts.repManualCancel} rep">Cancel…</button>`
        }
      </div>`;
    })
    .join('');

  const offers = s.offers
    .map((o) => {
      const err = acceptOfferError(s, o.id);
      const fits = o.compute <= spare;
      return `<div class="card">
        <div class="title">${esc(o.client)}</div>
        ${clientBadge(o.type)}
        <div class="kv"><div class="k">Compute</div><div>${o.compute} <span class="${fits ? 'pos' : 'muted'}">${fits ? '(you have spare)' : `(spare: ${formatNumber(Math.floor(spare))})`}</span></div>
          <div class="k">Pay</div><div>${formatMoney(effectivePay(s, o), 2)}/tick</div>
          <div class="k">Duration</div><div>${hours(o.duration)} (${o.duration} ticks)</div>
          <div class="k">Total</div><div>${formatMoney(effectivePay(s, o) * o.duration)} + ${formatMoney(BALANCE.contracts.completeBonusTicks * effectivePay(s, o))} bonus</div></div>
        <div style="margin-top:6px"><button class="small ${err ? 'disabled' : ''}" data-act="accept" data-id="${o.id}" title="${esc(err ?? 'Accept this contract')}">Accept</button></div>
      </div>`;
    })
    .join('');

  const refreshIn = Math.max(0, s.offersRefreshAt - s.tick);
  return `<h3>Active · ${s.contracts.length} / ${slots}</h3>
    ${active || '<div class="muted" style="margin-bottom:10px">No active contracts. Accept an offer below.</div>'}
    <h3 style="margin-top:12px">Offers · new in ${refreshIn}h</h3>
    ${offers || '<div class="muted">No offers right now. New ones arrive soon.</div>'}`;
}

/** Client type badge and its rule in one line (DESIGN §14.3). */
function clientBadge(type: ClientType): string {
  return `<div class="client-line"><span class="client-badge client-${type}">${CLIENT_LABEL[type]}</span><span class="muted">${esc(CLIENT_RULE[type])}</span></div>`;
}

/** Build-menu tooltip text, with the current (upgraded) cooling. */
function blurbOf(s: GameState, kind: EntityKind): string {
  const e = BALANCE.entities[kind];
  if (kind === 'fanWall' || kind === 'crac' || kind === 'chiller') return `${trim(coolingOf(s, kind))} cooling to tiles within ${e.radius} · ${formatNumber(e.watts)}W`;
  return BUILD_DEFS[kind].blurb;
}

/** One decimal at most: 6.6 cooling, 11 compute. */
function trim(n: number): string {
  return String(Math.round(n * 10) / 10);
}

// ---- Upgrades tab (DESIGN §13.4, §13.8) ----


/** "+12%", "−6%", "±0%" for a multiplier. */
function pct(mult: number): string {
  const p = Math.round((mult - 1) * 1000) / 10;
  return p === 0 ? '±0%' : `${p > 0 ? '+' : '−'}${Math.abs(p)}%`;
}

/** What each upgrade changes; upgradeEffect gives the value at a set of mods. */
const UPGRADE_EFFECT_LABEL: Record<UpgradeId, string> = {
  psu: 'Server watts',
  aisles: 'Cooling',
  overclock: 'Compute / heat',
  energy: 'Electricity price',
  bulk: 'Build prices',
  oncall: 'Repair cost / time',
  sales: 'Contract pay',
  accounts: 'Satisfaction lost per unserved hour',
  filtering: 'DDoS attack strength',
  solar: 'Solar at noon',
};

function upgradeEffect(id: UpgradeId, m: Mods): string {
  switch (id) {
    case 'psu':
      return pct(m.wattsMult);
    case 'aisles':
      return pct(m.coolingMult);
    case 'overclock':
      return `${pct(m.computeMult)} / ${pct(m.heatMult)}`;
    case 'energy':
      return pct(m.electricityMult);
    case 'bulk':
      return pct(m.priceMult);
    case 'oncall':
      return `${pct(m.repairCostMult)} / ${m.repairTicks}h`;
    case 'sales':
      return pct(m.payMult);
    case 'accounts':
      return String(m.satUnserved);
    case 'filtering':
      return pct(m.ddosMult);
    case 'solar':
      return `${formatNumber(m.solarPeakW)}W`;
  }
}

/** Bank card (DESIGN §19.2): borrow the tier's loan, or watch and repay the current one. */
function renderBank(s: GameState): string {
  const loan = s.bank.loan;
  const ladder = BALANCE.bank.loans.map((l) => `${effectiveTier(s) >= l.tier ? '' : '🔒 '}${formatMoney(l.amount)} from Tier ${l.tier}`).join(' · ');
  if (loan) {
    const paid = 1 - loan.owed / loanOwed(loan.amount);
    const poor = s.cash < loan.owed;
    return `<div class="card"><div class="row"><span class="title">🏦 Bank</span><span class="mono">${formatMoney(loan.owed)} left</span></div>
      <div class="bar"><div style="width:${Math.round(paid * 100)}%"></div></div>
      <div class="muted" style="font-size:12px">The bank takes ${Math.round(BALANCE.bank.repayShare * 100)}% of everything you earn until this is paid.</div>
      <button class="small ${poor ? 'disabled' : ''}" data-act="repay-loan" title="${esc(poor ? `Not enough cash (${formatMoney(loan.owed)} needed)` : 'Pay off the rest now')}">Repay ${formatMoney(loan.owed)} now</button></div>`;
  }
  const amount = loanAmount(s);
  const owed = loanOwed(amount);
  const err = takeLoanError(s);
  return `<div class="card"><div class="title">🏦 Bank</div>
    <div class="muted" style="font-size:12px">Borrow to grow faster. You repay ${Math.round(BALANCE.bank.fee * 100)}% more: the bank takes ${Math.round(BALANCE.bank.repayShare * 100)}% of everything you earn until it's paid.</div>
    <button class="small ${err ? 'disabled' : ''}" data-act="take-loan" title="${esc(err ?? `You'll owe ${formatMoney(owed)}`)}">Borrow ${formatMoney(amount)} · repay ${formatMoney(owed)}</button>
    <div class="muted" style="font-size:12px">${ladder}</div></div>`;
}

function renderUpgrades(game: Game): string {
  const s = game.state;
  const tier = effectiveTier(s);
  const now = mods(s);
  const rows = UPGRADE_IDS.map((id) => {
    const def = BALANCE.upgrades[id];
    const level = s.upgrades[id];
    const locked = tier < def.tier;
    const maxed = level >= def.max;
    const pips = Array.from({ length: def.max }, (_, i) => (i < level ? '●' : '○')).join('');
    let effect = `${UPGRADE_EFFECT_LABEL[id]}: ${upgradeEffect(id, now)}`;
    if (!maxed) effect += ` → ${upgradeEffect(id, modsWith(s, { ...s.upgrades, [id]: level + 1 }))}`;
    let action: string;
    if (locked) action = `<span class="muted">Tier ${def.tier}</span>`;
    else if (maxed) action = '<span class="pos">Max</span>';
    else {
      const err = buyUpgradeError(s, id);
      const price = upgradePrice(s, id);
      action = `<button class="small ${err ? 'disabled' : ''}" data-act="buy-upgrade" data-id="${id}" title="${esc(err ?? `Level ${level + 1}`)}">Buy ${formatMoney(price)}</button>`;
    }
    return `<div class="slot ${locked ? 'dim' : ''}"><span class="grow">${UPGRADE_LABEL[id]} <span class="mono accent-text">${pips}</span><br>
      <span class="muted" style="font-size:12px">${esc(locked ? `Opens at ${tierLabel(def.tier as Tier)}` : effect)}</span></span>${action}</div>`;
  }).join('');
  return `${renderBank(s)}<div class="card"><div class="title">Upgrades</div>
    <div class="muted" style="margin-bottom:4px">Make what you already own better. They last for this company.</div>${rows}</div>`;
}

// ---- Progress tab (DESIGN §13.8) ----

function rewardsText(tier: Tier): string {
  const def = tierDef(tier);
  const parts = [`${def.slots} contract slots`, `room up to ${def.roomMaxCols} columns`];
  if (def.offerScale !== 1) parts.push(`offers ×${def.offerScale}`);
  return parts.join(' · ');
}

/** Profile achievements (DESIGN §16.3), kept across companies. */
function renderAchievements(s: GameState): string {
  const got = new Set(s.meta.achievements);
  const items = ACHIEVEMENTS.map((a) => {
    const done = got.has(a.id);
    return `<div class="ach ${done ? 'done' : ''}" title="${esc(a.goal)}"><span>${done ? '🏆' : '·'}</span><span class="grow"><b>${esc(a.name)}</b><br><span class="muted">${esc(a.goal)}</span></span></div>`;
  }).join('');
  return `<div class="card achievements-card"><div class="row"><span class="title">Achievements</span><span class="mono">${got.size} / ${ACHIEVEMENTS.length}</span></div>
    <div class="muted">Kept across every company you found.</div><div class="ach-list">${items}</div></div>`;
}

function renderProgress(game: Game, now: number): string {
  const s = game.state;
  const tier = effectiveTier(s);
  const next = nextTier(s);
  const current = `<div class="card"><div class="row"><span><span class="tier-badge">T${tier}</span><span class="title">${tierDef(tier).name}</span></span>
      <span class="muted mono">${tier} / ${MAX_TIER}</span></div>
    <div class="muted" style="margin-top:4px">${rewardsText(tier)}</div>
    ${s.flags.unlockAll ? '<div class="warn-text">Debug: everything unlocked</div>' : ''}</div>`;

  let upcoming: string;
  if (next) {
    const goals = tierGoals(s, next)
      .map((g) => {
        const pct = g.need > 0 ? Math.min(100, (100 * g.have) / g.need) : 100;
        return `<div class="goal"><div class="row"><span>${g.met ? '<span class="pos">✓</span> ' : ''}${esc(g.label)}</span>
          <span class="mono ${g.met ? 'pos' : ''}">${goalText(g)}</span></div>
          <div class="bar accent"><div style="width:${pct}%"></div></div></div>`;
      })
      .join('');
    const ups = upgradesOpenedAt(next).map((id) => UPGRADE_LABEL[id]);
    const unlocks = [
      rewardsText(next),
      ...licencesOpenedAt(next).map((id) => `Licence: ${itemLabel(id)}`),
      ...(ups.length ? [`Upgrades: ${ups.join(', ')}`] : []),
      ...v03UnlockLines(next),
    ]
      .map((x) => `<div>· ${esc(x)}</div>`)
      .join('');
    upcoming = `<div class="card"><div class="title">Next: ${esc(tierLabel(next))}</div>
      <div class="muted">Meet every goal to move up. Tiers never go back down.</div>${goals}
      <div class="muted" style="margin-top:8px">Unlocks</div>${unlocks}</div>`;
  } else {
    upcoming = `<div class="card"><div class="title">Top tier reached</div>
      <div class="muted">Next stop: ${formatMoney(BALANCE.economy.winLifetime)} lifetime earnings.</div></div>`;
  }

  const hl = game.ui.highlightLicence && now < game.ui.highlightLicence.until ? game.ui.highlightLicence.id : null;
  const rows = LICENCE_IDS.map((id) => {
    const def = BALANCE.progression.licences[id];
    const owned = s.flags.unlockAll || s.licences.includes(id);
    const tierLocked = !owned && tier < def.tier;
    const err = buyLicenceError(s, id);
    let action: string;
    if (owned) action = '<span class="pos">✓ Licensed</span>';
    else if (tierLocked) action = `<span class="muted">Tier ${def.tier}</span>`;
    else {
      const title = err ?? `Unlocks ${itemLabel(id)} for this company`;
      action = `<button class="small ${err ? 'disabled' : ''}" data-act="buy-licence" data-id="${id}" title="${esc(title)}">Buy ${formatMoney(def.cost)}</button>`;
    }
    const sub = tierLocked ? `Opens at ${tierLabel(def.tier as Tier)}` : owned ? 'Unlocked for this company' : `${formatMoney(def.cost)}, once`;
    return `<div class="slot ${tierLocked ? 'dim' : ''} ${hl === id ? 'highlight' : ''}">
      <span class="grow">${esc(itemLabel(id))}<br><span class="muted" style="font-size:12px">${esc(sub)}</span></span>${action}</div>`;
  }).join('');
  const licences = `<div class="card"><div class="title">Licences</div>
    <div class="muted" style="margin-bottom:4px">Buy once to unlock an item for this company.</div>${rows}</div>`;
  return current + upcoming + licences + renderSellPanel(s) + renderAchievements(s);
}

/** From Tier 3: the sale panel, locked until Tier 4, with a live ◆ preview (DESIGN §13.5). */
function renderSellPanel(s: GameState): string {
  const min = BALANCE.rebirth.minTier;
  if (s.tier < min - 1) return '';
  const points = salePoints(s);
  const err = sellCompanyError(s);
  return `<div class="card"><div class="row"><span class="title">Sell the company</span><span class="mono meta-text">◆ ${points}</span></div>
    <div class="muted">Spend ◆ in the Founder Skill Tree, then start a new company. Next ◆ at ${formatMoney(nextPointAt(s.lifetimeEarnings))} lifetime.</div>
    <div style="margin-top:6px"><button class="small ${err ? 'disabled' : ''}" data-act="open-rebirth" title="${esc(err ?? 'Review what you keep and lose')}">${err ? `🔒 Tier ${min}` : 'Sell company…'}</button></div></div>`;
}

function renderHottest(s: GameState): string {
  const h = hottestTile(s);
  const cls = h.t > BALANCE.heat.crit ? 'neg' : h.t > BALANCE.heat.warn ? 'warn-text' : 'pos';
  return `<div class="card"><div class="row"><span class="title">Hottest tile</span>
    <span class="mono ${cls}">${h.t.toFixed(1)}°C at (${h.x}, ${h.y})</span></div>
    <div class="muted">Warning ${BALANCE.heat.warn}°C · critical ${BALANCE.heat.crit}°C (servers can fail). Press H for the heat map.</div></div>`;
}

function renderEventLog(s: GameState): string {
  const items = [...s.events.log]
    .reverse()
    .map((e) => `<div class="slot"><span class="mono muted">${formatClock(e.tick).replace('Day ', 'D')}</span><span class="grow">${esc(e.text)}</span></div>`)
    .join('');
  return `<div class="card"><div class="title">Event log</div>${items || '<div class="muted">Quiet so far. Events start after Day 3.</div>'}</div>`;
}

function renderHints(game: Game): string {
  const s = game.state;
  if (game.ui.screen) return '';
  if (s.flags.tutorialStep !== null) return ''; // the tutorial covers these (DESIGN §20)
  const h = s.flags.hints;
  const steps: [boolean, string][] = [
    [h.accepted, 'Accept your first contract (Contracts tab)'],
    [h.placedServer, 'Place a rack (R), select it, then add a server'],
    [h.unpaused, 'Unpause (Space) and watch the money come in'],
  ];
  const done = steps.every(([ok]) => ok);
  // The v0.2 one-line tips are retired: feature guides (render/guides.ts) cover them (DESIGN §21.2).
  if (s.flags.hintsDismissed) return '';
  return `<div class="hint-box"><div class="row"><span class="title">${done ? 'All set — have fun!' : 'Getting started'}</span>
      <button class="small" data-act="dismiss-hints" title="Hide these hints">✕</button></div>
    ${steps.map(([ok, text], i) => `<div class="hint-step ${ok ? 'done' : ''}">${ok ? '✓' : i + 1}. ${text}</div>`).join('')}</div>`;
}
