// Milestones (V24, DESIGN §31.3): owning enough servers of a kind doubles the compute of every server of that kind,
// once for each threshold reached. What counts is how many you own now, failed ones included: selling below a
// threshold loses its doubling. The multiplier reaches the game through mods.kindMult (core/derived/index.ts).
import { BALANCE, SERVER_KINDS, type ItemKind, type ServerKind } from '../../content/index';
import { safe } from '../ops/num';

const MS = BALANCE.milestones;

/** The thresholds of `kind` that `owned` servers have reached. */
export function milestonesReached(kind: ServerKind, owned: number): number {
  const def = MS.kinds[kind];
  let reached = 0;
  for (const at of def.at) if (owned >= at) reached += 1;
  const last = def.at[def.at.length - 1] ?? 0;
  if (def.every > 0 && owned >= last) reached += Math.floor((owned - last) / def.every);
  return reached;
}

/** How many servers of `kind` the next threshold needs, or null when there is none left. */
export function nextMilestone(kind: ServerKind, owned: number): number | null {
  const def = MS.kinds[kind];
  for (const at of def.at) if (owned < at) return at;
  if (def.every <= 0) return null;
  const last = def.at[def.at.length - 1] ?? 0;
  return last + (Math.floor((owned - last) / def.every) + 1) * def.every;
}

/** The threshold before the next (0 before the first): where the Room's meter starts. */
export function prevMilestone(kind: ServerKind, owned: number): number {
  const def = MS.kinds[kind];
  let prev = 0;
  for (const at of def.at) if (owned >= at) prev = at;
  const last = def.at[def.at.length - 1] ?? 0;
  if (def.every > 0 && owned >= last) prev = last + Math.floor((owned - last) / def.every) * def.every;
  return prev;
}

/** Each server kind's compute multiplier for the counts owned. */
export function kindMultOf(owned: Partial<Record<ItemKind, number>>): Record<ServerKind, number> {
  const out = {} as Record<ServerKind, number>;
  for (const kind of SERVER_KINDS) out[kind] = safe(MS.mult ** milestonesReached(kind, owned[kind] ?? 0));
  return out;
}
