// v2.0 build dock (DESIGN §25.9): big build buttons grouped by what they do, only the tech you've
// learned, one 💡 slot for the closest breakthrough, then the room tools and the overlays. Replaces
// the v0.1 left build menu (decision RT4). Hotkeys still work; the mouse path is the dock.
import { expandBlock, expandCost, expandRoom } from '../actions';
import { BALANCE } from '../balance';
import { BUILD_DEFS, TECH_LABEL } from '../entities';
import { formatMoney, formatNumber } from '../format';
import type { Game } from '../game';
import { coolingOf, effectiveTier, priceOf, tierDef } from '../sim/modifiers';
import { availability, lockText, nextBreakthroughs, techHint, techProgress, techReady } from '../sim/progression';
import type { EntityKind, GameState, TechId, Tier } from '../state';
import { entityThumb } from './art';
import { esc } from './ui';

/** Dock groups in order; an entity appears once it is usable. */
const GROUPS: { label: string; kinds: EntityKind[] }[] = [
  { label: 'Compute', kinds: ['shelf', 'rack'] },
  { label: 'Network', kinds: ['netSwitch'] },
  { label: 'Cooling', kinds: ['boxFan', 'fanWall', 'crac', 'chiller'] },
  { label: 'Power', kinds: ['pdu', 'substation', 'ups', 'battery'] },
  { label: 'Defence', kinds: ['firewall'] },
];

/** Short names that fit a dock button. */
const SHORT: Partial<Record<EntityKind, string>> = { shelf: 'Shelf', boxFan: 'Box Fan', rack: 'Rack', netSwitch: 'Switch', fanWall: 'Fan Wall', crac: 'CRAC', chiller: 'Chiller', pdu: 'PDU', substation: 'Substation', ups: 'UPS', battery: 'Battery', firewall: 'Firewall' };

export function attachDock(game: Game): void {
  game.acts.build = (data) => startBuild(game, data.kind as EntityKind);
  game.acts['cable-tool'] = () => toggleCableTool(game);
  game.acts.expand = () => game.dispatch(expandRoom(game.state));
}

/** v0.9 cable tool on or off (K, or the dock's Cable button). Leaves build mode (DESIGN §23.1). */
export function toggleCableTool(game: Game): void {
  if (!techReady(game.state, 'cables')) {
    game.toast('info', lockText(availability(game.state, 'netSwitch')) || 'Network cables come with the Garage');
    return;
  }
  game.ui.cableMode = !game.ui.cableMode;
  game.ui.cableFrom = null;
  game.ui.buildKind = null;
  game.ui.selectedId = null;
}

/** Enters build mode for `kind` (toggles off if already active). Shared by the dock and the hotkeys. */
export function startBuild(game: Game, kind: EntityKind): void {
  const { ui, state } = game;
  ui.cableMode = false;
  ui.cableFrom = null;
  if (ui.buildKind === kind) {
    ui.buildKind = null;
    return;
  }
  const avail = availability(state, kind);
  if (!avail.ok) return game.toast('info', `${BUILD_DEFS[kind].label}: ${lockText(avail)}`);
  const price = priceOf(state, kind);
  if (state.cash < price) return game.toast('warn', `Not enough cash (${formatMoney(price)} needed)`);
  ui.buildKind = kind;
  ui.selectedId = null;
}

/** The Basement's kit leaves the dock once the Garage's replaces it, unless some is still in the room. */
function superseded(s: GameState, kind: EntityKind): boolean {
  const by: Partial<Record<EntityKind, EntityKind>> = { shelf: 'rack', boxFan: 'fanWall' };
  const better = by[kind];
  return better !== undefined && availability(s, better).ok && !s.entities.some((e) => e.kind === kind);
}

/** Tooltip text with the current (upgraded) cooling. */
export function blurbOf(s: GameState, kind: EntityKind): string {
  const e = BALANCE.entities[kind];
  if (kind === 'boxFan' || kind === 'fanWall' || kind === 'crac' || kind === 'chiller') return `${Math.round(coolingOf(s, kind) * 10) / 10} cooling to tiles within ${e.radius} · ${formatNumber(e.watts)}W`;
  return BUILD_DEFS[kind].blurb;
}

function tool(game: Game, kind: EntityKind): string {
  const s = game.state;
  const def = BUILD_DEFS[kind];
  const price = priceOf(s, kind);
  const poor = s.cash < price;
  const title = `${def.label} · ${formatMoney(price)} · ${blurbOf(s, kind)} (${def.hotkey})${poor ? '. Not enough cash yet.' : ''}`;
  return `<button class="tool ${game.ui.buildKind === kind ? 'active' : ''} ${poor ? 'poor' : ''}" data-act="build" data-kind="${kind}" title="${esc(title)}">
    <kbd>${def.hotkey}</kbd><img src="${entityThumb(kind)}" alt="" draggable="false"><span class="name">${SHORT[kind] ?? def.label}</span><span class="price">${formatMoney(price)}</span></button>`;
}

/** The 💡 slot: the closest breakthrough that is a building, with how to learn it. */
function ideaTool(s: GameState): string {
  const id = nextBreakthroughs(s, 8).find((t): t is TechId & EntityKind => t in BALANCE.entities);
  if (!id) return '';
  const p = techProgress(s, id);
  const pct = p.need > 0 ? Math.floor((100 * p.have) / p.need) : 0;
  const era = BALANCE.tech[id].era;
  const later = era > effectiveTier(s) ? ` Usable from the ${tierDef(era as Tier).name}.` : '';
  const label = later && pct >= 100 ? tierDef(era as Tier).name : `💡 ${pct}%`;
  return `<button class="tool locked" data-act="build" data-kind="${id}" title="${esc(`Next breakthrough: ${TECH_LABEL[id]}. ${techHint(id)} (${pct}%).${later}`)}">
    <img src="${entityThumb(id)}" alt="" draggable="false"><span class="name">${SHORT[id] ?? TECH_LABEL[id]}</span><span class="price">${label}</span></button>`;
}

export function renderDock(game: Game): string {
  const s = game.state;
  if (s.flags.betweenRuns || s.flags.gameOver) return '';
  const groups = GROUPS.map((g) => {
    const items = g.kinds.filter((k) => availability(s, k).ok && !superseded(s, k)).map((k) => tool(game, k));
    if (g.label === 'Network' && techReady(s, 'cables')) {
      const NC = BALANCE.network.cable;
      items.push(`<button class="tool ${game.ui.cableMode ? 'active' : ''}" data-act="cable-tool" title="${esc(`Cable (K): link racks and switches into one cluster that pools its compute. ${formatMoney(NC.base)} + ${formatMoney(NC.perTile)} per tile, up to ${NC.maxTiles} tiles. Click one, then the next.`)}">
        <kbd>K</kbd><span class="glyph">🔌</span><span class="name">Cable</span><span class="price">${formatMoney(NC.base)}+</span></button>`);
    }
    return items.length ? `<div class="dock-group"><span class="label">${g.label}</span><div class="dock-items">${items.join('')}</div></div>` : '';
  }).join('');
  const idea = ideaTool(s);
  const block = expandBlock(s);
  const cost = expandCost(s);
  // Room tools are small: they're used less than building (DESIGN §25.9).
  const expand = `<button class="mini ${block || s.cash < cost ? 'poor' : ''}" data-act="expand" title="${esc(block ?? `Expand the room by ${BALANCE.room.expandCols} columns: ${formatMoney(cost)}`)}">↔</button>`;
  const overlay = (o: 'heat' | 'power', glyph: string, title: string) =>
    `<button class="mini ${game.ui.overlay === o ? 'on' : ''}" data-act="overlay" data-overlay="${o}" title="${esc(title)}">${glyph}</button>`;
  const views = `<div class="dock-group"><span class="label">Room</span><div class="mini-grid">${expand}${overlay('heat', '🌡', 'Heat map (H): hover a tile for its °C')}${overlay('power', '⚡', 'Power map (P): what draws what')}</div></div>`;
  const ideaGroup = idea ? `<div class="dock-group"><span class="label">Next</span><div class="dock-items">${idea}</div></div>` : '';
  return `<div class="glass">${groups}${ideaGroup}${views}</div>`;
}
