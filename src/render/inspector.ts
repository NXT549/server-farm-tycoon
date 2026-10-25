// v2.0 inspector (DESIGN §25.9): what is selected in the room, in the side panel, with one clear
// header, a row of stat tiles and its actions. Moved out of the v0.1 Info tab (decision RT4).
import {
  addServer,
  addServerError,
  cutCable,
  expandRack,
  expandRackError,
  expandRackPrice,
  fillRack,
  fitsIn,
  fillRackError,
  fillRackPlan,
  nextRackSize,
  partOpen,
  refitCost,
  repairCost,
  repairServer,
  sellEntity,
  sellServer,
  sellValue,
  serverRefund,
  serviceRack,
  serviceRackCost,
  serviceRackError,
  setRackBuild,
  setRackBuildError,
} from '../actions';
import { BALANCE } from '../balance';
import { BUILD_DEFS, PART_BLURB, PART_LABEL, PART_SLOT_LABEL, ROLE_LABEL, SERVER_KINDS, SERVER_LABEL, SERVER_SHORT } from '../entities';
import { formatMoney, formatNumber } from '../format';
import type { Game } from '../game';
import { rackCompute } from '../sim/contracts';
import { defenceOf } from '../sim/ddos';
import { batteryCapacity, batteryCount, batteryMode } from '../sim/energy';
import { coolingOf, mods, partDef, partIds, partPrice, placedStats, serverPriceIn } from '../sim/modifiers';
import { cableRefund, cablesOf, clusterOf, clusters, clusterTask, isNode, overheadOf, portsOf, rawClusterCompute } from '../sim/network';
import { serverDraws, serverWatts } from '../sim/power';
import { availability, lockText } from '../sim/progression';
import { findEntity, PART_SLOTS, rackBuild, rackRole, type Entity, type GameState, type PartSlot, type Role, type Server, type ServerBuild, type ServerKind } from '../state';
import { clusterColor, entityThumb } from './art';
import { PIP_COLORS } from './canvas';
import { clusterRoleButtons } from './studio';
import { esc } from './ui';

export function attachInspector(game: Game): void {
  game.acts.deselect = () => {
    game.ui.selectedId = null;
    game.ui.confirmSellId = null;
  };
  game.acts['cut-cable'] = (data) => game.dispatch(cutCable(game.state, Number(data.id)));
  game.acts['add-server'] = (data) => {
    const kind = data.kind as ServerKind;
    const a = availability(game.state, kind);
    if (!a.ok) return game.toast('info', `${SERVER_LABEL[kind]}: ${lockText(a)}`);
    game.dispatch(addServer(game.state, Number(data.rack), kind, Number(data.slot)));
  };
  game.acts['expand-rack'] = (data) => game.dispatch(expandRack(game.state, Number(data.rack)));
  game.acts['repair-server'] = (data) => game.dispatch(repairServer(game.state, Number(data.rack), Number(data.slot)));
  game.acts['sell-server'] = (data) => game.dispatch(sellServer(game.state, Number(data.rack), Number(data.slot)));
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
    const a = availability(game.state, kind);
    if (!a.ok) return game.toast('info', `${SERVER_LABEL[kind]}: ${lockText(a)}`);
    game.dispatch(fillRack(game.state, Number(data.rack), kind));
  };
  game.acts['service-rack'] = (data) => game.dispatch(serviceRack(game.state, Number(data.rack)));
  game.acts['set-part'] = (data) => {
    const rack = findEntity(game.state, Number(data.rack));
    if (!rack) return;
    const build = { ...rackBuild(rack), [data.slot as PartSlot]: data.part };
    game.dispatch(setRackBuild(game.state, rack.id, build as ServerBuild));
  };
}

/** One decimal at most: 6.6 cooling, 11 compute. */
export function trim(n: number): string {
  return String(Math.round(n * 10) / 10);
}

function kwh(wh: number): string {
  return (wh / 1000).toFixed(1);
}

/** 750 W, 1.2 kW: short enough for a stat tile. */
function watts(w: number): string {
  return w >= 1000 ? `${(w / 1000).toFixed(1)} kW` : `${formatNumber(w)} W`;
}

function tile(label: string, value: string, cls = ''): string {
  return `<div class="stat-tile"><small>${label}</small><b class="${cls}">${value}</b></div>`;
}

/** The inspector for the selected entity, or null when nothing is selected. */
export function renderInspector(game: Game): string | null {
  const s = game.state;
  const e = game.ui.selectedId !== null ? findEntity(s, game.ui.selectedId) : undefined;
  if (!e) return null;
  const def = BUILD_DEFS[e.kind];
  const stats = BALANCE.entities[e.kind];
  const tiles: string[] = [];
  let lead = def.blurb;
  switch (e.kind) {
    case 'rack':
    case 'shelf': {
      const servers = (e.slots ?? []).filter((x): x is Server => x !== null);
      const draw = servers.filter(serverDraws).reduce((a, x) => a + serverWatts(s, x, e), 0);
      const temp = s.temps[e.y * s.roomCols + e.x] ?? BALANCE.heat.ambient;
      const H = BALANCE.heat;
      const health = servers.length ? Math.round(100 * (1 - Math.max(...servers.map((x) => x.wear)))) : 100;
      lead = `${ROLE_LABEL[rackRole(e)]} · ${servers.length} of ${(e.slots ?? []).length} slots filled`;
      tiles.push(tile('Compute', formatNumber(rackCompute(s, e))), tile('Power', watts(draw)), tile('Temp', `${Math.round(temp)}°C`, temp > H.crit ? 'neg' : temp > H.warn ? 'warn-text' : ''), tile('Health', `${health}%`, health <= 100 * (1 - BALANCE.wear.failFrom) ? 'warn-text' : ''));
      break;
    }
    case 'boxFan':
    case 'fanWall':
    case 'crac':
    case 'chiller':
      tiles.push(tile('Cooling', trim(coolingOf(s, e.kind))), tile('Reach', `${2 * stats.radius + 1}×${2 * stats.radius + 1}`), tile('Power', watts(stats.watts)));
      break;
    case 'pdu':
    case 'substation':
      tiles.push(tile('Capacity', `+${watts(stats.capacityW)}`), tile('Room total', watts(s.power.capacity)));
      break;
    case 'ups':
      tiles.push(tile('Power', watts(stats.watts)), tile('Effect', 'No flickers'));
      break;
    case 'battery': {
      const cap = batteryCapacity(s);
      const mode = batteryMode(s);
      tiles.push(tile('Stored', `${kwh(s.energy.stored)} kWh`), tile('Of', `${kwh(cap)} kWh`), tile('Now', mode === 'charging' ? 'charging' : mode === 'discharging' ? 'powering' : 'idle'), tile('Saved', formatMoney(s.energy.saved)));
      lead = `${batteryCount(s)} batteries share one pool: they buy power at night and power the room at the evening peak.`;
      break;
    }
    case 'netSwitch':
      tiles.push(tile('Ports', `${cablesOf(s, e.id).length} / ${portsOf(e.kind)}`), tile('Power', watts(stats.watts)));
      break;
    case 'firewall':
      tiles.push(tile('Absorbs', `${BALANCE.ddos.firewallAbsorb}`), tile('All defence', formatNumber(defenceOf(s))), tile('Power', watts(stats.watts)));
      break;
  }
  const head = `<div class="card hero"><div class="inspector-head"><img src="${entityThumb(e.kind)}" alt="" draggable="false">
      <span class="grow"><span class="title">${def.label}</span><div class="lead" style="margin:0">${esc(lead)}</div></span>
      <button class="icon" data-act="deselect" title="Close (Esc)">✕</button></div>
    <div class="stat-grid ${tiles.length === 3 ? 'three' : ''}">${tiles.join('')}</div></div>`;
  const sell =
    game.ui.confirmSellId === e.id
      ? `<div class="card"><div class="warn-text">Sell this rack and all its servers for +${formatMoney(sellValue(s, e.id))}?</div>
          <div class="actions"><button class="danger" data-act="sell" data-id="${e.id}">Sell it</button><button data-act="keep-entity">Keep it</button></div></div>`
      : `<div class="actions"><button class="ghost danger" data-act="sell" data-id="${e.id}">Sell for +${formatMoney(sellValue(s, e.id))}</button></div>`;
  const rack = e.slots ? renderSlots(game, e) + renderRackControls(s, e) + (e.kind === 'rack' ? renderRackBuild(s, e) : '') : '';
  return `${head}${isNode(e.kind) ? renderClusterCard(s, e) : ''}${rack}${sell}`;
}

/** v0.9 Cluster card (DESIGN §23.1): what this rack or switch is linked to, and what it works on. */
function renderClusterCard(s: GameState, e: Entity): string {
  const all = clusters(s);
  const c = clusterOf(s, e.id, all);
  const cables = cablesOf(s, e.id)
    .map((cb) => {
      const other = findEntity(s, cb.a === e.id ? cb.b : cb.a);
      const name = other ? `${BUILD_DEFS[other.kind].label} (${other.x}, ${other.y})` : '?';
      return `<div class="row"><span class="muted">🔌 ${esc(name)}</span><button class="small ghost" data-act="cut-cable" data-id="${cb.id}" title="Cut this cable: +${formatMoney(cableRefund(s, cb))}">✂ Cut</button></div>`;
    })
    .join('');
  if (!c) return `<div class="card"><div class="title">Network</div><div class="lead">No rack linked yet. Pick 🔌 Cable in the dock (<kbd>K</kbd>), click this switch, then a rack.</div>${cables}</div>`;
  const raw = rawClusterCompute(s, c);
  const oh = overheadOf(c);
  const task = clusterTask(s, c);
  const name = task?.kind === 'dev' ? s.studio.projects.find((p) => p.id === task.id)?.title : task?.kind === 'live' ? s.studio.games.find((g) => g.id === task.id)?.title : undefined;
  const work = task === null ? 'Side gigs and clients' : `${task.kind === 'dev' ? '🔨 Building' : '🎮 Hosting'} ${esc(name ?? '?')}`;
  const lone = c.racks.length === 1 && c.switches.length === 0;
  return `<div class="card"><div class="row"><span class="title"><span class="cluster-dot" style="background:${clusterColor(c.id)}"></span>Cluster #${c.id}: ${work}</span></div>
    <div class="lead">${c.racks.length} rack${c.racks.length === 1 ? '' : 's'}${c.switches.length ? ` · ${c.switches.length} switch${c.switches.length === 1 ? '' : 'es'}` : ''} · ${formatNumber(raw * (1 - oh))} compute${oh > 0 ? ` <span class="warn-text">(−${Math.round(oh * 100)}% over ${c.diameter} hops)</span>` : ''}</div>
    ${e.slots ? `<div class="muted" style="font-size:11.5px;margin-top:6px">What should it work on?</div>${clusterRoleButtons(s, c.id)}` : ''}
    ${lone && !cables ? '<div class="lead">Link racks with 🔌 Cable (<kbd>K</kbd>) and they pool their compute into one cluster.</div>' : ''}
    ${cables}</div>`;
}

const STATUS_TEXT: Record<Server['status'], string> = {
  online: 'online',
  tripped: 'no power',
  restarting: 'restarting',
  failed: 'failed',
  repairing: 'repairing',
};

/** Health bar for one server: 100% − wear, amber from the worn line (DESIGN §18.3). */
function healthBar(server: Server): string {
  const health = Math.round(100 * (1 - server.wear));
  const worn = server.wear >= BALANCE.wear.failFrom;
  const title = worn ? `Health ${health}%: worn, may fail. Service the rack.` : `Health ${health}%. Servers wear faster when hot.`;
  return `<span class="wear-bar ${worn ? 'worn' : ''}" title="${title}"><i style="width:${health}%"></i></span>`;
}

/** Server kinds this rack can take that are worth a button: usable ones, and the next one to learn. */
function serverKinds(s: GameState, holder: Entity): ServerKind[] {
  return SERVER_KINDS.filter((k) => {
    if (!fitsIn(holder, k)) return false;
    const a = availability(s, k);
    return a.ok || a.reason === 'tech';
  });
}

function addButton(s: GameState, rack: Entity, slot: number, kind: ServerKind): string {
  const st = placedStats(s, kind, rack);
  const a = availability(s, kind);
  const err = addServerError(s, rack.id, kind);
  const title = !a.ok ? `${SERVER_LABEL[kind]}: ${lockText(a)}` : (err ?? `${SERVER_LABEL[kind]} with this rack's parts: ${trim(st.compute)} compute, ${st.watts} W, ${trim(st.heat)} heat`);
  return `<button class="small ${err ? 'disabled' : ''}" data-act="add-server" data-rack="${rack.id}" data-slot="${slot}" data-kind="${kind}" title="${esc(title)}">
    + ${SERVER_SHORT[kind]} ${a.ok ? formatMoney(serverPriceIn(s, kind, rack)) : '💡'}</button>`;
}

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
  return `<button class="small ${poor ? 'disabled' : ''}" data-act="repair-server" data-rack="${rack.id}" data-slot="${slot}" title="${title}">🔧 ${formatMoney(cost)}</button>`;
}

function renderSlots(game: Game, rack: Entity): string {
  const s = game.state;
  const kinds = serverKinds(s, rack);
  const slots = (rack.slots ?? [])
    .map((server, i) => {
      if (!server) {
        return `<div class="slot"><span class="pip" style="background:${PIP_COLORS.empty}"></span>
          <span class="grow muted">Empty</span>${kinds.map((k) => addButton(s, rack, i, k)).join('')}</div>`;
      }
      const timer = server.timer > 0 ? ` (${server.timer}h)` : '';
      const refund = serverRefund(s, server.kind, rack);
      return `<div class="slot"><span class="pip" style="background:${PIP_COLORS[server.status]}"></span>
        <span class="grow">${SERVER_SHORT[server.kind]} <span class="muted">· ${STATUS_TEXT[server.status]}${timer}</span></span>
        ${healthBar(server)}
        ${server.status === 'failed' ? repairButton(s, rack, i, server) : ''}
        <button class="small ghost" data-act="sell-server" data-rack="${rack.id}" data-slot="${i}" title="Sell it: +${formatMoney(refund)} (half price)">✕</button></div>`;
    })
    .join('');
  return `<div class="card"><div class="row"><span class="title">Servers</span>${serviceButton(s, rack)}</div>${slots}</div>`;
}

/** Product of every part's multiplier in a build, for a role (summary line). */
function buildMults(build: ServerBuild, role: Role): { compute: number; watts: number; heat: number } {
  let compute = 1;
  let watts = 1;
  let heat = 1;
  for (const slot of PART_SLOTS) {
    const def = partDef(slot, build[slot]);
    compute *= def.compute[role] ?? 1;
    watts *= def.watts;
    heat *= def.heat;
  }
  return { compute, watts, heat };
}

function mult(x: number): string {
  return `×${x.toFixed(2)}`;
}

/** The rack's parts (DESIGN §17.1), folded until a part beyond Standard is open. */
function renderRackBuild(s: GameState, rack: Entity): string {
  const build = rackBuild(rack);
  const role = rackRole(rack);
  const anyOpen = PART_SLOTS.some((slot) => partIds(slot).some((id) => partDef(slot, id).tier > 1 && partOpen(s, slot, id)));
  if (!anyOpen) return '';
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
        const here = def.compute[role] ?? 1;
        const effect = `Here (${ROLE_LABEL[role]}): ${mult(here)} compute, ${mult(def.watts)} power, ${mult(def.heat)} heat per server`;
        const price = partPrice(s, 'basic', slot, id);
        const title = current
          ? `Fitted. ${PART_BLURB[id]}. ${effect}`
          : (err ?? `${PART_BLURB[id]}. ${effect}. ${servers ? `Refit ${servers} server${servers > 1 ? 's' : ''}: ${cost >= 0 ? formatMoney(cost) : `+${formatMoney(-cost)} back`}. ` : ''}New servers cost more with it (${formatMoney(price)} on a rack server). Refitting reboots the rack.`);
        const label = !open ? `🔒 ${PART_LABEL[id]}` : current || !servers || cost === 0 ? PART_LABEL[id] : `${PART_LABEL[id]} ${cost > 0 ? formatMoney(cost) : `+${formatMoney(-cost)}`}`;
        return `<button class="small ${current ? 'active' : ''} ${err && !current ? 'disabled' : ''}" data-act="set-part" data-rack="${rack.id}" data-slot="${slot}" data-part="${id}" title="${esc(title)}">${esc(label)}</button>`;
      })
      .join('');
    return `<div class="part-row"><span class="muted">${PART_SLOT_LABEL[slot]}</span><div class="part-buttons">${buttons}</div></div>`;
  }).join('');
  const m = buildMults(build, role);
  return `<details class="card"><summary><span class="title" style="color:var(--text)">Parts</span> <span class="mono muted">${mult(m.compute)} compute · ${mult(m.watts)} W · ${mult(m.heat)} heat</span></summary>
    ${rows}<div class="lead">Every server in this rack gets these parts. Refitting reboots them.</div></details>`;
}

/** Rack size and filling (DESIGN §14.1, §16.1). */
function renderRackControls(s: GameState, rack: Entity): string {
  const step = nextRackSize(s, rack.id);
  const expandErr = expandRackError(s, rack.id);
  const expand = step
    ? `<button class="small ${expandErr ? 'disabled' : ''}" data-act="expand-rack" data-rack="${rack.id}" title="${esc(expandErr ?? `More servers on one tile: more heat there too`)}">Grow to ${step.slots} slots · ${formatMoney(expandRackPrice(s, rack.id) ?? 0)}</button>`
    : '';
  const empty = (rack.slots ?? []).filter((x) => x === null).length;
  const fills =
    empty >= 2
      ? serverKinds(s, rack)
          .filter((k) => availability(s, k).ok)
          .map((k) => {
            const err = fillRackError(s, rack.id, k);
            const plan = fillRackPlan(s, rack.id, k);
            const label = err ? `Fill with ${SERVER_SHORT[k]}` : `Fill ${plan.count}× ${SERVER_SHORT[k]} · ${formatMoney(plan.cost)}`;
            const title = err ?? `Adds ${plan.count} ${SERVER_LABEL[k]}${plan.count > 1 ? 's' : ''} to the empty slots${plan.count < empty ? ' (as many as your cash allows)' : ''}`;
            return `<button class="small ${err ? 'disabled' : ''}" data-act="fill-rack" data-rack="${rack.id}" data-kind="${k}" title="${esc(title)}">${esc(label)}</button>`;
          })
          .join('')
      : '';
  if (!expand && !fills) return '';
  return `<div class="actions">${fills}${expand}</div>`;
}
