// Pure player/debug actions (DESIGN §5, decision A1). Each clones once, validates, and returns
// a new state or a reason. Never mutate the input state.
import { BALANCE } from './balance';
import { BUILD_DEFS, isUnlocked, unlockText } from './entities';
import { formatMoney } from './format';
import { entityAt, findEntity, inRoom, type EntityKind, type GameState, type Speed } from './state';

export type ActionResult = { ok: true; state: GameState; warning?: string } | { ok: false; reason: string };

function draft(s: GameState): GameState {
  return structuredClone(s);
}

function fail(reason: string): ActionResult {
  return { ok: false, reason };
}

function refund(cost: number): number {
  return Math.round(cost * BALANCE.sellRefund);
}

export function setSpeed(s: GameState, speed: Speed): ActionResult {
  if (s.flags.gameOver) return fail('Game over');
  const d = draft(s);
  d.speed = speed;
  if (speed > 0) d.flags.hints.unpaused = true;
  return { ok: true, state: d };
}

// ---- Placement (spec §4, §5) ----

/** Why `kind` can't be placed at (x, y), or null if it can. Read-only; also drives the ghost colour. */
export function placementError(s: GameState, kind: EntityKind, x: number, y: number): string | null {
  const def = BALANCE.entities[kind];
  if (!isUnlocked(s, def.unlock)) return `${BUILD_DEFS[kind].label}: ${unlockText(def.unlock)}`;
  if (!inRoom(s, x, y)) return "Can't build there";
  if (entityAt(s, x, y)) return 'Tile is occupied';
  if (s.cash < def.cost) return `Not enough cash (${formatMoney(def.cost)} needed)`;
  return null;
}

export function placeEntity(s: GameState, kind: EntityKind, x: number, y: number): ActionResult {
  if (s.flags.gameOver) return fail('Game over');
  const err = placementError(s, kind, x, y);
  if (err) return fail(err);
  const d = draft(s);
  const def = BALANCE.entities[kind];
  d.cash -= def.cost;
  const id = d.nextId++;
  d.entities.push(kind === 'rack' ? { id, kind, x, y, slots: new Array(def.slots).fill(null) } : { id, kind, x, y });
  return { ok: true, state: d };
}

/** Refund for selling an entity, including any servers in a rack. */
export function sellValue(s: GameState, id: number): number {
  const e = findEntity(s, id);
  if (!e) return 0;
  let value = refund(BALANCE.entities[e.kind].cost);
  for (const server of e.slots ?? []) if (server) value += refund(BALANCE.servers[server.kind].cost);
  return value;
}

export function sellEntity(s: GameState, id: number): ActionResult {
  if (s.flags.gameOver) return fail('Game over');
  if (!findEntity(s, id)) return fail('Nothing to sell');
  const d = draft(s);
  d.cash += sellValue(s, id);
  d.entities = d.entities.filter((e) => e.id !== id);
  return { ok: true, state: d };
}

// ---- Room expansion (spec §4) ----

export function expandCost(s: GameState): number {
  const r = BALANCE.room;
  return Math.round(r.expandBaseCost * r.expandMult ** s.expansions);
}

export function canExpand(s: GameState): boolean {
  return s.roomCols + BALANCE.room.expandCols <= BALANCE.room.maxCols;
}

export function expandRoom(s: GameState): ActionResult {
  if (s.flags.gameOver) return fail('Game over');
  if (!canExpand(s)) return fail('The room is already at its maximum size');
  const cost = expandCost(s);
  if (s.cash < cost) return fail(`Not enough cash (${formatMoney(cost)} needed)`);
  const d = draft(s);
  d.cash -= cost;
  const oldCols = d.roomCols;
  const newCols = oldCols + BALANCE.room.expandCols;
  // Temps are row-major, so re-lay them out at the new width; new floor starts at ambient.
  const temps = new Array<number>(newCols * d.roomRows).fill(BALANCE.heat.ambient);
  for (let y = 0; y < d.roomRows; y++) {
    for (let x = 0; x < oldCols; x++) temps[y * newCols + x] = s.temps[y * oldCols + x] ?? BALANCE.heat.ambient;
  }
  d.temps = temps;
  d.roomCols = newCols;
  d.expansions += 1;
  return { ok: true, state: d };
}

// ---- Debug (spec §12). Only reachable from debug.ts, which is DEV-only. ----

export function debugAddCash(s: GameState): ActionResult {
  const d = draft(s);
  d.cash += BALANCE.ui.debugCash; // lifetime unchanged (decision L1)
  return { ok: true, state: d };
}

export function debugUnlockAll(s: GameState): ActionResult {
  const d = draft(s);
  d.flags.unlockAll = true;
  return { ok: true, state: d };
}
