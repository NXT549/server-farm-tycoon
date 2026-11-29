// Projects on the globe (V21, DESIGN §27.8.4, decision B19): the late game's big purchases. One at a time, each once
// per company, from the era on its card; it is paid on starting, builds over its days (the countdown in timers,
// which reports infra.done) and then multiplies site reach for good (core/queries/sites.ts reachMult). New in
// v3 "98": no legacy action to match.
import { BALANCE, INFRA_IDS, type EraId, type InfraId } from '../../content/index';
import { effectiveEra } from '../derived/mods';
import type { Game, Reason } from '../types/index';
import type { CommandDefs } from './def';

/** This group's commands. */
export type InfraCommand =
  /** Start building a project: its price now, its days to build. */
  { t: 'infra.build'; id: InfraId };

/** Why this group's commands are refused. */
export type InfraReasonCode =
  | 'noSuchProject'
  /** { era }: the project opens in that era. */
  | 'projectLocked'
  /** Built already: each project is built once per company. */
  | 'projectBuilt'
  /** { id, left }: another project is being built, with `left` hours to go. */
  | 'projectBusy'
  /** { need }: the price. */
  | 'noCash';

/** What this group's commands report. */
export type InfraEvent = { t: 'infra.started'; id: InfraId; days: number };

const DAY = BALANCE.time.ticksPerDay;

/** Why `id` can't be started now, in the order the card would say it. */
export function infraReason(g: Game, id: InfraId): Reason | null {
  const w = g.world;
  if (!INFRA_IDS.includes(id)) return { code: 'noSuchProject' };
  const def = BALANCE.infra[id];
  if (effectiveEra(w) < def.era) return { code: 'projectLocked', era: def.era as EraId };
  if (w.infra.built.includes(id)) return { code: 'projectBuilt' };
  const busy = w.infra.building;
  if (busy) return { code: 'projectBusy', id: busy.id, left: busy.ticksLeft };
  if (w.cash < def.price) return { code: 'noCash', need: def.price };
  return null;
}

export const INFRA_COMMANDS: CommandDefs<InfraCommand> = {
  'infra.build': {
    check: (g, c) => infraReason(g, c.id),
    run(g, c, out) {
      const def = BALANCE.infra[c.id];
      g.world.cash -= def.price;
      g.world.infra.building = { id: c.id, ticksLeft: def.days * DAY };
      out.push({ t: 'infra.started', id: c.id, days: def.days });
    },
  },
};
