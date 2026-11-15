// Command group 4.6 (docs/ARCHITECTURE.md Part 3, Phase 4): Improvements, the era move, the bank.
// Ported from src/actions.ts: buyUpgrade, buyUpgradeError, advanceEra, advanceEraError (sim/progression.ts), takeLoan, takeLoanError, repayLoan, loanAmount, loanOwed.
// STUB until the group is ported: each union is `never` and the definitions object is empty.
import type { CommandDefs } from './def';

/** This group's commands. Add members to the union; CommandDefs then requires a definition for each. */
export type ProgressionCommand = never;

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type ProgressionReasonCode = never;

/** What this group's commands report (the legacy warning / notice strings, and anything new). */
export type ProgressionEvent = never;

export const PROGRESSION_COMMANDS: CommandDefs<ProgressionCommand> = {};
