// The console's top bar (V24, DESIGN §30.2, decision LK1): the numbers an incremental is played by, always in view.
// Pure: built on the HUD selectors, so the numbers and their tooltips are the ones Statistics showed.
import { SCRIPT_IDS } from '../../content/index';
import type { Game } from '../../core/index';
import { MAX_AUTOMATION, automationLevel, handsOff, scriptLearned } from '../../core/queries/automation';
import { formatNumber } from '../text/format';
import { topBarVM, type TopBarVM } from './hud';

const PERCENT = 100;

export interface ConsoleTopVM extends TopBarVM {
  /** How far the company runs itself: the automation level and yesterday's hands-off share, once a script is learned. */
  automation: { learned: boolean; text: string; sub: string; pct: number; title: string };
  /** Founder Points ◆, once there are any. */
  points: { n: number; text: string; title: string } | null;
}

export function consoleTopVM(g: Game): ConsoleTopVM {
  const w = g.world;
  const top = topBarVM(g);
  const learned = SCRIPT_IDS.some((id) => scriptLearned(w, id));
  const level = automationLevel(w);
  const off = handsOff(w);
  const fp = g.profile.founderPoints;
  return {
    ...top,
    automation: {
      learned,
      text: learned ? `Level ${level}` : 'None yet',
      sub: learned ? (off === null ? 'hands-off —' : `hands-off ${Math.round(PERCENT * off)}%`) : 'do chores to learn',
      pct: (PERCENT * level) / MAX_AUTOMATION,
      title: learned
        ? `Automation level ${level} of ${MAX_AUTOMATION}: every learned script's level, added up. Hands-off is the share of yesterday's chores your scripts did. Every script at its last level in Autonomy puts the lights out.`
        : 'Do a chore by hand often enough and you learn its script, which can then do it for you. See Automation.',
    },
    points: fp > 0 ? { n: fp, text: `◆ ${formatNumber(fp)}`, title: 'Founder Points: earned by selling a company, spent on skills between companies' } : null,
  };
}
