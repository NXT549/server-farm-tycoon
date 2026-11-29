// Component renders (rebuild Phase 8's checks, DESIGN §27.11): Preact's `diffed` hook counts every component it
// renders, so the debug window and the e2e smoke test can see that nothing re-renders while the game is paused
// (the canvas animates on its own; only a change of the game or the view should touch the DOM).
import { options, type VNode } from 'preact';

let count = 0;

/** Starts counting; returns the function that stops. */
export function countRenders(): () => void {
  const prev = options.diffed;
  options.diffed = (vnode: VNode) => {
    if (typeof vnode.type === 'function') count++;
    prev?.(vnode);
  };
  return () => {
    options.diffed = prev;
  };
}

/** Component renders since counting began. */
export const renders = (): number => count;
