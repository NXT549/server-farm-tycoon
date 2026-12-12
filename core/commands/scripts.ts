// Command group: scripts (V22, DESIGN §28.3, decision SC1). Switch a learned script on or off, and buy its next level.
// Ported from the autopilots' switch (src/actions.ts setAutopilot), which they replace: from the always-on era every
// learned script runs for good. A level bought counts toward the Orchestrator (exp.scriptLevels).
import { BALANCE, SCRIPT_IDS, type ScriptId } from '../../content/index';
import { derive } from '../derived/index';
import { effectiveEra } from '../derived/mods';
import { touchMods } from '../ops/_rev';
import { addExp } from '../ops/exp';
import { levelPrice, scriptLearned } from '../queries/automation';
import type { Game, Reason } from '../types/index';
import type { CommandDefs } from './def';

/** This group's commands. */
export type ScriptsCommand =
  /** Switch a learned script on or off. */
  | { t: 'script.set'; script: ScriptId; on: boolean }
  /** Buy a learned script's next level. */
  | { t: 'script.level'; script: ScriptId };

/** Why this group's commands are refused. */
export type ScriptsReasonCode =
  | 'noSuchScript'
  /** { script }: not learned yet. */
  | 'scriptNotLearned'
  /** From the always-on era, scripts can't be switched off. */
  | 'scriptsStayOn'
  /** { script }: it is at its last level. */
  | 'scriptMaxLevel'
  /** { need }: the level's price. */
  | 'noCash';

/** What this group's commands report. */
export type ScriptsEvent =
  /** A level was bought: `level` is the script's new one. */
  { t: 'script.levelled'; script: ScriptId; level: number };

/** The script's own refusals, shared by both commands. */
function scriptReason(g: Game, id: ScriptId): Reason | null {
  if (!SCRIPT_IDS.includes(id)) return { code: 'noSuchScript' };
  if (!scriptLearned(g.world, id)) return { code: 'scriptNotLearned', script: id };
  return null;
}

export const SCRIPTS_COMMANDS: CommandDefs<ScriptsCommand> = {
  'script.set': {
    check(g, c): Reason | null {
      const why = scriptReason(g, c.script);
      if (why) return why;
      if (!c.on && effectiveEra(g.world) >= BALANCE.automation.alwaysOnEra) return { code: 'scriptsStayOn' };
      return null;
    },
    run(g, c) {
      g.world.automation.scripts[c.script].on = c.on;
      touchMods(g.world); // a running script's rules steer the mods (DESIGN §28.3)
    },
  },
  'script.level': {
    check(g, c): Reason | null {
      const why = scriptReason(g, c.script);
      if (why) return why;
      const price = levelPrice(g, c.script);
      if (price === null) return { code: 'scriptMaxLevel', script: c.script };
      if (g.world.cash < price) return { code: 'noCash', need: price };
      return null;
    },
    run(g, c, out) {
      const w = g.world;
      const price = levelPrice(g, c.script, derive(g).mods);
      if (price === null) return; // check refused a script at its last level
      w.cash -= price;
      const s = w.automation.scripts[c.script];
      s.level += 1;
      addExp(w, 'scriptLevels', 1); // the Orchestrator is learned from levels bought (DESIGN §28.3)
      touchMods(w);
      out.push({ t: 'script.levelled', script: c.script, level: s.level });
    },
  },
};
