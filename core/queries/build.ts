// Placing, selling and growing the room (spec §4, §5): what each costs or gives back and why it
// can't be done. Read-only; the build commands (core/commands/build.ts), the ghost colour and the
// panels all use it. Ported from src/actions.ts: placementError, sellValue, expandCost, expandBlock,
// expandTierBlocked, canExpand.
import { BALANCE, type EntityKind, type EraId } from '../../content/index';
import { derive, entityAt } from '../derived/index';
import { MAX_ERA, eraDef } from '../derived/mods';
import type { Game, Reason, World } from '../types/index';
import { availability } from './availability';
import { cableRefund, priceOf, rackStepPrice, refundOf, serverRefund } from './prices';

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
  const cost = priceOf(kind, derive(g).mods);
  if (w.cash < cost) return { code: 'noCash', need: cost };
  return null;
}

/** Refund for selling an entity: half its price, its cables, the servers in it and the rack size steps bought. */
export function sellValue(g: Game, id: number): number {
  const w = g.world;
  const e = w.entities[id];
  if (!e) return 0;
  const d = derive(g);
  const m = d.mods;
  let value = refundOf(e.kind, m);
  for (const cableId of d.cablesOf.get(id) ?? []) {
    const cable = w.cables[cableId];
    if (cable) value += cableRefund(w, cable, m);
  }
  for (const server of e.slots ?? []) if (server) value += serverRefund(server.kind, e, m);
  if (e.slots) for (const step of BALANCE.racks.sizes) if (e.slots.length >= step.slots) value += Math.round(rackStepPrice(step.cost, m) * BALANCE.sellRefund);
  return value;
}

/** What the next room expansion costs. */
export function expandCost(w: World): number {
  const r = BALANCE.room;
  return Math.round(r.expandBaseCost * r.expandMult ** w.room.expansions);
}

/** The era whose room cap would allow the next expansion, if the current cap is what blocks it. */
export function expandEraBlocked(g: Game): EraId | null {
  const w = g.world;
  const next = w.room.cols + BALANCE.room.expandCols;
  if (next <= derive(g).mods.roomMaxCols) return null;
  // From the company's own era, not the debug one: the legacy reads s.tier here.
  for (let era = w.era + 1; era <= MAX_ERA; era++) if (next <= eraDef(era as EraId).roomMaxCols) return era as EraId;
  return null;
}

/** Why the room can't grow (ignoring cash), or null. The era's room cap never shrinks a room. */
export function expandBlock(g: Game): Reason | null {
  if (g.world.room.cols + BALANCE.room.expandCols <= derive(g).mods.roomMaxCols) return null;
  const era = expandEraBlocked(g);
  return era !== null ? { code: 'roomNeedsEra', era } : { code: 'roomAtMax' };
}

export function canExpand(g: Game): boolean {
  return expandBlock(g) === null;
}
