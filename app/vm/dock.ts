// The build dock's view-model (rebuild step 8.3, DESIGN §25.9): big build buttons grouped by what they do, only
// the tech you have learned, one 💡 slot for the closest breakthrough, then the room tools. Pure: it reads the
// Game and returns plain data; picking and placing go through app/input/tools.ts. Ported from src/render/dock.ts.
import { BALANCE, type EntityKind, type EraId, type TechId } from '../../content/index';
import { derive, effectiveEra, eraDef, type Game } from '../../core/index';
import { availability } from '../../core/queries/availability';
import { expandBlock, expandCost } from '../../core/queries/build';
import { coolingOf } from '../../core/queries/heat';
import { priceOf } from '../../core/queries/prices';
import { hasTech, nextBreakthroughs, techDef, techProgress } from '../../core/queries/progression';
import { BUILD_HOTKEYS } from '../input/tools';
import { reasonText } from '../text/en';
import { techHint } from '../text/era';
import { formatMoney, formatNumber } from '../text/format';
import { BUILD_DEFS, TECH_LABEL } from '../text/labels';

const PERCENT = 100;
const TENTH = 10; // cooling is shown to one decimal
const IDEA_LOOKAHEAD = 8;

/** Dock groups in order; an item appears once it is usable. */
const GROUPS: { label: string; kinds: EntityKind[] }[] = [
  { label: 'Compute', kinds: ['shelf', 'rack'] },
  { label: 'Network', kinds: ['netSwitch'] },
  { label: 'Cooling', kinds: ['boxFan', 'fanWall', 'crac', 'chiller'] },
  { label: 'Power', kinds: ['pdu', 'substation', 'ups', 'battery'] },
  { label: 'Defence', kinds: ['firewall'] },
];

/** Short names that fit a dock button. */
const SHORT: Record<EntityKind, string> = {
  shelf: 'Shelf', boxFan: 'Box Fan', rack: 'Rack', netSwitch: 'Switch', fanWall: 'Fan Wall', crac: 'CRAC', chiller: 'Chiller',
  pdu: 'PDU', substation: 'Substation', ups: 'UPS', battery: 'Battery', firewall: 'Firewall',
};

/** Stand-ins for the item pictures until the canvas art lands (Phase 9, step 9.2). */
export const GLYPH: Record<EntityKind, string> = {
  shelf: '🗄', rack: '🖥', netSwitch: '🔀', boxFan: '🌀', fanWall: '💨', crac: '❄', chiller: '🧊',
  pdu: '⚡', substation: '🏭', ups: '🔄', battery: '🔋', firewall: '🛡',
};

/** The Basement's kit leaves the dock once the Garage's replaces it, unless some is still in the room. */
const SUPERSEDED_BY: Partial<Record<EntityKind, EntityKind>> = { shelf: 'rack', boxFan: 'fanWall' };

export interface DockTool {
  kind: EntityKind;
  glyph: string;
  name: string;
  hotkey: string;
  price: string;
  /** Not enough cash to build one. */
  poor: boolean;
  title: string;
}

export interface DockGroup {
  label: string;
  tools: DockTool[];
  /** The Network group carries the Cable button once cables are learned. */
  cable: { title: string; price: string } | null;
}

export interface IdeaVM {
  kind: TechId & EntityKind;
  glyph: string;
  name: string;
  label: string;
  title: string;
}

export interface DockVM {
  groups: DockGroup[];
  idea: IdeaVM | null;
  expand: { poor: boolean; title: string };
}

/** The tooltip line for an item, with the current (upgraded) cooling. */
export function blurbOf(g: Game, kind: EntityKind): string {
  const e = BALANCE.entities[kind];
  if (kind === 'boxFan' || kind === 'fanWall' || kind === 'crac' || kind === 'chiller') {
    return `${Math.round(coolingOf(kind, derive(g).mods) * TENTH) / TENTH} cooling to tiles within ${e.radius} · ${formatNumber(e.watts)}W`;
  }
  return BUILD_DEFS[kind].blurb;
}

function toolFor(g: Game, kind: EntityKind): DockTool {
  const def = BUILD_DEFS[kind];
  const price = priceOf(kind, derive(g).mods);
  const poor = g.world.cash < price;
  return {
    kind,
    glyph: GLYPH[kind],
    name: SHORT[kind],
    hotkey: BUILD_HOTKEYS[kind],
    price: formatMoney(price),
    poor,
    title: `${def.label} · ${formatMoney(price)} · ${blurbOf(g, kind)} (${BUILD_HOTKEYS[kind]})${poor ? '. Not enough cash yet.' : ''}`,
  };
}

function superseded(g: Game, kind: EntityKind): boolean {
  const better = SUPERSEDED_BY[kind];
  return better !== undefined && availability(g.world, better).ok && !Object.values(g.world.entities).some((e) => e.kind === kind);
}

/** The 💡 slot: the closest breakthrough that is a building, with how to learn it. */
function ideaFor(g: Game): IdeaVM | null {
  const w = g.world;
  const id = nextBreakthroughs(w, IDEA_LOOKAHEAD).find((t): t is TechId & EntityKind => t in BALANCE.entities);
  if (!id) return null;
  const p = techProgress(w, id);
  const pct = p.need > 0 ? Math.floor((PERCENT * p.have) / p.need) : 0;
  const era = techDef(id).era;
  const later = era > effectiveEra(w) ? ` Usable from the ${eraDef(era as EraId).name}.` : '';
  return {
    kind: id,
    glyph: GLYPH[id],
    name: SHORT[id],
    label: later && pct >= PERCENT ? eraDef(era as EraId).name : `💡 ${pct}%`,
    title: `Next breakthrough: ${TECH_LABEL[id]}. ${techHint(id)} (${pct}%).${later}`,
  };
}

/** Null while no company runs: the end and rebirth screens own the room then. */
export function dockVM(g: Game): DockVM | null {
  const w = g.world;
  if (w.status !== 'running') return null;
  const cable = BALANCE.network.cable;
  const groups = GROUPS.map((grp): DockGroup => ({
    label: grp.label,
    tools: grp.kinds.filter((k) => availability(w, k).ok && !superseded(g, k)).map((k) => toolFor(g, k)),
    cable:
      grp.label === 'Network' && hasTech(w, 'cables')
        ? { title: `Cable (K): link racks and switches into one cluster that pools its compute. ${formatMoney(cable.base)} + ${formatMoney(cable.perTile)} per tile, up to ${cable.maxTiles} tiles. Click one, then the next.`, price: `${formatMoney(cable.base)}+` }
        : null,
  })).filter((grp) => grp.tools.length > 0 || grp.cable !== null);
  const block = expandBlock(g);
  const cost = expandCost(w);
  return {
    groups,
    idea: ideaFor(g),
    expand: { poor: block !== null || w.cash < cost, title: block ? reasonText(block, 'room.expand') : `Expand the room by ${BALANCE.room.expandCols} columns: ${formatMoney(cost)}` },
  };
}
