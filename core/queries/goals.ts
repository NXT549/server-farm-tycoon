// Era goals (decision ER1): what it takes to move into an era, besides the turning-point act. Goals
// come from play, never lifetime earnings; Fast Track lowers them. Ported from src/sim/progression.ts. V22 (DESIGN
// §28.4): peakLoad is the most compute served at once, clients the contracts completed plus renewals accepted,
// automation the automation level (every learned script's level added up, §28.3).
import type { EraId } from '../../content/index';
import { derive } from '../derived/index';
import { MAX_ERA, eraDef } from '../derived/mods';
import type { Game, World } from '../types/index';
import { automationLevel } from './automation';

export const GOAL_KINDS = ['peakLoad', 'clients', 'attacks', 'rep', 'sites', 'automation'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

export interface Goal {
  kind: GoalKind;
  need: number;
  have: number;
  met: boolean;
}

function goalHave(w: World, kind: GoalKind): number {
  switch (kind) {
    case 'peakLoad':
      return w.progress.exp.peakLoad;
    case 'clients':
      return w.progress.exp.contracts;
    case 'attacks':
      return w.progress.exp.attacks;
    case 'rep':
      return w.reputation;
    case 'sites':
      return w.sites.length;
    case 'automation':
      return automationLevel(w);
  }
}

/** Every goal of `era`, in GOAL_KINDS order (the Basement has none). */
export function eraGoals(g: Game, era: EraId): Goal[] {
  const goals = eraDef(era).goals as Partial<Record<GoalKind, number>>;
  const mult = derive(g).mods.goalMult;
  const out: Goal[] = [];
  for (const kind of GOAL_KINDS) {
    const base = goals[kind];
    if (base === undefined || base <= 0) continue;
    const need = Math.ceil(base * mult);
    const have = goalHave(g.world, kind);
    out.push({ kind, need, have, met: have >= need });
  }
  return out;
}

export function goalsMet(g: Game, era: EraId): boolean {
  return eraGoals(g, era).every((x) => x.met);
}

export function nextEra(w: World): EraId | null {
  return w.era < MAX_ERA ? ((w.era + 1) as EraId) : null;
}
