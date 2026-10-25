// First-run tutorial (DESIGN §20, decision TU1; v2.0 the Basement, DESIGN §25.4). Pure: the step list
// and which step is showing, from the game state plus the one bit of UI state the steps care about.
// Action steps finish when the player does the thing; info steps wait for Next. The overlay is
// render/tutorial.ts.
import type { EntityKind, GameState } from './state';

export type TutorialStepId =
  | 'welcome'
  | 'pickShelf'
  | 'placeShelf'
  | 'addTower'
  | 'buildMmo'
  | 'unpause'
  | 'launch'
  | 'players'
  | 'fuse'
  | 'progress'
  | 'done';

export const TUTORIAL_STEPS: readonly TutorialStepId[] = [
  'welcome',
  'pickShelf',
  'placeShelf',
  'addTower',
  'buildMmo',
  'unpause',
  'launch',
  'players',
  'fuse',
  'progress',
  'done',
];

/** v1.0's step ids, in order, so a save from before v2.0 mid-tutorial keeps its place (decision SV13). */
export const V11_TUTORIAL: Readonly<Record<string, TutorialStepId>> = {
  welcome: 'welcome',
  pickRack: 'pickShelf',
  placeRack: 'placeShelf',
  addServer: 'addTower',
  startGame: 'buildMmo',
  devCluster: 'buildMmo',
  unpause: 'unpause',
  money: 'launch',
  power: 'fuse',
  heat: 'fuse',
  progress: 'progress',
  done: 'done',
};

/** The UI state some steps read (picking something to build is UI, not game state). */
export interface TutorialView {
  buildKind: EntityKind | null;
}

const hasHolder = (s: GameState) => s.entities.some((e) => e.slots);
const hasServer = (s: GameState) => s.entities.some((e) => e.slots?.some((x) => x !== null));

/** True once an action step is done; null for info steps, which need Next. */
export function actionDone(id: TutorialStepId, s: GameState, view: TutorialView): boolean | null {
  switch (id) {
    case 'pickShelf':
      return view.buildKind === 'shelf' || view.buildKind === 'rack' || hasHolder(s);
    case 'placeShelf':
      return hasHolder(s);
    case 'addTower':
      return hasServer(s);
    case 'buildMmo':
      return s.entities.some((e) => e.task?.kind === 'dev') || s.studio.games.length + s.studio.past.length > 0;
    case 'unpause':
      return s.speed > 0;
    default:
      return null;
  }
}

export function stepId(step: number): TutorialStepId {
  return TUTORIAL_STEPS[Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, step))] ?? 'done';
}

/**
 * The step to show now: from `step`, move past action steps the player has already done (so a
 * replay mid-game, or doing things out of order, never asks for something that's finished).
 */
export function resolveStep(step: number, s: GameState, view: TutorialView): number {
  let i = Math.max(0, step);
  while (i < TUTORIAL_STEPS.length - 1 && actionDone(stepId(i), s, view) === true) i++;
  return i;
}
