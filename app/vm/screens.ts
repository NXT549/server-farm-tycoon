// The full-screen overlays' view-models (rebuild step 8.9; spec §10, §11, DESIGN §13.5, §13.8, §25.6, §25.7): which
// screen is up, the main menu, game over, the $1M win, the sale, the era briefing and the bankruptcy banner. Pure:
// they read the Game and the view's choices and return plain data. Ported from src/render/screens.ts; the save
// slots (M83), the Handbook (8.10), the tutorial (8.11), sound (9.4) and the cinematics (9.3) come later.
import type { IconId } from '../icons/index';
import { ERA_ICON, SCRIPT_ICON } from '../icons/maps';
import { BALANCE, SCRIPT_IDS, TECH_IDS, type EraId } from '../../content/index';
import { check, effectiveEra, eraDef, type Game } from '../../core/index';
import { MAX_ERA } from '../../core/derived/mods';
import { salePoints } from '../../core/queries/company';
import { eraGoals, nextEra } from '../../core/queries/goals';
import { anchorOf } from '../../core/queries/contracts';
import { GOAL_LABEL, scriptHint, techHint } from '../text/era';
import { dayOf, formatMoney, formatPlain, midSentence } from '../text/format';
import { ERA_COPY, SCRIPT_TEXT, TECH_LABEL } from '../text/labels';
import { finaleText } from '../text/story';
import type { Screen } from '../view/state';

/** What covers the game: an explicit screen, or one the game's state calls for. */
export type ActiveScreen = Exclude<Screen, null> | 'gameover' | 'won' | 'cinematic';

/**
 * The screen over the game, or null. An explicit screen wins; then a sold company shows the skill tree, a bankrupt
 * one the game over screen, a won one the win screen; then a new era's briefing, once per profile, but not while
 * the first-run tutorial talks (legacy activeScreen and the briefing rule in createScreens.update). The loop
 * pauses and the keys stop under any of them, as in the legacy.
 */
export function activeScreen(g: Game, screen: Screen, cinematic: boolean): ActiveScreen | null {
  if (cinematic) return 'cinematic';
  if (screen !== null) return screen;
  const w = g.world;
  if (w.status === 'sold') return 'perks';
  if (w.status === 'bankrupt') return 'gameover';
  if (w.win.reached && !w.win.keepPlaying) return 'won';
  const o = g.profile.onboarding;
  if (o.tutorialStep === null && !o.briefingsSeen.includes(effectiveEra(w))) return 'briefing';
  return null;
}

// ---- Main menu ----

export interface MenuVM {
  /** Resume, or Continue saved game at boot; null when there is nothing to go back to. */
  primary: string | null;
  /** "Company #3 · ◆ 4", once there is a profile worth naming. */
  run: { company: number; points: number } | null;
  /** At boot with no save, New game just starts the fresh company; otherwise it abandons this one, two-step. */
  newGame: { k: 'start' } | { k: 'abandon'; armed: boolean };
  /** Delete save, two-step, while the slot being played has a save on disk. */
  deleteSave: { armed: boolean } | null;
}

export const NEW_GAME_KEY = 'new-game';
export const DELETE_SAVE_KEY = 'delete-save';

/** `started`: the player has left the boot menu. `hadSave`: boot loaded a save. `onDisk`: the slot has a save now. */
export function menuVM(g: Game, started: boolean, hadSave: boolean, confirm: string | null, onDisk = false): MenuVM {
  const p = g.profile;
  return {
    primary: started ? 'Resume' : hadSave ? 'Continue saved game' : null,
    run: p.runs > 1 || p.founderPoints > 0 ? { company: p.runs, points: p.founderPoints } : null,
    newGame: !started && !hadSave ? { k: 'start' } : { k: 'abandon', armed: confirm === NEW_GAME_KEY },
    deleteSave: onDisk ? { armed: confirm === DELETE_SAVE_KEY } : null,
  };
}

// ---- Game over and the win ----

export interface KV {
  k: string;
  v: string;
}

/** The run in six lines, under the game over and win screens. */
export function runStats(g: Game): KV[] {
  const w = g.world;
  return [
    { k: 'Days', v: String(dayOf(w.tick)) },
    { k: 'Era', v: eraDef(effectiveEra(w)).name },
    { k: 'Lifetime earnings', v: formatMoney(w.lifetimeEarnings) },
    { k: 'Clients completed', v: formatPlain(w.progress.exp.contracts) },
    { k: 'Most compute served at once', v: formatPlain(Math.round(w.progress.exp.peakLoad)) },
    { k: 'Reputation', v: String(Math.round(w.reputation)) },
  ];
}

export interface WonVM {
  icon: IconId;
  title: string;
  story: string;
  stats: KV[];
  /** "Sell the company for ◆ N…", when a sale is allowed now. */
  sell: string | null;
}

/** The finale (decision FI1) for this company: told by whichever comes second, lights out or the $1M screen. */
export function finaleStory(g: Game): string {
  const w = g.world;
  return finaleText({ firstPlayer: w.company.firstPlayer, mmo: anchorOf(w)?.client ?? null, places: w.sites.length + 1 });
}

/** The $1M screen: the finale if the lights went out first; otherwise the lights-out card tells it later (FI1). */
export function wonVM(g: Game): WonVM {
  const w = g.world;
  const era = effectiveEra(w);
  const win = formatMoney(BALANCE.economy.winLifetime);
  const story =
    w.automation.lightsOutAt !== null
      ? finaleStory(g)
      : `You started in a basement with one tower. ${win} later, the company is still growing, and it could use a few more of you.`;
  return {
    icon: ERA_ICON[era],
    title: win,
    story,
    stats: runStats(g),
    sell: check(g, { t: 'company.sell' }) === null ? `Sell the company for ◆ ${salePoints(g)}…` : null,
  };
}

// ---- The sale (decision RB1) ----

export const SALE_KEY = 'sale';

export interface RebirthVM {
  points: number;
  keep: string[];
  lose: string[];
  armed: boolean;
}

export function rebirthVM(g: Game, confirm: string | null): RebirthVM {
  const w = g.world;
  const points = salePoints(g);
  const patents = g.profile.perks.patents > 0;
  return {
    points,
    keep: [
      `Founder Points (◆ ${g.profile.founderPoints} + ${points})`,
      'Founder Skill Tree',
      'Profile stats',
      'Era briefings read',
      ...(patents ? ['Learned buildings and servers, each from its era (Patents)'] : []),
    ],
    lose: [
      `Cash (${formatMoney(Math.floor(w.cash))})`,
      'Every room, site, rack and server',
      ...(patents ? [] : ['Learned tech']),
      'Improvements',
      'The era, reputation and clients: you start again in a basement',
    ],
    armed: confirm === SALE_KEY,
  };
}

// ---- Era briefing (DESIGN §25.7) ----

export interface BriefingVM {
  era: EraId;
  icon: IconId;
  kicker: string;
  name: string;
  copy: { line: string; place: string; problem: string; verb: string } | null;
  kit: string[];
  learn: { label: string; hint: string }[];
  /** The scripts this era opens (V22, DESIGN §28.7): what each does and the chore that teaches it. */
  scripts: { label: string; hint: string; icon: IconId }[];
  /** The finale, in the last era's briefing once the company has won and the lights are out (FI1). */
  finale: string | null;
  /** "To move on: …, then <act>." The act is bold, so it comes apart. */
  next: { k: 'move'; goals: string; act: string } | { k: 'won' } | { k: 'finish'; target: string };
}

export function briefingVM(g: Game): BriefingVM {
  const w = g.world;
  const era = effectiveEra(w);
  const def = eraDef(era);
  const opened = TECH_IDS.filter((id) => BALANCE.tech[id].era === era);
  const next = nextEra(w);
  return {
    era,
    icon: ERA_ICON[era],
    kicker: `Era ${era} of ${MAX_ERA}`,
    name: def.name,
    copy: ERA_COPY[era - 1] ?? null,
    kit: opened.filter((id) => BALANCE.tech[id].exp === 'kit').map((id) => TECH_LABEL[id]),
    learn: opened.filter((id) => BALANCE.tech[id].exp !== 'kit').map((id) => ({ label: TECH_LABEL[id], hint: techHint(id) })),
    scripts: SCRIPT_IDS.filter((id) => BALANCE.scripts[id].era === era).map((id) => ({ label: SCRIPT_TEXT[id].name, hint: `${SCRIPT_TEXT[id].does} ${scriptHint(id)}, or research it.`, icon: SCRIPT_ICON[id] })),
    finale: !next && w.win.reached && w.automation.lightsOutAt !== null ? finaleStory(g) : null,
    next: next
      ? { k: 'move', goals: eraGoals(g, next).map((x) => `${midSentence(GOAL_LABEL[x.kind])} ${formatPlain(x.need)}`).join(', '), act: eraDef(next).act }
      : w.win.reached
        ? { k: 'won' }
        : { k: 'finish', target: formatMoney(BALANCE.economy.winLifetime) },
  };
}

// ---- The bankruptcy banner (spec §11) ----

/** "Cash is negative: bankrupt in 17h…", while it is, in a running company. */
export function bankruptBanner(g: Game): string | null {
  const w = g.world;
  if (w.cash >= 0 || w.status !== 'running') return null;
  return `Cash is negative: bankrupt in ${BALANCE.economy.bankruptTicks - w.negativeCashTicks}h unless you get back above $0`;
}
