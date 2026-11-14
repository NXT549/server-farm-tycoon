// The one door into the World (docs/ARCHITECTURE.md §2.1, principle 1): check(command) says whether
// it would be accepted and why not; apply(command) checks, then runs it in place and returns what
// happened. The registry must have a definition for every member of Command, or this file does not
// compile.
import type { Command, CommandOf, CommandType, Game, GameEvent, Reason } from '../types/index';
import { speed } from './time';

export interface CommandDef<C extends Command> {
  /** Read-only. Drives disabled buttons, ghosts and tooltips as well as apply(). */
  check(g: Game, c: C): Reason | null;
  /** Mutates the game. Only called after check passed. */
  run(g: Game, c: C, out: GameEvent[]): void;
  /** Accepted after the company is bankrupt or sold (founding the next one, buying skills, the tutorial). */
  anyStatus?: true;
}

const REGISTRY: { [T in CommandType]: CommandDef<CommandOf<T>> } = {
  speed,
};

export type ApplyResult = { ok: true; events: GameEvent[] } | { ok: false; reason: Reason };

/** Why nothing can be done to this company, or null while it runs. */
export function stopped(g: Game): Reason | null {
  if (g.world.status === 'bankrupt') return { code: 'companyBankrupt' };
  if (g.world.status === 'sold') return { code: 'companySold' };
  return null;
}

function defOf<C extends Command>(c: C): CommandDef<C> {
  // The registry is keyed by c.t, so the entry is the definition for exactly this member of the union.
  return REGISTRY[c.t] as unknown as CommandDef<C>;
}

export function check(g: Game, c: Command): Reason | null {
  const def = defOf(c);
  return (def.anyStatus ? null : stopped(g)) ?? def.check(g, c);
}

export function apply(g: Game, c: Command): ApplyResult {
  const reason = check(g, c);
  if (reason) return { ok: false, reason };
  const events: GameEvent[] = [];
  defOf(c).run(g, c, events);
  return { ok: true, events };
}
