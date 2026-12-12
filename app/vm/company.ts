// The Company tab's view-model (rebuild step 8.7, DESIGN §25.9): Progress (a pending Founder's Call, the Course, the
// era, the next turning point, scripts, tech) and Improve (Improvements, the bank, selling). Stats comes with the
// history sampler. Pure: it reads the Game and returns plain data; every button carries the command it sends. Ported
// from src/render/company.ts.
import { BALANCE, COURSE_IDS, SCRIPT_IDS, UPGRADE_IDS, type EraId, type ScriptId, type UpgradeId } from '../../content/index';
import { check, computeMods, derive, effectiveEra, eraDef, type Game, type Mods } from '../../core/index';
import { MAX_ERA } from '../../core/derived/mods';
import {
  MAX_AUTOMATION, automationFee, automationLevel, feeOf, handsOff, levelPrice, scriptDef, scriptLearned, scriptOn, scriptProgress,
} from '../../core/queries/automation';
import { salePoints, nextPointAt } from '../../core/queries/company';
import { nextEra } from '../../core/queries/goals';
import { upgradeTech } from '../../core/queries/availability';
import { upgradePrice } from '../../core/queries/prices';
import { hasTech, nextBreakthroughs, techDef, techProgress } from '../../core/queries/progression';
import { loanAmount, loanOwed, moveCost, siteEra } from '../../core/queries/progressionActs';
import { anchorOf } from '../../core/queries/contracts';
import { callRule, goodbyeCheque } from '../../core/systems/story';
import { arrivalText, eraLabel, scriptHint, techHint } from '../text/era';
import { reasonText } from '../text/en';
import { formatMoney, formatNumber } from '../text/format';
import type { IconId } from '../icons/index';
import { COURSE_ICON_ID, ERA_ICON } from '../icons/maps';
import { COURSE_TEXT, ERA_COPY, SCRIPT_TEXT, TECH_LABEL, TECH_LESSON, UPGRADE_EFFECT_LABEL, UPGRADE_LABEL, scriptRule } from '../text/labels';
import { CALL_TEXT, type CallContext } from '../text/story';
import { buttonFor, type ButtonVM } from './buttons';
import { goalVMs, moveReason, type GoalVM } from './hud';

const PERCENT = 100;
const TENTHS = 10;
const BREAKTHROUGHS_SHOWN = 3;
const LAST_SMALL_ERA = 2; // Mum and Dad lend through the Garage
const LAST_BANK_ERA = 4; // the bank through the Campus, then investors

// ---- Progress ----

export interface CallVM {
  title: string;
  text: string;
  hours: number;
  /** "If you don't answer, …" */
  fallback: string;
  options: { label: string; summary: string; cmd: ButtonVM['cmd'] }[];
}

export interface CourseVM {
  id: string;
  icon: IconId;
  name: string;
  line: string;
  effect: string;
  current: boolean;
  off: boolean;
  title: string;
  cmd: ButtonVM['cmd'];
}

export interface EraCardVM {
  icon: IconId;
  label: string;
  of: string;
  copy: { line: string; place: string; problem: string; verb: string } | null;
  debug: boolean;
}

export interface MoveVM {
  title: string;
  icon: IconId;
  lead: string;
  goals: GoalVM[];
  label: string;
  blocked: boolean;
  tip: string;
  /** The Network era's act is choosing a site in the Network tab. */
  toNetwork: boolean;
}

/** A script on the Dashboard's plain list (V22, DESIGN §28.3; the Automation program comes in M106). */
export interface ScriptVM {
  id: ScriptId;
  label: string;
  /** What it does once learned; how to learn it before (and the era it opens in, if later). */
  sub: string;
  learned: boolean;
  /** 0 until learned, then 1–5. */
  level: number;
  /** Its fee an hour at its level, while it runs (null until learned). */
  fee: string | null;
  /** Not learned: how far along. Always on: a chip. Otherwise a switch. */
  action: { k: 'pct'; pct: number } | { k: 'always' } | { k: 'switch'; on: boolean; cmd: ButtonVM['cmd'] };
  /** The next level's button, or null (not learned, or at its last level). */
  next: ButtonVM | null;
}

export interface IdeaVM {
  label: string;
  later: string | null;
  hint: string;
  pct: number;
}

export interface ProgressVM {
  call: CallVM | null;
  course: { lead: string; options: CourseVM[] } | null;
  era: EraCardVM;
  move: MoveVM | null;
  scripts: { lead: string; level: string; handsOff: string; fee: string; rows: ScriptVM[] };
  ideas: IdeaVM[];
  learned: { label: string; lesson: string }[];
}

function callContext(g: Game): CallContext {
  const w = g.world;
  return {
    firstPlayer: w.company.firstPlayer,
    mmo: anchorOf(w)?.client ?? null,
    cheque: goodbyeCheque(w),
  };
}

/** The pending Founder's Call (DESIGN §25.7): two answers, each saying plainly what it does. */
function callVM(g: Game): CallVM | null {
  const w = g.world;
  const pending = w.story.call;
  const text = pending ? CALL_TEXT[pending.id] : undefined;
  const rule = pending ? callRule(pending.id) : undefined;
  if (!pending || !text || !rule) return null;
  const ctx = callContext(g);
  const fallback = rule.fallback;
  return {
    title: text.title,
    text: text.text(ctx),
    hours: Math.max(0, pending.until - w.tick),
    fallback: `If you don't answer, ${text.options[fallback].label.toLowerCase()}`,
    options: ([0, 1] as const).map((i) => ({ label: text.options[i].label, summary: text.options[i].summary(ctx), cmd: { t: 'call.answer', choice: i } as const })),
  };
}

/** The Course (DESIGN §25.6): in Autonomy, the one thing the company needs you for. */
function courseVM(g: Game): ProgressVM['course'] {
  const w = g.world;
  if (!hasTech(w, 'directives')) return null;
  const options = COURSE_IDS.map((id): CourseVM => {
    const t = COURSE_TEXT[id];
    const cmd = { t: 'course.set', course: id } as const;
    const reason = check(g, cmd);
    const current = w.company.course === id;
    return { id, name: t.name, line: t.line, effect: t.effect, icon: COURSE_ICON_ID[id], current, off: reason !== null && !current, title: current ? 'The course now' : reason ? reasonText(reason, cmd.t) : t.effect, cmd };
  });
  return {
    lead: w.company.course === null ? 'It runs itself. Pick what it should care about. You can change your mind every couple of days.' : 'The company does the work. You decide what it optimises for.',
    options,
  };
}

function moveVM(g: Game): MoveVM | null {
  const next = nextEra(g.world);
  if (!next) return null;
  const reason = moveReason(g, next);
  const brings = arrivalText(next).replace(/^[^:]+: /, '');
  return {
    title: `Next: ${eraLabel(next)}`,
    icon: ERA_ICON[next],
    lead: `${ERA_COPY[next - 1]?.place ?? ''}. Brings ${brings}.`,
    goals: goalVMs(g, next),
    label: `${eraDef(next).act} · ${formatMoney(moveCost(next, derive(g).mods))}`,
    blocked: reason !== null,
    tip: reason ? reasonText(reason, 'era.advance') : 'Everything you built comes with you',
    toNetwork: siteEra(next),
  };
}

const FEE_CENTS = 2; // decimals: a script's fee is a few dollars an hour

/** Scripts (V22, DESIGN §28.3): learned by doing or research, switched on and levelled here (always on in Autonomy). */
function scriptsVM(g: Game): ProgressVM['scripts'] {
  const w = g.world;
  const era = effectiveEra(w);
  const always = era >= BALANCE.automation.alwaysOnEra;
  const rows = SCRIPT_IDS.map((id): ScriptVM => {
    const learned = scriptLearned(w, id);
    const level = w.automation.scripts[id].level;
    const on = scriptOn(w, id);
    const p = scriptProgress(w, id);
    const pct = p.need > 0 ? Math.min(PERCENT, Math.floor((PERCENT * p.have) / p.need)) : 0;
    const opens = scriptDef(id).era as EraId;
    const price = levelPrice(g, id);
    const rule = price === null ? null : scriptRule(id, level + 1);
    return {
      id,
      label: SCRIPT_TEXT[id].name,
      sub: learned ? SCRIPT_TEXT[id].does : `${scriptHint(id)}${opens > era ? `, from ${eraLabel(opens)}` : ''}`,
      learned,
      level,
      fee: learned ? `${formatMoney(feeOf(g, id), FEE_CENTS)}/h` : null,
      action: !learned ? { k: 'pct', pct } : always ? { k: 'always' } : { k: 'switch', on, cmd: { t: 'script.set', script: id, on: !on } },
      next: price === null ? null : buttonFor(g, { t: 'script.level', script: id }, `Level ${level + 1} · ${formatMoney(price)}`, rule ?? 'Runs more often and does more each time'),
    };
  });
  const off = handsOff(w);
  return {
    lead: "Chores you've done by hand often enough to write down. Switched on, a script does the work for a fee an hour, and keeps a day's running costs in the bank.",
    level: `${automationLevel(w)} / ${MAX_AUTOMATION}`,
    handsOff: off === null ? '—' : `${Math.round(off * PERCENT)}%`,
    fee: `${formatMoney(automationFee(g), FEE_CENTS)}/h`,
    rows,
  };
}

export function progressVM(g: Game): ProgressVM {
  const w = g.world;
  const era = effectiveEra(w);
  const ideas = nextBreakthroughs(w, BREAKTHROUGHS_SHOWN).map((id): IdeaVM => {
    const p = techProgress(w, id);
    const techEra = techDef(id).era as EraId;
    return {
      label: TECH_LABEL[id],
      later: techEra > era ? `from ${eraDef(techEra).name}` : null,
      hint: techHint(id),
      pct: p.need > 0 ? Math.min(PERCENT, (PERCENT * p.have) / p.need) : 0,
    };
  });
  return {
    call: callVM(g),
    course: courseVM(g),
    era: { icon: ERA_ICON[era], label: eraLabel(era), of: `${era} / ${MAX_ERA}`, copy: ERA_COPY[era - 1] ?? null, debug: w.debug.unlockAll },
    move: moveVM(g),
    scripts: scriptsVM(g),
    ideas,
    learned: [...w.progress.tech].reverse().map((id) => ({ label: TECH_LABEL[id], lesson: TECH_LESSON[id] })),
  };
}

// ---- Improve ----

/** "+12%", "−6%", "±0%" for a multiplier. */
function pct(mult: number): string {
  const p = Math.round((mult - 1) * PERCENT * TENTHS) / TENTHS;
  return p === 0 ? '±0%' : `${p > 0 ? '+' : '−'}${Math.abs(p)}%`;
}

function upgradeEffect(id: UpgradeId, m: Mods): string {
  switch (id) {
    case 'psu':
      return pct(m.wattsMult);
    case 'aisles':
      return pct(m.coolingMult);
    case 'overclock':
      return `${pct(m.computeMult)} / ${pct(m.heatMult)}`;
    case 'energy':
      return pct(m.electricityMult);
    case 'bulk':
      return pct(m.priceMult);
    case 'oncall':
      return `${pct(m.repairCostMult)} / ${m.repairTicks}h`;
    case 'sales':
      return pct(m.payMult);
    case 'accounts':
      return String(m.satUnserved);
    case 'filtering':
      return pct(m.ddosMult);
    case 'solar':
      return `${formatNumber(m.solarPeakW)}W`;
  }
}

export interface UpgradeVM {
  id: UpgradeId;
  label: string;
  pips: string;
  sub: string;
  locked: boolean;
  /** Locked: the era chip. Maxed: "Max". Otherwise the buy button. */
  action: { k: 'era'; text: string } | { k: 'max' } | { k: 'buy'; b: ButtonVM };
}

export interface BankVM {
  who: string;
  loan: { owed: string; paidPct: number; lead: string; repay: ButtonVM } | null;
  offer: { lead: string; take: ButtonVM; ladder: string } | null;
}

export interface ImproveVM {
  upgrades: UpgradeVM[];
  bank: BankVM;
  /** From the era before selling opens (DESIGN §13.5). */
  sell: { points: number; lead: string; label: string; off: boolean; title: string } | null;
}

/** The lender, named for the era (DESIGN §25.8): Mum and Dad, then the bank, then investors. */
export function lenderName(g: Game): string {
  const era = effectiveEra(g.world);
  return era <= LAST_SMALL_ERA ? 'Mum and Dad' : era <= LAST_BANK_ERA ? 'The bank' : 'Investors';
}

function bankVM(g: Game): BankVM {
  const w = g.world;
  const who = lenderName(g);
  const B = BALANCE.bank;
  const loan = w.bank.loan;
  if (loan) {
    return {
      who,
      loan: {
        owed: formatMoney(loan.owed),
        paidPct: Math.round((1 - loan.owed / loanOwed(loan.amount)) * PERCENT),
        lead: `${Math.round(B.repayShare * PERCENT)}% of everything you earn goes back until it's paid.`,
        repay: buttonFor(g, { t: 'loan.repay' }, `Repay ${formatMoney(loan.owed)} now`, 'Pay off the rest now'),
      },
      offer: null,
    };
  }
  const amount = loanAmount(w, derive(g).mods);
  const owed = loanOwed(amount);
  const era = effectiveEra(w);
  return {
    who,
    loan: null,
    offer: {
      lead: `Borrow to grow faster. You pay back ${Math.round(B.fee * PERCENT)}% more, out of ${Math.round(B.repayShare * PERCENT)}% of what you earn.`,
      take: buttonFor(g, { t: 'loan.take' }, `Borrow ${formatMoney(amount)} · repay ${formatMoney(owed)}`, `You'll owe ${formatMoney(owed)}`),
      ladder: B.loans.map((l) => `${formatMoney(l.amount)} from ${eraDef(l.tier as EraId).name}${era >= l.tier ? '' : ' (later)'}`).join(' · '),
    },
  };
}

function sellVM(g: Game): ImproveVM['sell'] {
  const w = g.world;
  const min = BALANCE.rebirth.minTier as EraId;
  // The raw era, not the effective one (legacy renderSellPanel read s.tier): debug Unlock all doesn't show it early.
  if (w.era < min - 1) return null;
  const reason = check(g, { t: 'company.sell' });
  return {
    points: salePoints(g),
    lead: `Sell the company for Founder Points, spend them on skills, and start again somewhere new. Next ◆ at ${formatMoney(nextPointAt(w.lifetimeEarnings))} lifetime.`,
    label: reason ? `From the ${eraDef(min).name}` : 'Sell the company…',
    off: reason !== null,
    title: reason ? reasonText(reason, 'company.sell') : 'Review what you keep and lose',
  };
}

export function improveVM(g: Game): ImproveVM {
  const w = g.world;
  const era = effectiveEra(w);
  const now = derive(g).mods;
  const upgrades = UPGRADE_IDS.filter((id) => BALANCE.upgrades[id].tier <= era + 1).map((id): UpgradeVM => {
    const def = BALANCE.upgrades[id];
    const level = w.progress.upgrades[id];
    const locked = era < def.tier;
    const maxed = level >= def.max;
    const pips = Array.from({ length: def.max }, (_, i) => (i < level ? '●' : '○')).join('');
    let effect = `${UPGRADE_EFFECT_LABEL[id]}: ${upgradeEffect(id, now)}`;
    if (!maxed) effect += ` → ${upgradeEffect(id, computeMods(g, { ...w.progress.upgrades, [id]: level + 1 }))}`;
    const tech = upgradeTech(id);
    const sub = locked ? `Opens in ${eraLabel(def.tier as EraId)}` : tech && !hasTech(w, tech) ? `Needs ${TECH_LABEL[tech]}: ${techHint(tech)}` : effect;
    const action: UpgradeVM['action'] = locked
      ? { k: 'era', text: eraDef(def.tier as EraId).name }
      : maxed
        ? { k: 'max' }
        : { k: 'buy', b: buttonFor(g, { t: 'upgrade.buy', id }, formatMoney(upgradePrice(w, id, now)), `Level ${level + 1}`) };
    return { id, label: UPGRADE_LABEL[id], pips, sub, locked, action };
  });
  return { upgrades, bank: bankVM(g), sell: sellVM(g) };
}
