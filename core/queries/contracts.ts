// Contracts, read-only (spec §6.4, §7): compute by role, what each contract needs, and who gets
// served. Ported from src/sim/contracts.ts.
import { BALANCE, type Role } from '../../content/index';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import type { Contract, Entity, Game } from '../types/index';
import { ddosFactor } from './ddos';
import { placedStats, rackRole } from './stats';

const C = BALANCE.contracts;
const CT = BALANCE.clientTypes;
const ST = BALANCE.streaming;

export function clampRep(rep: number): number {
  return Math.min(C.repMax, Math.max(C.repMin, rep));
}

/** Streaming demand multiplier for an hour of the day. */
export function streamingMult(hour: number): number {
  if (hour >= ST.eveningFrom) return ST.eveningMult;
  if (hour < ST.nightUntil) return ST.nightMult;
  return 1;
}

/** Compute a contract needs at `tick`: a Traffic Spike (decision C4) and Streaming's hour of day, rounded up. */
export function contractNeed(c: Contract, tick: number): number {
  let mult = c.spikeTicks > 0 ? BALANCE.events.spike.mult : 1;
  if (c.type === 'streaming') mult *= streamingMult(tick % BALANCE.time.ticksPerDay);
  return mult === 1 ? c.compute : Math.ceil(c.compute * mult);
}

/** What a contract pays per tick after pay multipliers (applied at payout, so active contracts benefit at once). */
export function effectivePay(c: Pick<Contract, 'payPerTick'>, m: Mods): number {
  return c.payPerTick * m.payMult;
}

/** Online compute of one rack for its role (Overclocking and the rack's parts apply). */
export function rackCompute(e: Entity, m: Mods): number {
  let total = 0;
  for (const server of e.slots ?? []) if (server?.status === 'online') total += placedStats(server.kind, e, m).compute;
  return total;
}

/** Online compute of every rack in `role`, before any network overhead. */
export function roleCompute(g: Game, role: Role, m: Mods = derive(g).mods): number {
  let total = 0;
  for (const e of derive(g).holders) if (rackRole(e) === role) total += rackCompute(e, m);
  return total;
}

/** Compute available to contracts: racks with no studio task (they needn't be linked). */
export function onlineCompute(g: Game, m: Mods = derive(g).mods): number {
  return roleCompute(g, 'contracts', m);
}

export interface Allocation {
  available: number;
  used: number;
  /** Contracts that got everything they need this tick. */
  servedIds: number[];
  /** Share of its need each contract got this tick (0–1), by id. */
  fraction: Record<number, number>;
}

/**
 * Partial service: oldest first, each contract takes what it needs or whatever is left. Research Batch
 * clients are flexible, so they come after everyone else (decision C7a). A leaking DDoS attack knocks
 * out a share of public compute first.
 */
export function allocate(g: Game, m: Mods = derive(g).mods): Allocation {
  const w = g.world;
  const available = onlineCompute(g, m) * ddosFactor(g, m);
  let left = available;
  const servedIds: number[] = [];
  const fraction: Record<number, number> = {};
  const flexible = (c: Contract) => (CT[c.type].strictness === 0 ? 1 : 0);
  const ordered = [...w.contracts.active].sort((a, b) => flexible(a) - flexible(b) || a.acceptedAtTick - b.acceptedAtTick || a.id - b.id);
  for (const c of ordered) {
    const need = contractNeed(c, w.tick);
    const give = Math.min(need, left);
    left -= give;
    const f = need > 0 ? give / need : 1;
    fraction[c.id] = f;
    if (f >= 1) servedIds.push(c.id);
  }
  return { available, used: available - left, servedIds, fraction };
}
