// What the player can build, rack and buy (decisions RT1, TE2): learned tech is always usable;
// otherwise its era comes first, then the experience that teaches it. Ported from
// src/sim/progression.ts (techOf, availability, upgradeTech) and src/actions.ts (partOpen).
import { BALANCE, type EraId, type ItemKind, type PartSlot, type TechId, type UpgradeId } from '../../content/index';
import { effectiveEra } from '../derived/mods';
import type { World } from '../types/index';
import { hasTech, techDef } from './progression';
import { partDef } from './stats';

/** The tech an item needs, or null for items anyone can build. */
export function techOf(item: ItemKind): TechId | null {
  return item in BALANCE.tech ? (item as TechId) : null;
}

export type Availability = { ok: true } | { ok: false; reason: 'era'; era: EraId } | { ok: false; reason: 'tech'; tech: TechId };

/** Can the player build or rack `item` (ignoring cash)? */
export function availability(w: World, item: ItemKind): Availability {
  const id = techOf(item);
  if (id === null || hasTech(w, id)) return { ok: true };
  const def = techDef(id);
  if (effectiveEra(w) < def.era) return { ok: false, reason: 'era', era: def.era as EraId };
  return { ok: false, reason: 'tech', tech: id };
}

/** An Improvement can also need a tech (Rooftop Solar, Traffic Filtering). */
export function upgradeTech(id: UpgradeId): TechId | null {
  return (BALANCE.upgradeTech[id] as TechId | undefined) ?? null;
}

/** A server part is open from its era. */
export function partOpen(w: World, slot: PartSlot, id: string): boolean {
  return effectiveEra(w) >= partDef(slot, id).tier;
}
