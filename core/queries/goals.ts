// Era goals (decision ER1): what it takes to move into an era, besides the turning-point act. Goals
// come from play, never lifetime earnings; Fast Track lowers them. Ported from src/sim/progression.ts.
import { AUTOPILOT_IDS, type EraId } from '../../content/index';
import { derive } from '../derived/index';
import { MAX_ERA, eraDef } from '../derived/mods';
import type { Game, World } from '../types/index';

export const GOAL_KINDS = ['peakPlayers', 'releases', 'attacks', 'liveGames', 'rep', 'sites', 'autopilots'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];

export interface Goal {
  kind: GoalKind;
  need: number;
  have: number;
  met: boolean;
}

function goalHave(w: World, kind: GoalKind): number {
  switch (kind) {
    case 'peakPlayers':
      return w.progress.exp.peakPlayers;
    case 'releases':
      return w.studio.releases;
    case 'attacks':
      return w.progress.exp.attacks;
    case 'liveGames':
      return w.studio.games.length;
    case 'rep':
      return w.reputation;
    case 'sites':
      return w.sites.length;
    case 'autopilots':
      return AUTOPILOT_IDS.filter((id) => w.progress.tech.includes(id) && w.company.autopilots[id]).length;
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
