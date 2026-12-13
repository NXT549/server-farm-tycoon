// Scripts (V22, DESIGN §28.3, decision SC1), read-only: what each one is, whether it is learned and runs, how close it
// is to being learned, its level's row, what the next level costs, what running scripts cost, the automation level,
// Hands-off and lights out. The runner is core/systems/automation.ts; the commands are core/commands/scripts.ts.
import { BALANCE, CHORE_IDS, SCRIPT_IDS, type ExpId, type ScriptId } from '../../content/index';
import { derive } from '../derived/index';
import { effectiveEra, type Mods } from '../derived/mods';
import type { Game, World } from '../types/index';

const AU = BALANCE.automation;
/** While the Orchestrator runs, every script runs each hour (DESIGN §28.3). */
const EVERY_HOUR = 1;

export interface ScriptDef {
  era: number;
  exp: ExpId;
  need: number;
  hours: number;
  priceBase: number;
  every: readonly number[];
  jobs: readonly (number | 'all')[];
  fee: readonly number[];
}

export function scriptDef(id: ScriptId): ScriptDef {
  return BALANCE.scripts[id] as ScriptDef;
}

/** The row of a level's table for `level` (1 to the last level). */
export function levelRow<T>(row: readonly T[], level: number): T {
  const i = Math.min(row.length, Math.max(1, level)) - 1;
  const v = row[i];
  if (v === undefined) throw new Error(`No level ${level}`);
  return v;
}

/** The script's level: 0 until it is learned. */
export function scriptLevel(w: World, id: ScriptId): number {
  return w.automation.scripts[id].level;
}

export function scriptLearned(w: World, id: ScriptId): boolean {
  return scriptLevel(w, id) > 0;
}

/** A script runs once learned and switched on; from the always-on era every learned script runs. */
export function scriptOn(w: World, id: ScriptId): boolean {
  const s = w.automation.scripts[id];
  return s.level > 0 && (s.on || effectiveEra(w) >= AU.alwaysOnEra);
}

/** How far along learning is, from doing and research together: exp / need + study / hours (learned at 1, in its era). */
export function scriptRatio(w: World, id: ScriptId): number {
  const def = scriptDef(id);
  return w.progress.exp[def.exp] / def.need + w.research.study[id] / def.hours;
}

/** Learning in the chore's own units, research counted as need × study / hours. */
export function scriptProgress(w: World, id: ScriptId): { have: number; need: number } {
  const need = scriptDef(id).need;
  return { have: Math.min(need, need * scriptRatio(w, id)), need };
}

/** Not learned yet, and its era is reached. */
export function scriptLearnable(w: World, id: ScriptId): boolean {
  return !scriptLearned(w, id) && effectiveEra(w) >= scriptDef(id).era;
}

/** Hours between runs at its level; each hour while the Orchestrator runs. */
export function everyOf(w: World, id: ScriptId): number {
  if (id !== 'orchestrator' && scriptOn(w, 'orchestrator')) return EVERY_HOUR;
  return levelRow(scriptDef(id).every, scriptLevel(w, id));
}

/** Chores a run does at its level (Infinity: every one waiting). */
export function jobsOf(w: World, id: ScriptId): number {
  const jobs = levelRow(scriptDef(id).jobs, scriptLevel(w, id));
  return jobs === 'all' ? Infinity : jobs;
}

/** The share the Orchestrator cuts off every other script's fee while it runs (0 when it doesn't). */
export function orchestratorCut(w: World): number {
  return scriptOn(w, 'orchestrator') ? levelRow(BALANCE.scripts.orchestrator.cut, scriptLevel(w, 'orchestrator')) : 0;
}

/** $ an hour it would cost at `level`, after Change Control, the Efficiency Course and the Orchestrator. */
export function feeAt(g: Game, id: ScriptId, level: number, m: Mods = derive(g).mods): number {
  const cut = id === 'orchestrator' ? 0 : orchestratorCut(g.world);
  return levelRow(scriptDef(id).fee, level) * (1 - cut) * m.feeMult;
}

/** $ an hour while it runs, at its level. */
export function feeOf(g: Game, id: ScriptId, m: Mods = derive(g).mods): number {
  return feeAt(g, id, scriptLevel(g.world, id), m);
}

/** $ an hour for every script that runs. */
export function automationFee(g: Game, m: Mods = derive(g).mods): number {
  let fee = 0;
  for (const id of SCRIPT_IDS) if (scriptOn(g.world, id)) fee += feeOf(g, id, m);
  return fee;
}

/** The next level's price, or null (not learned, or at the last level). The Automation Fund and open source cut it. */
export function levelPrice(g: Game, id: ScriptId, m: Mods = derive(g).mods): number | null {
  const level = scriptLevel(g.world, id);
  if (level < 1 || level >= AU.maxLevel) return null;
  return Math.round(scriptDef(id).priceBase * AU.priceGrowth ** (level - 1) * m.scriptPriceMult);
}

/** The automation level: every learned script's level added up (DESIGN §28.3). An era goal. */
export function automationLevel(w: World): number {
  let sum = 0;
  for (const id of SCRIPT_IDS) sum += scriptLevel(w, id);
  return sum;
}

/** The highest automation level there is: every script at its last level. */
export const MAX_AUTOMATION = SCRIPT_IDS.length * AU.maxLevel;

/** Every chore counter added up: what Hands-off counts. */
export function choresDone(w: World): number {
  let sum = 0;
  for (const id of CHORE_IDS) sum += w.progress.exp[id];
  return sum;
}

/** Hands-off: the share of yesterday's chores that scripts did (0–1), or null when no chore was done yesterday. */
export function handsOff(w: World): number | null {
  const last = w.automation.last;
  return last && last.chores > 0 ? Math.min(1, last.byScripts / last.chores) : null;
}

/** Lights out (DESIGN §28.3): in Autonomy, every script at its last level. */
export function lightsOut(w: World): boolean {
  return effectiveEra(w) >= AU.alwaysOnEra && automationLevel(w) >= MAX_AUTOMATION;
}

/** Cash a script leaves alone: reserveHours of running costs (power, the scripts' fees, salaries), at least the floor. */
export function reserve(g: Game, m: Mods = derive(g).mods): number {
  // The staff's pay, as queries/research payroll() adds it (that module builds on this one).
  const salaries = g.world.research.staff.reduce((a, s) => a + s.salary, 0);
  return Math.max(AU.reserveFloor, AU.reserveHours * (g.world.energy.last.bill + automationFee(g, m) + salaries));
}

/** Cash a script may spend now. */
export function spare(g: Game, m: Mods = derive(g).mods): number {
  return g.world.cash - reserve(g, m);
}
