// What the progression commands price and ask for (decisions V15, ER1, SI1; DESIGN §19.2, §25.1,
// §25.5): the bank's loan, the era move's price, and which era's act opens the second site.
// Ported from src/actions.ts (loanAmount, loanOwed) and src/sim/progression.ts (moveCost, siteEra).
import { BALANCE, type EraId } from '../../content/index';
import { effectiveEra, eraDef } from '../derived/mods';
import type { World } from '../types/index';

/** The largest loan the company's era allows (debug "Unlock all" counts as the last era). */
export function loanAmount(w: World): number {
  const era = effectiveEra(w);
  return BALANCE.bank.loans.reduce((a, l) => (l.tier <= era ? Math.max(a, l.amount) : a), 0);
}

/** Total to repay for a loan of `amount`. */
export function loanOwed(amount: number): number {
  return Math.round(amount * (1 + BALANCE.bank.fee));
}

/** The price of the act that moves the company into `era`. */
export function moveCost(era: EraId): number {
  return eraDef(era).moveCost;
}

/** The era whose act opens your first remote site: its act needs a location. */
export function siteEra(era: EraId): boolean {
  return BALANCE.tech.sites.era === era;
}
