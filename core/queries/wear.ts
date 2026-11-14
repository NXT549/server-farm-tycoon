// Wear, read-only (decision W1): how fast a server ages and how likely a worn one is to fail.
// Ported from src/sim/modifiers.ts.
import { BALANCE } from '../../content/index';
import type { Entity } from '../types/index';
import { rackRole } from './stats';

const W = BALANCE.wear;

/** Wear gained per online tick on a rack at temperature `temp`: faster when hot or on heavy work. */
export function wearRate(rack: Pick<Entity, 'task'>, temp: number): number {
  const heat = temp > BALANCE.heat.crit ? W.critMult : temp > BALANCE.heat.warn ? W.hotMult : 1;
  return W.perTick * heat * (W.roleMult[rackRole(rack)] ?? 1);
}

/** Chance per tick that a server with this wear fails (0 below failFrom, quadratic above). */
export function wearFailChance(wear: number): number {
  if (wear < W.failFrom) return 0;
  const t = Math.min(1, (wear - W.failFrom) / (1 - W.failFrom));
  return W.failMax * t * t;
}
