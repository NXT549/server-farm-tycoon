// Placing, selling and growing the room (spec §4, §5): what each costs or gives back and why it
// can't be done. Read-only; the build commands (core/commands/build.ts), the ghost colour and the
// panels all use it. Ported from src/actions.ts: placementError, sellValue, expandStep, expandCost, expandBlock,
// expandTierBlocked, canExpand.
import { BALANCE, type EntityKind, type EraId } from '../../content/index';
import { derive, entityAt } from '../derived/index';
import { MAX_ERA, eraDef } from '../derived/mods';
import type { Game, Reason, World } from '../types/index';
import { availability } from './availability';
import { cableRefund, priceOf, rackStepPrice, refundOf, serversRefund } from './prices';

/** A whole tile inside the room. */
export function inRoom(w: World, x: number, y: number): boolean {
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < w.room.cols && y < w.room.rows;
}

/**
 * Why `kind` can't be placed at (x, y), or null if it can. Same order as the legacy: locked, off the
 * floor, occupied, cash.
 */
export function placementError(g: Game, kind: EntityKind, x: number, y: number): Reason | null {
  const w = g.world;
  const avail = availability(w, kind);
  if (!avail.ok) return { code: 'locked', item: kind, era: avail.reason === 'era' ? avail.era : null, tech: avail.reason === 'tech' ? avail.tech : null };
  if (!inRoom(w, x, y)) return { code: 'outOfRoom' };
  if (entityAt(g, x, y)) return { code: 'occupied' };
  const cost = priceOf(g, kind);
  if (w.cash < cost) return { code: 'noCash', need: cost };
  return null;
}

/**
 * Refund for selling an entity: a share of the last one's price (V24, DESIGN §31.3), its cables, the servers in it (each
 * kind's last units) and the rack size steps bought.
 */
export function sellValue(g: Game, id: number): number {
  const w = g.world;
  const e = w.entities[id];
  if (!e) return 0;
  const d = derive(g);
  const m = d.mods;
  let value = refundOf(g, e.kind, m);
  for (const cableId of d.cablesOf.get(id) ?? []) {
    const cable = w.cables[cableId];
    if (cable) value += cableRefund(w, cable, m);
  }
  if (e.slots) value += serversRefund(g, e, m);
  if (e.slots) for (const step of BALANCE.racks.sizes) if (e.slots.length >= step.slots) value += Math.round(rackStepPrice(step.cost, m) * BALANCE.sellRefund);
  return value;
}

/**
 * Columns the next expansion adds: a full block, or what is left under the era's cap (v2.2, B16: a room one block
 * short of the cap could never reach it, so Full Floor depended on the order of moves). 0 when the cap is reached.
 */
export function expandStep(g: Game): number {
  return Math.max(0, Math.min(BALANCE.room.expandCols, derive(g).mods.roomMaxCols - g.world.room.cols));
}

/** A full block's price, ×expandMult per expansion so far; a partial block costs its share of it. */
export function expandCost(g: Game): number {
  const r = BALANCE.room;
  const step = expandStep(g) || r.expandCols;
  return Math.round((r.expandBaseCost * r.expandMult ** g.world.room.expansions * step) / r.expandCols);
}

/** The era whose room cap would allow another expansion, if the current cap is what blocks it. */
export function expandEraBlocked(g: Game): EraId | null {
  const w = g.world;
  if (expandStep(g) > 0) return null;
  // From the company's own era, not the debug one: the legacy reads s.tier here.
  for (let era = w.era + 1; era <= MAX_ERA; era++) if (w.room.cols < eraDef(era as EraId).roomMaxCols) return era as EraId;
  return null;
}

/** Why the room can't grow (ignoring cash), or null. The era's room cap never shrinks a room. */
export function expandBlock(g: Game): Reason | null {
  if (expandStep(g) > 0) return null;
  const era = expandEraBlocked(g);
  return era !== null ? { code: 'roomNeedsEra', era } : { code: 'roomAtMax' };
}

export function canExpand(g: Game): boolean {
  return expandBlock(g) === null;
}
