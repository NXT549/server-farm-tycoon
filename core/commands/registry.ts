// The one door into the World (docs/ARCHITECTURE.md §2.1, principle 1): check(command) says whether
// it would be accepted and why not; apply(command) checks, then runs it in place and returns what
// happened. The registry must have a definition for every member of Command, or this file does not
// compile.
import type { Command, CommandOf, CommandType, Game, GameEvent, Reason } from '../types/index';
import { BUILD_COMMANDS } from './build';
import { SERVERS_COMMANDS } from './servers';
import { CABLES_COMMANDS } from './cables';
import { CONTRACTS_COMMANDS } from './contracts';
import { PROGRESSION_COMMANDS } from './progression';
import { SITES_COMMANDS } from './sites';
import { COMPANY_COMMANDS } from './company';
import { RESEARCH_COMMANDS } from './research';
import { INFRA_COMMANDS } from './infra';
import { SCRIPTS_COMMANDS } from './scripts';
import type { CommandDef } from './def';
import { TIME_COMMANDS } from './time';

export type { CommandDef, CommandDefs } from './def';

const REGISTRY: { [T in CommandType]: CommandDef<CommandOf<T>> } = {
  ...TIME_COMMANDS,
  ...BUILD_COMMANDS,
  ...SERVERS_COMMANDS,
  ...CABLES_COMMANDS,
  ...CONTRACTS_COMMANDS,
  ...PROGRESSION_COMMANDS,
  ...SITES_COMMANDS,
  ...COMPANY_COMMANDS,
  ...RESEARCH_COMMANDS,
  ...INFRA_COMMANDS,
  ...SCRIPTS_COMMANDS,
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
  const def = REGISTRY[c.t] as unknown as CommandDef<C> | undefined;
  // Only a command from outside the type system gets here (a hand-edited replay log, a log from another version).
  if (!def) throw new Error(`unknown command "${String((c as { t?: unknown }).t)}"`);
  return def;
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
