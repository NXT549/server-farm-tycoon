// Command group 4.6 (docs/ARCHITECTURE.md Part 3, Phase 4): Improvements, the era move, the bank.
// Ported from src/actions.ts: buyUpgrade, buyUpgradeError, advanceEra, advanceEraError (sim/progression.ts), takeLoan, takeLoanError, repayLoan, loanAmount, loanOwed.
import { BALANCE, type EraId, type LocationId, type TechId, type UpgradeId } from '../../content/index';
import { derive } from '../derived/index';
import { effectiveEra } from '../derived/mods';
import { touchMods } from '../ops/_rev';
import { enterNextEra } from '../ops/era';
import { syncPower } from '../ops/power';
import { addSite } from '../ops/sites';
import { upgradeTech } from '../queries/availability';
import { eraGoals, nextEra } from '../queries/goals';
import { upgradePrice } from '../queries/prices';
import { hasTech } from '../queries/progression';
import { loanAmount, loanOwed, moveCost, siteEra } from '../queries/progressionActs';
import type { Game, Reason } from '../types/index';
import type { CommandDefs } from './def';

/** This group's commands. */
export type ProgressionCommand =
  /** Buy the next level of an Improvement (DESIGN §13.4, decision UP1). */
  | { t: 'upgrade.buy'; id: UpgradeId }
  /** The turning-point act into the next era; the Network era's act needs where the second site opens. */
  | { t: 'era.advance'; location?: LocationId }
  /** Borrow the largest loan the era allows (DESIGN §19.2). */
  | { t: 'loan.take' }
  /** Pay off the whole remaining balance now. */
  | { t: 'loan.repay' };

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type ProgressionReasonCode =
  /** "Not enough cash ($X needed)": need. */
  | 'noCash'
  /** "Reach Era N · Name first": era. The Improvement opens in a later era. */
  | 'upgradeEraLocked'
  /** "Learn Tech first": tech. The Improvement needs a tech not learned yet. */
  | 'upgradeTechLocked'
  /** "Already at max level". */
  | 'upgradeMaxed'
  /** "Already in the last era". */
  | 'lastEra'
  /** "No company running": the era move's own status check (it comes after the last-era check). */
  | 'noCompanyRunning'
  /** "Goal label: have / need": the first unmet goal of the next era, have floored. */
  | 'goalShort'
  /** "Pick where to open your second site (the Network program)". */
  | 'pickSite'
  /** "Repay your current loan first". */
  | 'loanActive'
  /** "No loan available": no loan at this era. */
  | 'noLoanOffer'
  /** "No loan to repay". */
  | 'noLoan';

/** What this group's commands report. */
export type ProgressionEvent =
  /** The company moved into `era` (the arrival note lists what it opened). */
  { t: 'era'; era: EraId };

function noCash(need: number): Reason {
  return { code: 'noCash', need };
}

/** buyUpgradeError: era, then tech, then max level, then cash. */
function upgradeReason(g: Game, id: UpgradeId): Reason | null {
  const w = g.world;
  const def = BALANCE.upgrades[id];
  if (effectiveEra(w) < def.tier) return { code: 'upgradeEraLocked', era: def.tier };
  const tech: TechId | null = upgradeTech(id);
  if (tech && !hasTech(w, tech)) return { code: 'upgradeTechLocked', tech };
  if (w.progress.upgrades[id] >= def.max) return { code: 'upgradeMaxed' };
  const price = upgradePrice(w, id, derive(g).mods);
  if (w.cash < price) return noCash(price);
  return null;
}

/** advanceEraError, in its order: the last era wins over a stopped company. */
function advanceReason(g: Game, location: LocationId | undefined): Reason | null {
  const w = g.world;
  const next = nextEra(w);
  if (next === null) return { code: 'lastEra' };
  if (w.status !== 'running') return { code: 'noCompanyRunning' };
  const short = eraGoals(g, next).find((x) => !x.met);
  if (short) return { code: 'goalShort', goal: short.kind, have: Math.floor(short.have), need: short.need };
  const cost = moveCost(next, derive(g).mods);
  if (w.cash < cost) return noCash(cost);
  if (siteEra(next) && (location === undefined || location === w.location || w.sites.some((x) => x.location === location))) return { code: 'pickSite' };
  return null;
}

export const PROGRESSION_COMMANDS: CommandDefs<ProgressionCommand> = {
  'upgrade.buy': {
    check: (g, c) => upgradeReason(g, c.id),
    run(g, c) {
      const w = g.world;
      w.cash -= upgradePrice(w, c.id, derive(g).mods);
      w.progress.upgrades[c.id] += 1;
      touchMods(w);
      // Watts may have changed (Efficient PSUs): keep the displayed numbers live while paused.
      syncPower(g);
    },
  },
  'era.advance': {
    // The legacy check says "Already in the last era" even for a stopped company, so this one
    // checks the status itself, after that.
    anyStatus: true,
    check: (g, c) => advanceReason(g, c.location),
    run(g, c, out) {
      const era = enterNextEra(g);
      // The Network era's act is opening your second site (DESIGN §25.5): its price is the act's.
      if (siteEra(era) && c.location !== undefined) addSite(g, c.location);
      syncPower(g);
      out.push({ t: 'era', era });
    },
  },
  'loan.take': {
    check(g) {
      const w = g.world;
      if (w.bank.loan) return { code: 'loanActive' };
      if (loanAmount(w, derive(g).mods) <= 0) return { code: 'noLoanOffer' };
      return null;
    },
    run(g) {
      const w = g.world;
      const amount = loanAmount(w, derive(g).mods);
      w.cash += amount;
      w.bank.loan = { amount, owed: loanOwed(amount) };
    },
  },
  'loan.repay': {
    check(g) {
      const w = g.world;
      const loan = w.bank.loan;
      if (!loan) return { code: 'noLoan' };
      if (w.cash < loan.owed) return noCash(loan.owed);
      return null;
    },
    run(g) {
      const w = g.world;
      const loan = w.bank.loan;
      if (!loan) return;
      w.cash -= loan.owed;
      w.bank.loan = null;
      w.bank.repaid += 1;
    },
  },
};
