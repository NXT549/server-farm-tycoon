// The Automation program (V22, DESIGN §28.6, M106): the game's Scheduled Tasks window. A report of every script (its
// status, its level as five boxes, its fee an hour, the chores it did today), a header with the automation level,
// Hands-off, the next era's automation goal and lights out, and a property sheet for the selected script: General
// (what it does, its switch, how it is learned), Level (this level against the next, as the Upgrade Impact box's
// lines, and the Buy button) and History (its own lines from the Log). Pure: the numbers come from the core's
// queries (core/queries/automation.ts), the history from the Log's lines.
import { BALANCE, SCRIPT_IDS, type EraId, type ScriptId } from '../../content/index';
import { effectiveEra, type Game } from '../../core/index';
import {
  MAX_AUTOMATION, automationFee, automationLevel, everyOf, feeAt, handsOff, levelPrice, levelRow, scriptDef, scriptLearned, scriptOn, scriptProgress,
} from '../../core/queries/automation';
import { eraGoals, nextEra } from '../../core/queries/goals';
import type { IconId } from '../icons/index';
import { SCRIPT_ICON } from '../icons/maps';
import { GOAL_LABEL, eraLabel, scriptHint } from '../text/era';
import { formatMoney, formatNumber } from '../text/format';
import { SCRIPT_TEXT, scriptRule } from '../text/labels';
import { stampOf, type LogLine } from '../view/log';
import type { ScriptTab } from '../view/state';
import { buttonFor, type ButtonVM } from './buttons';
import type { GoalVM } from './hud';
import type { ImpactLine } from './impact';

const AU = BALANCE.automation;
const PERCENT = 100;
/** Decimals for fees: a Basement script costs cents an hour. */
const FEE_CENTS = 2;
/** The History tab lists at most this many of a script's lines, newest first. */
export const HISTORY_LINES = 12;

/** Before its era; learning; learned and switched off; running. */
export type ScriptStatus = 'locked' | 'learning' | 'off' | 'running';

export interface ScriptRowVM {
  id: ScriptId;
  icon: IconId;
  name: string;
  status: ScriptStatus;
  /** The status in words: "From Era 3 · Data Hall", "Learning 40%", "Off", "Running", "Always on". */
  statusText: string;
  /** 0 until learned, then 1–5: the level boxes. */
  level: number;
  /** Its fee an hour while it runs ('—' until it is learned). */
  fee: string;
  /** Chores it did today. */
  today: number;
  selected: boolean;
}

export interface ScriptSheetVM {
  id: ScriptId;
  name: string;
  icon: IconId;
  tab: ScriptTab;
  general: {
    does: string;
    status: string;
    /** Switch on or off; null before it is learned and in Autonomy, where every learned script runs for good. */
    toggle: ButtonVM | null;
    /** In Autonomy: why there is no switch. */
    always: string | null;
    /** Before it is learned: how, how far, and what research adds. */
    learn: { hint: string; pct: number; have: string; research: string; opens: string | null } | null;
    /** Once learned: the line it was learned with, and how much it has done. */
    lesson: string | null;
    done: string | null;
  };
  level: {
    level: number;
    max: number;
    /** "Level 2 → 3", or where it stands when there is no next level. */
    head: string;
    /** The next level against this one (or this one alone), in the Upgrade Impact box's format. */
    lines: ImpactLine[];
    /** The rule the next level brings, if it brings one. */
    rule: string | null;
    buy: ButtonVM | null;
    /** Why there is no Buy button, or what changes how often it runs. */
    note: string | null;
  };
  history: { lines: { stamp: string; text: string }[]; empty: string };
}

export interface AutomationVM {
  head: {
    level: string;
    levelPct: number;
    handsOff: string;
    fee: string;
    /** The next era's automation goal, drawn as the Dashboard draws goals, and the era it opens ("Era 2 · Garage"). */
    goal: { vm: GoalVM; era: string } | null;
    lightsOut: string;
  };
  rows: ScriptRowVM[];
  sheet: ScriptSheetVM;
}

const money = (x: number): string => `${formatMoney(x, FEE_CENTS)}/h`;
const pctText = (x: number): string => `${Math.round(x * PERCENT)}%`;
const always = (g: Game): boolean => effectiveEra(g.world) >= AU.alwaysOnEra;

function statusOf(g: Game, id: ScriptId): { status: ScriptStatus; text: string } {
  const w = g.world;
  if (!scriptLearned(w, id)) {
    const era = scriptDef(id).era as EraId;
    if (effectiveEra(w) < era) return { status: 'locked', text: `From ${eraLabel(era)}` };
    return { status: 'learning', text: `Learning ${learnPct(g, id)}%` };
  }
  if (scriptOn(w, id)) return { status: 'running', text: always(g) ? 'Always on' : 'Running' };
  return { status: 'off', text: 'Off' };
}

function learnPct(g: Game, id: ScriptId): number {
  const p = scriptProgress(g.world, id);
  return p.need > 0 ? Math.min(PERCENT, Math.floor((PERCENT * p.have) / p.need)) : 0;
}

/** A row of the level table as words: hours between runs, jobs a run. */
const everyText = (h: number): string => (h === 1 ? 'every hour' : `every ${h}h`);
const jobsText = (j: number | 'all'): string => (j === 'all' ? 'all waiting' : String(j));
const jobsNum = (j: number | 'all'): number => (j === 'all' ? Infinity : j);
const dirOf = (better: boolean, worse: boolean): ImpactLine['dir'] => (better ? 'up' : worse ? 'down' : null);

/** The next level against this one, as Upgrade Impact lines (DESIGN §27.8.1's format); this one alone at the last level. */
function levelLines(g: Game, id: ScriptId, level: number): ImpactLine[] {
  const def = scriptDef(id);
  const now = Math.max(1, level);
  const next = level >= 1 && level < AU.maxLevel ? level + 1 : null;
  const pair = (a: string, b: string | null): string => (b === null || b === a ? a : `${a} → ${b}`);
  const fee = (lv: number): number => feeAt(g, id, lv);
  const lines: ImpactLine[] = [];
  if (id === 'orchestrator') {
    const cut = (lv: number): number => levelRow(BALANCE.scripts.orchestrator.cut, lv);
    lines.push({ label: "Cuts the others' fees by", value: pair(pctText(cut(now)), next === null ? null : pctText(cut(next))), dir: next === null ? null : dirOf(cut(next) > cut(now), false) });
  } else {
    const every = (lv: number): number => levelRow(def.every, lv);
    const jobs = (lv: number): number | 'all' => levelRow(def.jobs, lv);
    lines.push({ label: 'Runs', value: pair(everyText(every(now)), next === null ? null : everyText(every(next))), dir: next === null ? null : dirOf(every(next) < every(now), every(next) > every(now)) });
    lines.push({ label: 'Jobs a run', value: pair(jobsText(jobs(now)), next === null ? null : jobsText(jobs(next))), dir: next === null ? null : dirOf(jobsNum(jobs(next)) > jobsNum(jobs(now)), false) });
  }
  lines.push({ label: 'Fee', value: pair(money(fee(now)), next === null ? null : money(fee(next))), dir: next === null ? null : dirOf(false, fee(next) > fee(now)) });
  return lines;
}

function sheetVM(g: Game, id: ScriptId, tab: ScriptTab, log: readonly LogLine[]): ScriptSheetVM {
  const w = g.world;
  const s = w.automation.scripts[id];
  const learned = scriptLearned(w, id);
  const on = scriptOn(w, id);
  const st = statusOf(g, id);
  const def = scriptDef(id);
  const price = levelPrice(g, id);
  const fee = money(feeAt(g, id, Math.max(1, s.level)));
  const opens = def.era > effectiveEra(w) ? `It can be learned from ${eraLabel(def.era as EraId)}; what you do before then counts.` : null;
  const p = scriptProgress(w, id);
  const rule = learned && price !== null ? scriptRule(id, s.level + 1) : null;
  const orchestrated = id !== 'orchestrator' && learned && everyOf(w, id) !== levelRow(def.every, s.level);
  const mine = log.filter((l) => l.script === id);
  return {
    id,
    name: SCRIPT_TEXT[id].name,
    icon: SCRIPT_ICON[id],
    tab,
    general: {
      does: SCRIPT_TEXT[id].does,
      status: st.text,
      toggle:
        !learned || always(g)
          ? null
          : on
            ? buttonFor(g, { t: 'script.set', script: id, on: false }, 'Switch off', 'Stop it: no fee, and the chore is yours again')
            : buttonFor(g, { t: 'script.set', script: id, on: true }, 'Switch on', `Start it: ${fee}, and it does the chore for you`, 'primary'),
      always: learned && always(g) ? 'In Autonomy every script you have learned runs for good.' : null,
      learn: learned
        ? null
        : {
            hint: scriptHint(id),
            pct: learnPct(g, id),
            have: `${formatNumber(Math.floor(p.have))} of ${formatNumber(p.need)}`,
            research: `Research helps: ${formatNumber(Math.floor(w.research.study[id]))} of ${formatNumber(def.hours)} hours studied on the Operations queue.`,
            opens,
          },
      lesson: learned ? SCRIPT_TEXT[id].lesson : null,
      done: learned ? `${formatNumber(s.jobs)} job${s.jobs === 1 ? '' : 's'} done since it was learned, ${formatNumber(w.automation.day.byScript[id])} today.` : null,
    },
    level: {
      level: s.level,
      max: AU.maxLevel,
      head: !learned ? 'Level 1, once it is learned' : price === null ? `Level ${s.level}, its last` : `Level ${s.level} → ${s.level + 1}`,
      lines: levelLines(g, id, s.level),
      rule,
      buy: price === null ? null : buttonFor(g, { t: 'script.level', script: id }, `Buy level ${s.level + 1} · ${formatMoney(price)}`, rule ?? 'Runs more often and does more each run', 'primary'),
      note: !learned
        ? 'Levels can be bought once it is learned.'
        : orchestrated
          ? 'While the Orchestrator runs, it runs every hour.'
          : price === null
            ? 'Every level is bought.'
            : null,
    },
    history: {
      lines: mine
        .slice(-HISTORY_LINES)
        .reverse()
        .map((l) => ({ stamp: l.tick === null ? '' : stampOf(l.tick), text: l.text })),
      empty: learned ? 'Nothing in the Log yet. Each run that does a job writes a line there.' : 'It has not run yet: learn it, then switch it on.',
    },
  };
}

/** The Automation program: the header, every script's row, and the selected script's property sheet. */
export function automationVM(g: Game, selected: ScriptId, tab: ScriptTab, log: readonly LogLine[] = []): AutomationVM {
  const w = g.world;
  const level = automationLevel(w);
  const off = handsOff(w);
  const next = nextEra(w);
  const goal = next ? eraGoals(g, next).find((x) => x.kind === 'automation') : undefined;
  const rows = SCRIPT_IDS.map((id): ScriptRowVM => {
    const st = statusOf(g, id);
    const learned = scriptLearned(w, id);
    return {
      id,
      icon: SCRIPT_ICON[id],
      name: SCRIPT_TEXT[id].name,
      status: st.status,
      statusText: st.text,
      level: w.automation.scripts[id].level,
      fee: learned ? money(feeAt(g, id, w.automation.scripts[id].level)) : '—',
      today: w.automation.day.byScript[id],
      selected: id === selected,
    };
  });
  return {
    head: {
      level: `${level} / ${MAX_AUTOMATION}`,
      levelPct: Math.min(PERCENT, (PERCENT * level) / MAX_AUTOMATION),
      handsOff: off === null ? '—' : pctText(off),
      fee: money(automationFee(g)),
      goal: goal && next ? { vm: { kind: goal.kind, label: GOAL_LABEL[goal.kind], have: goal.have, need: goal.need, met: goal.met }, era: eraLabel(next) } : null,
      lightsOut:
        w.automation.lightsOutAt !== null
          ? 'Lights out: nobody needs to be in the building.'
          : always(g)
            ? `Lights out when every script is at level ${AU.maxLevel}: ${MAX_AUTOMATION - level} level${MAX_AUTOMATION - level === 1 ? '' : 's'} to go.`
            : `In Autonomy, every script at level ${AU.maxLevel} puts the lights out.`,
    },
    rows,
    sheet: sheetVM(g, selected, tab, log),
  };
}

/**
 * The taskbar badge (DESIGN §28.6): a learned script that has never run is waiting to be switched on, or the next
 * era's automation goal is short and a level is affordable.
 */
export function automationNeedsYou(g: Game): boolean {
  const w = g.world;
  if (!always(g) && SCRIPT_IDS.some((id) => scriptLearned(w, id) && !scriptOn(w, id) && w.automation.scripts[id].jobs === 0)) return true;
  const next = nextEra(w);
  const short = next ? eraGoals(g, next).some((x) => x.kind === 'automation' && !x.met) : false;
  return short && SCRIPT_IDS.some((id) => {
    const price = levelPrice(g, id);
    return price !== null && w.cash >= price;
  });
}
