// Command group 4.1 (docs/ARCHITECTURE.md Part 3, Phase 4): placing and selling entities, expanding the room.
// Ported from src/actions.ts: placeEntity, placementError, sellEntity, sellValue, expandRoom, expandCost, expandBlock, canExpand.
// STUB until the group is ported: each union is `never` and the definitions object is empty.
import type { CommandDefs } from './def';

/** This group's commands. Add members to the union; CommandDefs then requires a definition for each. */
export type BuildCommand = never;

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type BuildReasonCode = never;

/** What this group's commands report (the legacy warning / notice strings, and anything new). */
export type BuildEvent = never;

export const BUILD_COMMANDS: CommandDefs<BuildCommand> = {};
