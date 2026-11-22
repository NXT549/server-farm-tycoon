// The tool in hand and the Esc ladder (rebuild step 7.3, docs/ARCHITECTURE.md §2.4). The tool is a small
// state machine: idle, build(item) or cable(from?). Every click on the room goes through clickTile(),
// which turns it into at most one command; nothing here touches the game except through the store.
import type { EntityKind } from '../../content/index';
import { derive, entityAt, type Game, type Reason } from '../../core/index';
import { isNode } from '../../core/derived/topology';
import { availability } from '../../core/queries/availability';
import { priceOf } from '../../core/queries/prices';
import { hasTech } from '../../core/queries/progression';
import { lockText } from '../text/era';
import { formatMoney } from '../text/format';
import { BUILD_DEFS } from '../text/labels';
import type { Store } from '../store';
import type { View } from '../view/state';

/** The order the build dock lists items in. */
export const BUILD_ORDER: readonly EntityKind[] = ['shelf', 'rack', 'netSwitch', 'boxFan', 'fanWall', 'crac', 'chiller', 'pdu', 'substation', 'ups', 'battery', 'firewall'];

/** The key that picks each item up. Used by the keymap and printed on the dock and in the Handbook. */
export const BUILD_HOTKEYS: Readonly<Record<(typeof BUILD_ORDER)[number], string>> = {
  shelf: 'Q',
  rack: 'R',
  netSwitch: 'N',
  boxFan: 'V',
  fanWall: 'F',
  crac: 'C',
  chiller: 'L',
  pdu: 'E',
  substation: 'G',
  ups: 'U',
  battery: 'T',
  firewall: 'X',
};

export function hotkeyToKind(key: string): EntityKind | undefined {
  const upper = key.toUpperCase();
  return BUILD_ORDER.find((k) => BUILD_HOTKEYS[k] === upper);
}

/** Picks an item up to place. Armed buttons disarm: anything else the player does elsewhere ends the confirmation. */
export function startBuild(v: View, item: EntityKind): void {
  v.tool.value = { kind: 'build', item };
  v.selection.value = null;
  v.confirm.value = null;
}

/** K: the cable tool on, or off. */
export function toggleCable(v: View): void {
  v.tool.value = v.tool.value.kind === 'cable' ? { kind: 'idle' } : { kind: 'cable', from: null };
  v.confirm.value = null;
}

/** Something to tell the player instead of doing what they pressed. */
export interface Refusal {
  level: 'info' | 'warn';
  text: string;
}

/**
 * Picks an item up the way the dock and its hotkey do (legacy startBuild): pressing it again puts it down, a
 * locked item says what unlocks it, and an empty purse says what it costs. Null when it is now in hand (or down).
 */
export function pickBuild(g: Game, v: View, item: EntityKind): Refusal | null {
  const tool = v.tool.value;
  // Choosing a building always leaves the cable tool.
  if (tool.kind === 'cable') v.tool.value = { kind: 'idle' };
  if (tool.kind === 'build' && tool.item === item) {
    v.tool.value = { kind: 'idle' };
    return null;
  }
  const avail = availability(g.world, item);
  if (!avail.ok) return { level: 'info', text: `${BUILD_DEFS[item].label}: ${lockText(avail.reason === 'era' ? avail.era : null, avail.reason === 'tech' ? avail.tech : null)}` };
  const price = priceOf(item, derive(g).mods);
  if (g.world.cash < price) return { level: 'warn', text: `Not enough cash (${formatMoney(price)} needed)` };
  startBuild(v, item);
  return null;
}

/** K and the dock's Cable button: the tool is a Garage kit item, so before that it says where it comes from. */
export function pickCable(g: Game, v: View): Refusal | null {
  if (!hasTech(g.world, 'cables')) {
    const a = availability(g.world, 'netSwitch');
    const why = !a.ok ? lockText(a.reason === 'era' ? a.era : null, a.reason === 'tech' ? a.tech : null) : '';
    return { level: 'info', text: why || 'Network cables come with the Garage' };
  }
  toggleCable(v);
  return null;
}

/**
 * Esc, and a right-click that was not a drag: one step back. The cable in hand first, then the cable
 * tool, then an armed confirmation, then the item in hand, then the selection (DESIGN §23.1).
 */
export function cancel(v: View): void {
  const tool = v.tool.value;
  if (tool.kind === 'cable') {
    v.tool.value = tool.from !== null ? { kind: 'cable', from: null } : { kind: 'idle' };
  } else if (v.confirm.value !== null) {
    v.confirm.value = null;
  } else if (tool.kind === 'build') {
    v.tool.value = { kind: 'idle' };
  } else {
    v.selection.value = null;
  }
}

export interface Click {
  x: number;
  y: number;
  shift: boolean;
}

/** What a left click on a tile does, given the tool in hand. Returns the reason when the command it made was refused. */
export function clickTile(store: Store, v: View, at: Click): Reason | null {
  const g: Game = store.game;
  const tool = v.tool.value;
  if (tool.kind === 'cable') {
    // The first click picks a node; each next click lays a cable from it and moves on.
    const node = entityAt(g, at.x, at.y);
    if (!node || !isNode(node.kind)) return null;
    v.selection.value = node.id;
    if (tool.from === null || tool.from === node.id) {
      v.tool.value = { kind: 'cable', from: tool.from === node.id ? null : node.id };
      return null;
    }
    const refused = store.dispatch({ t: 'link', a: tool.from, b: node.id });
    if (refused === null) v.tool.value = { kind: 'cable', from: node.id };
    return refused;
  }
  if (tool.kind === 'build') {
    const refused = store.dispatch({ t: 'place', kind: tool.item, x: at.x, y: at.y });
    if (refused === null && !at.shift) {
      // Without Shift, leave build mode and select what was just placed (spec §5).
      v.tool.value = { kind: 'idle' };
      v.selection.value = entityAt(store.game, at.x, at.y)?.id ?? null;
    }
    return refused;
  }
  v.selection.value = entityAt(g, at.x, at.y)?.id ?? null;
  return null;
}
