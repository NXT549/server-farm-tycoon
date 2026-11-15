// Command group 4.5 (docs/ARCHITECTURE.md Part 3, Phase 4): the studio: start games, market, release, cancel, DLC and updates, live events, retire.
// Ported from src/actions.ts: projectCost, startGame, startGameError, marketProject, marketProjectError, releaseProject, releaseProjectError, cancelProject, contentSpec, startContent, startContentError, startEvent, startEventError, retireGame.
// STUB until the group is ported: each union is `never` and the definitions object is empty.
import type { CommandDefs } from './def';

/** This group's commands. Add members to the union; CommandDefs then requires a definition for each. */
export type StudioCommand = never;

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type StudioReasonCode = never;

/** What this group's commands report (the legacy warning / notice strings, and anything new). */
export type StudioEvent = never;

export const STUDIO_COMMANDS: CommandDefs<StudioCommand> = {};
