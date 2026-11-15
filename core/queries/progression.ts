// Tech from doing (decisions RT1, TE2, TE3): what a tech needs, whether it is learned, and how close
// the next breakthroughs are. Ported from src/sim/progression.ts; availability and era goals join it
// with the commands that use them (Phase 4).
import { BALANCE, TECH_IDS, type ExpId, type TechId } from '../../content/index';
import { effectiveEra } from '../derived/mods';
import type { World } from '../types/index';

export interface TechDef {
  era: number;
  exp: ExpId | 'kit';
  need: number;
}

export function techDef(id: TechId): TechDef {
  return BALANCE.tech[id] as TechDef;
}

/** Learned (or debug "Unlock all"). Learned tech is always usable: it can only be learned in its era. */
export function hasTech(w: World, id: TechId): boolean {
  return w.debug.unlockAll || w.progress.tech.includes(id);
}

/** Progress toward learning a tech: experience have / need (kit techs: 0 / 0). */
export function techProgress(w: World, id: TechId): { have: number; need: number } {
  const def = techDef(id);
  if (def.exp === 'kit') return { have: 0, need: 0 };
  return { have: Math.min(def.need, w.progress.exp[def.exp]), need: def.need };
}

/** Can this tech be learned from experience now (not yet learned, not a kit, its era reached)? */
export function learnable(w: World, id: TechId): boolean {
  const def = techDef(id);
  return def.exp !== 'kit' && !w.progress.tech.includes(id) && effectiveEra(w) >= def.era;
}

/** The closest breakthroughs: unlearned, non-kit techs of this era or the next, most progress first. */
export function nextBreakthroughs(w: World, n: number): TechId[] {
  const era = effectiveEra(w);
  const open = TECH_IDS.filter((id) => techDef(id).exp !== 'kit' && !w.progress.tech.includes(id) && techDef(id).era <= era + 1);
  open.sort((a, b) => {
    const pa = techProgress(w, a);
    const pb = techProgress(w, b);
    return pb.have / pb.need - pa.have / pa.need;
  });
  return open.slice(0, n);
}
