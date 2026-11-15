// Command group 4.4 (docs/ARCHITECTURE.md Part 3, Phase 4): accepting offers and cancelling contracts.
// Ported from src/actions.ts: acceptOffer, acceptOfferError, cancelContract, cancelPenalty.
// STUB until the group is ported: each union is `never` and the definitions object is empty.
import type { CommandDefs } from './def';

/** This group's commands. Add members to the union; CommandDefs then requires a definition for each. */
export type ContractsCommand = never;

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type ContractsReasonCode = never;

/** What this group's commands report (the legacy warning / notice strings, and anything new). */
export type ContractsEvent = never;

export const CONTRACTS_COMMANDS: CommandDefs<ContractsCommand> = {};
