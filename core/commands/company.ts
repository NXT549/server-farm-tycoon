// Command group 4.8 (docs/ARCHITECTURE.md Part 3, Phase 4): the company and the profile: sell, found, abandon, skills, tutorial, briefings, keep playing, debug.
// Ported from src/actions.ts: founderPointsFor, salePoints, sellCompany, sellCompanyError, buyPerk, buyPerkError, foundCompany, locationError, abandonCompany, startNewCompany, setTutorialStep, completeTutorial, skipTutorial, restartTutorial, markBriefingSeen, keepPlaying, debugAddCash, debugUnlockAll, debugTierUp, debugMaxUpgrades, debugAddPoints, debugSellCompany, debugDdos, debugTriggerEvent.
// STUB until the group is ported: each union is `never` and the definitions object is empty.
import type { CommandDefs } from './def';

/** This group's commands. Add members to the union; CommandDefs then requires a definition for each. */
export type CompanyCommand = never;

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type CompanyReasonCode = never;

/** What this group's commands report (the legacy warning / notice strings, and anything new). */
export type CompanyEvent = never;

export const COMPANY_COMMANDS: CommandDefs<CompanyCommand> = {};
