// Command group 4.3 (docs/ARCHITECTURE.md Part 3, Phase 4): cables and cluster tasks.
// Ported from src/actions.ts: linkNodes, linkError (sim/network.ts), cutCable, setClusterTask, setClusterTaskError.
// STUB until the group is ported: each union is `never` and the definitions object is empty.
import type { CommandDefs } from './def';

/** This group's commands. Add members to the union; CommandDefs then requires a definition for each. */
export type CablesCommand = never;

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type CablesReasonCode = never;

/** What this group's commands report (the legacy warning / notice strings, and anything new). */
export type CablesEvent = never;

export const CABLES_COMMANDS: CommandDefs<CablesCommand> = {};
