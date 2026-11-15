// Command group 4.7 (docs/ARCHITECTURE.md Part 3, Phase 4): remote sites, autopilot switches, the Course, answering Founder's Calls.
// Ported from src/actions.ts: openSite, openSiteError, expandSite, expandSiteError, serviceSite, serviceSiteError, setSiteHost, setAutopilot, setCourse, setCourseError, answerCall.
// STUB until the group is ported: each union is `never` and the definitions object is empty.
import type { CommandDefs } from './def';

/** This group's commands. Add members to the union; CommandDefs then requires a definition for each. */
export type SitesCommand = never;

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type SitesReasonCode = never;

/** What this group's commands report (the legacy warning / notice strings, and anything new). */
export type SitesEvent = never;

export const SITES_COMMANDS: CommandDefs<SitesCommand> = {};
