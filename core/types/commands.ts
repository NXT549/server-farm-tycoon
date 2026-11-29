// Every way the World changes from outside the tick (docs/ARCHITECTURE.md §2.5). Input, autopilots,
// the bot, the debug panel and tests all go through apply(command). Commands are plain JSON, so a log
// of them replays a game. Each group's union lives in its file under core/commands/; the registry
// (core/commands/registry.ts) must cover every member, or it does not compile.
import type { TimeCommand } from '../commands/time';
import type { BuildCommand } from '../commands/build';
import type { ServersCommand } from '../commands/servers';
import type { CablesCommand } from '../commands/cables';
import type { ContractsCommand } from '../commands/contracts';
import type { StudioCommand } from '../commands/studio';
import type { ProgressionCommand } from '../commands/progression';
import type { SitesCommand } from '../commands/sites';
import type { CompanyCommand } from '../commands/company';
import type { ResearchCommand } from '../commands/research';
import type { InfraCommand } from '../commands/infra';

export type Command = TimeCommand | BuildCommand | ServersCommand | CablesCommand | ContractsCommand | StudioCommand | ProgressionCommand | SitesCommand | CompanyCommand | ResearchCommand | InfraCommand;

export type CommandType = Command['t'];
export type CommandOf<T extends CommandType> = Extract<Command, { t: T }>;
