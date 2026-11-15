// Autopilots (decision AU1), read-only: which run and what they cost. Ported from
// src/sim/automation.ts; the autopilots' own work is ported in rebuild step 4.9, once the commands
// they act through exist.
import { AUTOPILOT_IDS, BALANCE, type AutopilotId } from '../../content/index';
import { effectiveEra } from '../derived/mods';
import type { World } from '../types/index';
import { hasTech } from './progression';

const AU = BALANCE.automation;

/** An autopilot runs once learned and switched on; in Autonomy they are always on. */
export function autopilotOn(w: World, id: AutopilotId): boolean {
  return hasTech(w, id) && (w.company.autopilots[id] || effectiveEra(w) >= AU.alwaysOnEra);
}

export function autopilotsOn(w: World): number {
  return AUTOPILOT_IDS.filter((id) => autopilotOn(w, id)).length;
}

/** $ an hour for every autopilot that runs: the people and software behind it. */
export function automationFee(w: World): number {
  return autopilotsOn(w) * AU.feePerTick;
}
