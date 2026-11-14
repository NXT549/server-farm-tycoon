// Every way the World changes from outside the tick (docs/ARCHITECTURE.md §2.5). Input, autopilots,
// the bot, the debug panel and tests all go through apply(command). Commands are plain JSON, so a log
// of them replays a game. The union grows as command groups are ported (Phase 4); the registry in
// core/commands/registry.ts must cover every member, or it does not compile.
import type { Speed } from './world';

export type Command = { t: 'speed'; speed: Speed };

export type CommandType = Command['t'];
export type CommandOf<T extends CommandType> = Extract<Command, { t: T }>;
