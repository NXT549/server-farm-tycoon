// A server's effective numbers: the chassis × upgrades × the parts of the rack it sits in, with
// compute for the rack's role. Systems read stats here, never straight from the balance tables
// (ported from src/sim/modifiers.ts). Every function takes the Mods to use: inside a tick that is
// ctx.mods (fixed at the tick's start), elsewhere derive(game).mods.
import { BALANCE, DEFAULT_BUILD, PART_SLOTS, type EntityKind, type PartSlot, type Role, type ServerBuild, type ServerKind } from '../../content/index';
import type { Mods } from '../derived/mods';
import type { Entity } from '../types/index';

export interface ServerStats {
  /** Whole watts. */
  watts: number;
  /** Fractional; displays round it. */
  compute: number;
  heat: number;
}

export interface PartDef {
  tier: number;
  costFrac: number;
  watts: number;
  heat: number;
  /** Compute multiplier by rack role; a missing role means ×1. */
  compute: Partial<Record<Role, number>>;
}

export function rackRole(e: Pick<Entity, 'task'>): Role {
  return e.task?.kind ?? 'contracts';
}

export function rackBuild(e: Pick<Entity, 'build'>): ServerBuild {
  return e.build ?? DEFAULT_BUILD;
}

export function partDef(slot: PartSlot, id: string): PartDef {
  const def = (BALANCE.parts[slot] as Record<string, PartDef>)[id];
  if (!def) throw new Error(`No part ${slot}/${id}`);
  return def;
}

export function serverStats(kind: ServerKind, m: Mods): ServerStats {
  const def = BALANCE.servers[kind];
  return { watts: Math.round(def.watts * m.wattsMult), compute: def.compute * m.computeMult, heat: def.heat * m.heatMult };
}

/** A server's stats where it sits. The default build gives exactly serverStats (identity rule). */
export function placedStats(kind: ServerKind, rack: Pick<Entity, 'task' | 'build' | 'tuned'>, m: Mods): ServerStats {
  const base = serverStats(kind, m);
  const build = rackBuild(rack);
  const role = rackRole(rack);
  let watts = 1;
  let heat = 1;
  let compute = 1;
  for (const slot of PART_SLOTS) {
    const def = partDef(slot, build[slot]);
    watts *= def.watts;
    heat *= def.heat;
    compute *= def.compute[role] ?? 1;
  }
  // A tune-up's bonus (M95) multiplies the holder's compute while it lasts; watts and heat are the parts' alone.
  const tuned = rack.tuned ? 1 + rack.tuned.bonus : 1;
  return { watts: watts === 1 ? base.watts : Math.round(base.watts * watts), compute: base.compute * compute * tuned, heat: base.heat * heat };
}

/** Watts an entity draws by itself (cooling, UPS, firewalls). Efficient PSUs don't touch it. */
export function entityWatts(kind: EntityKind): number {
  return BALANCE.entities[kind].watts;
}
