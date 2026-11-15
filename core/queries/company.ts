// Rebirth arithmetic and the Founder Skill Tree's rules (DESIGN §13.5, §17.2, decisions RB1–RB4, ST1).
// Read-only. Ported from src/actions.ts (founderPointsFor, salePoints, nextPointAt) and
// src/sim/skilltree.ts (perkReachable); the tree itself is data in content/skilltree.ts.
import { BALANCE, perkParent, type PerkId } from '../../content/index';
import type { Game } from '../types/index';

/** ◆ = floor(sqrt(run lifetime / pointsDivisor)) (decision RB1). */
export function founderPointsFor(lifetime: number): number {
  return Math.floor(Math.sqrt(Math.max(0, lifetime) / BALANCE.rebirth.pointsDivisor));
}

/** ◆ for selling this company now: the formula × Golden Parachute (DESIGN §17.2). */
export function salePoints(g: Game): number {
  return Math.floor(founderPointsFor(g.world.lifetimeEarnings) * (1 + BALANCE.perks.goldenParachute.perLevel * g.profile.perks.goldenParachute));
}

/** Run lifetime earnings needed for the next ◆ (the UI's preview). */
export function nextPointAt(lifetime: number): number {
  const next = founderPointsFor(lifetime) + 1;
  return next * next * BALANCE.rebirth.pointsDivisor;
}

/** Whether the tree lets you buy (more of) this node: its parent has a level. */
export function perkReachable(g: Game, id: PerkId): boolean {
  const parent = perkParent(id);
  return parent === null || g.profile.perks[parent] > 0;
}

/** Between companies: the last one was sold or went bankrupt (legacy `betweenRuns || gameOver`). */
export function betweenCompanies(g: Game): boolean {
  return g.world.status !== 'running';
}
