// Command group 4.2 (docs/ARCHITECTURE.md Part 3, Phase 4): servers and racks: add, fill, sell, repair, grow, refit, service.
// Ported from src/actions.ts: addServer, addServerError, fitsIn, fillRack, fillRackError, fillRackPlan, sellServer, expandRack, expandRackError, expandRackPrice, nextRackSize, setRackBuild, setRackBuildError, refitCost, repairServer, repairCost, repairAll, repairAllCost, failedServers, serviceRack, serviceRackError, serviceRackCost, serviceAll, serviceAllCost, wornRacks, rackWear.
// STUB until the group is ported: each union is `never` and the definitions object is empty.
import type { CommandDefs } from './def';

/** This group's commands. Add members to the union; CommandDefs then requires a definition for each. */
export type ServersCommand = never;

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type ServersReasonCode = never;

/** What this group's commands report (the legacy warning / notice strings, and anything new). */
export type ServersEvent = never;

export const SERVERS_COMMANDS: CommandDefs<ServersCommand> = {};
