// Autopilots (decision AU1), read-only: which run and what they cost. Ported from
// src/sim/automation.ts; the autopilots' own work is in core/systems/automation.ts. V22 keeps Self-healing alone
// until scripts replace it (M105).
import { AUTOPILOT_IDS, BALANCE, type AutopilotId } from '../../content/index';
import { derive } from '../derived/index';
import { effectiveEra, type Mods } from '../derived/mods';
import type { Game, World } from '../types/index';
import { hasTech } from './progression';

const AU = BALANCE.automation;

/** An autopilot runs once learned and switched on; in Autonomy they are always on. */
export function autopilotOn(w: World, id: AutopilotId): boolean {
  return hasTech(w, id) && (w.company.autopilots[id] || effectiveEra(w) >= AU.alwaysOnEra);
}

export function autopilotsOn(w: World): number {
  return AUTOPILOT_IDS.filter((id) => autopilotOn(w, id)).length;
}

/** $ an hour for every autopilot that runs (Change Control and the Efficiency Course cut it, V22). */
export function automationFee(g: Game, m: Mods = derive(g).mods): number {
  return autopilotsOn(g.world) * AU.feePerTick * m.feeMult;
}
