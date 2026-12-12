// Research (V21, DESIGN §27.8.2, decision B17): what each researcher works on, how close each study is, and what
// the staff cost. Study counts in the tech's own units, so a tech is learned when experience / need +
// study / hours ≥ 1 (and its era is reached): doing still teaches, research teaches too, and both count before
// the era as experience always has. V22 (DESIGN §28.3): scripts are learned the same way, on the Operations queue.
import { BALANCE, QUEUE_IDS, type FinanceId, type QueueId, type ResearchTech, type ScriptId, type StudyId, type TechId } from '../../content/index';
import { effectiveEra } from '../derived/mods';
import type { World } from '../types/index';
import { hasTech, techDef, techRatio } from './progression';
import { scriptDef, scriptLearned, scriptRatio } from './automation';

const R = BALANCE.research;

/** What each queue can hold, in the program's order (the idle path picks from these). */
export const QUEUE_ITEMS = R.queues as unknown as Readonly<Record<QueueId, readonly StudyId[]>>;

// Research tech must be tech: the hours table is keyed by tech ids (a compile-time check).
const RESEARCH_TECH_ARE_TECH: readonly TechId[] = Object.keys(R.hours) as ResearchTech[];
void RESEARCH_TECH_ARE_TECH;

export function isFinance(id: StudyId): id is FinanceId {
  return id in R.finance;
}

export function isScript(id: StudyId): id is ScriptId {
  return id in BALANCE.scripts;
}

/** Research-hours that teach a study by research alone. */
export function hoursOf(id: StudyId): number {
  if (isFinance(id)) return R.finance[id].hours;
  return isScript(id) ? scriptDef(id).hours : R.hours[id];
}

/** The era a study opens in (a finance study has none: the Basement). */
export function eraOfStudy(id: StudyId): number {
  if (isFinance(id)) return 1;
  return isScript(id) ? scriptDef(id).era : techDef(id).era;
}

/** The queue a study belongs to. */
export function queueOf(id: StudyId): QueueId {
  return QUEUE_IDS.find((q) => QUEUE_ITEMS[q].includes(id)) ?? 'hardware';
}

/** How far along a study is: techRatio for a tech, scriptRatio for a script, study / hours for a finance study. */
export function studyRatio(w: World, id: StudyId): number {
  if (isFinance(id)) return w.research.study[id] / hoursOf(id);
  return isScript(id) ? scriptRatio(w, id) : techRatio(w, id);
}

/** Learned (a tech or a script) or done (a finance study). */
export function studied(w: World, id: StudyId): boolean {
  if (isFinance(id)) return w.research.finance.includes(id);
  return isScript(id) ? scriptLearned(w, id) : hasTech(w, id);
}

/** Still worth an hour of research: not learned, and short of what learning it takes. */
export function isOpen(w: World, id: StudyId): boolean {
  return !studied(w, id) && studyRatio(w, id) < 1;
}

/** The open item closest to done, the program's order breaking a tie. */
function closest(w: World, ids: readonly StudyId[]): StudyId | null {
  let best: StudyId | null = null;
  for (const id of ids) if (best === null || studyRatio(w, id) > studyRatio(w, best)) best = id;
  return best;
}

/** Open items of a queue's kind that are worth studying now: of this era or the next (finance studies have no era). */
function nearItems(w: World, q: QueueId): StudyId[] {
  const era = effectiveEra(w);
  return QUEUE_ITEMS[q].filter((id) => isOpen(w, id) && eraOfStudy(id) <= era + 1);
}

/** The queues from `queue` on, in the program's order, round to the one before it. */
function from(queue: QueueId): QueueId[] {
  const start = QUEUE_IDS.indexOf(queue);
  return QUEUE_IDS.map((_, k) => QUEUE_IDS[(start + k) % QUEUE_IDS.length] ?? queue);
}

/**
 * What a researcher on `queue` works on this hour. The queue's own list first (its first open item). An empty
 * list is the idle path: the open item of its kind closest to done, of this era or the next (finance studies have
 * no era). A queue with nothing to do now hands its researchers to the next queue that has (Hardware →
 * Operations → Finance → Hardware). Only when nothing anywhere is within an era does a queue study further ahead
 * (it still counts, as experience does), so no hour is lost while anything is left; null when everything is.
 */
export function targetOf(w: World, queue: QueueId): StudyId | null {
  for (const q of from(queue)) {
    const listed = w.research.queues[q].find((id) => isOpen(w, id));
    if (listed) return listed;
    const near = closest(w, nearItems(w, q));
    if (near) return near;
  }
  for (const q of from(queue)) {
    const ahead = closest(w, QUEUE_ITEMS[q].filter((id) => isOpen(w, id)));
    if (ahead) return ahead;
  }
  return null;
}

/** Whether a queue has work of its own for now (its list, or an item of this era or the next). */
export function hasWorkNow(w: World, q: QueueId): boolean {
  return w.research.queues[q].some((id) => isOpen(w, id)) || nearItems(w, q).length > 0;
}

/** How many people the company may employ now. */
export function staffCap(w: World): number {
  return R.staffCap[effectiveEra(w) - 1] ?? 0;
}

/** The first era you can hire in. */
export const HIRE_ERA = R.staffCap.findIndex((n) => n > 0) + 1;

const CENTS = 100; // unit conversion: money is kept to the cent

/** A day's pay, paid on signing. */
export function signingFee(salary: number): number {
  return Math.round(salary * R.signingHours * CENTS) / CENTS;
}

/** The staff's pay an hour, charged with the running costs. */
export function payroll(w: World): number {
  return w.research.staff.reduce((a, s) => a + s.salary, 0);
}

/** Research-hours made this hour: your skill and everyone's, doubled while an all-nighter runs. */
export function outputOf(w: World, skill: number): number {
  return skill * R.perSkill * (w.research.boostTicks > 0 ? R.boost.mult : 1);
}

/** Ticks until the next all-nighter can start (0: now, or one is running). */
export function boostWait(w: World): number {
  return w.research.boostTicks > 0 ? 0 : Math.max(0, w.research.boostReadyAt - w.tick);
}
