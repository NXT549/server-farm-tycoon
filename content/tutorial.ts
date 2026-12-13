// The first-run tutorial's steps, in order. The profile stores the step's id (the legacy save stored
// its index), so a step can be inserted later without moving anyone's place. Completion predicates
// join this file in rebuild step 8.11. V22: hostMmo (host your friend's MMO on the shelf) replaces
// buildMmo and launch; a profile saved on either opens on hostMmo or players (app/persist/migrate.ts). M107: scripts
// (chores you do by hand teach a script; the Automation program) comes after players.
export const TUTORIAL_STEPS = ['welcome', 'pickShelf', 'placeShelf', 'addTower', 'hostMmo', 'unpause', 'players', 'scripts', 'fuse', 'progress', 'done'] as const;
export type TutorialStepId = (typeof TUTORIAL_STEPS)[number];
