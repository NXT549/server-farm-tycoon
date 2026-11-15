// What a command is to the registry. Kept apart from registry.ts so command group files can import
// it without importing the registry that imports them.
import type { Command, Game, GameEvent, Reason } from '../types/index';

export interface CommandDef<C extends Command> {
  /** Read-only. Drives disabled buttons, ghosts and tooltips as well as apply(). */
  check(g: Game, c: C): Reason | null;
  /** Mutates the game. Only called after check passed. Bumps world.rev for whatever it changes. */
  run(g: Game, c: C, out: GameEvent[]): void;
  /** Accepted after the company is bankrupt or sold (founding the next one, buying skills, the tutorial). */
  anyStatus?: true;
}

/** A group's definitions, one per member of its command union. */
export type CommandDefs<C extends Command> = { [T in C['t']]: CommandDef<Extract<C, { t: T }>> };
