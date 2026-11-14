// The first-run tutorial's steps, in order. The profile stores the step's id (the legacy save stored
// its index), so a step can be inserted later without moving anyone's place. Completion predicates
// join this file in rebuild step 8.11.
export const TUTORIAL_STEPS = ['welcome', 'pickShelf', 'placeShelf', 'addTower', 'buildMmo', 'unpause', 'launch', 'players', 'fuse', 'progress', 'done'] as const;
export type TutorialStepId = (typeof TUTORIAL_STEPS)[number];
