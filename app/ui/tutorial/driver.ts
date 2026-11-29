// The tutorial's driver (rebuild step 8.11, DESIGN §27.7, decisions RB-L11, RB-L16): moves the tutorial on when the
// player does what a step asks (an accepted command, or the tool they pick), and puts each step's target on screen
// as it comes up (the shelf selected, on the right tab). It never watches the game frame by frame: the rules are
// app/vm/tutorial.ts, and a step that is already done is passed over only as it comes up (settle).
import { effect } from '@preact/signals';
import type { TutorialStepId } from '../../../content/index';
import type { Store } from '../../store';
import type { View } from '../../view/state';
import { enterOf, finishedBy, finishedByTool, firstHolder, nextStep, resolveStep } from '../../vm/tutorial';

export interface TutorialDriver {
  /** Next on an info step; on the last step it finishes the tutorial. */
  next(): void;
  skip(): void;
  /** Passes over a step that is already done; called as a step comes up (a load, a replay, a Next). */
  settle(): void;
  detach(): void;
}

export function attachTutorial(store: Store, view: View): TutorialDriver {
  const step = (): TutorialStepId | null => store.game.profile.onboarding.tutorialStep;

  /** Gets the step's target on screen: a step that works on the shelf selects it, on the tab it needs. */
  const enter = (s: TutorialStepId): void => {
    const e = enterOf(s);
    const h = e ? firstHolder(store.game) : null;
    if (!e || !h) return;
    view.tool.value = { kind: 'idle' };
    view.program.value = 'room';
    view.selection.value = h.id;
    view.propTab.value = e.selectHolder;
  };
  const go = (to: TutorialStepId): void => {
    if (store.dispatch({ t: 'tutorial.set', step: to }) === null) enter(to);
  };

  const offCommand = store.onCommand((c) => {
    const s = step();
    if (s !== null && finishedBy(s, c)) go(nextStep(s, store.game, view.tool.value));
  });
  const offTool = effect(() => {
    const tool = view.tool.value;
    const s = step();
    if (s === null) return;
    if (finishedByTool(s, tool)) go(nextStep(s, store.game, tool));
    // Putting the shelf away before placing it goes back a step, to pick it again.
    else if (s === 'placeShelf' && tool.kind !== 'build' && firstHolder(store.game) === null) go('pickShelf');
  });

  return {
    next() {
      const s = step();
      if (s === null) return;
      if (s === 'done') store.dispatch({ t: 'tutorial.complete' });
      else go(nextStep(s, store.game, view.tool.value));
    },
    skip() {
      store.dispatch({ t: 'tutorial.skip' });
    },
    settle() {
      const s = step();
      if (s === null) return;
      const to = resolveStep(s, store.game, view.tool.value);
      if (to !== s) go(to);
    },
    detach() {
      offCommand();
      offTool();
    },
  };
}
