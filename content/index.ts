// content/: data only (balance tables, id lists, story and tutorial data). It is the leaf layer:
// it imports nothing outside content/, and no DOM or Node type exists here (docs/ARCHITECTURE.md §2.4,
// AGENT.md RB-L1).
export { BALANCE, type Balance } from './balance/index';
export * from './catalog';
export { LEGACY, type LicenceId } from './legacy';
export * as NAMES from './names';
export { TUTORIAL_STEPS, type TutorialStepId } from './tutorial';
export { TREE, perkChildren, perkParent, type Branch, type TreeNode } from './skilltree';
