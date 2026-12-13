// The first-run tutorial's view-model and rules (rebuild step 8.11, DESIGN §20, §27.7, decisions RB-L11, RB-L16):
// which step shows, what it says, what it points at, and what finishes it. An action step finishes on the command
// the player sends (or, for picking the shelf, on the tool in hand), never by watching the game every frame; a step
// already done when it comes up (a replay mid-game, things done out of order) is passed over then. The rules live
// here, not in content/, because they read commands, which the content layer cannot see. Pure.
import { BALANCE, TUTORIAL_STEPS, type TutorialStepId } from '../../content/index';
import { derive, type Command, type Entity, type Game } from '../../core/index';
import { anchorOf } from '../../core/queries/contracts';
import { priceOf } from '../../core/queries/prices';
import { formatMoney, formatNumber } from '../text/format';
import { SCRIPT_TEXT } from '../text/labels';
import { TUTORIAL_TEXT, type TutorialFacts } from '../text/tutorial';
import type { PropTab, Tool } from '../view/state';

/** What a step points at: nothing (a dialog), the first of some `data-tut` targets on screen, or a floor tile. */
export type TutorialAnchor =
  | { k: 'none' }
  | { k: 'el'; tut: readonly string[]; tile?: { x: number; y: number } }
  | { k: 'tile'; x: number; y: number };

export interface TutorialStepVM {
  id: TutorialStepId;
  /** The welcome and the end are dialogs; the rest are balloon tips. */
  dialog: boolean;
  title: string;
  body: string;
  /** The button that moves on, or null on a step you finish by doing it. */
  next: string | null;
  anchor: TutorialAnchor;
  /** Step n of the steps between the welcome and the end. */
  count: { n: number; of: number } | null;
}

/** The `data-tut` key a command button carries, so a step can point at it ("server.add:tower"). */
export function tutKey(c: Command): string {
  if (c.t === 'server.add') return `server.add:${c.kind}`;
  return c.t;
}

const holderKind = (kind: string): boolean => kind === 'shelf' || kind === 'rack';
const holders = (g: Game): Entity[] => Object.values(g.world.entities).filter((e) => e.slots !== undefined);
const holdsTool = (tool: Tool): boolean => tool.kind === 'build' && holderKind(tool.item);

/** True when the tool in hand finishes the step (picking Shelf, or a rack, to build). */
export function finishedByTool(step: TutorialStepId, tool: Tool): boolean {
  return step === 'pickShelf' && holdsTool(tool);
}

/** True when this accepted command finishes the step. */
export function finishedBy(step: TutorialStepId, c: Command): boolean {
  switch (step) {
    case 'pickShelf':
    case 'placeShelf':
      return c.t === 'place' && holderKind(c.kind);
    case 'addTower':
      return c.t === 'server.add';
    case 'hostMmo':
      return (c.t === 'client.host' && c.host !== null) || c.t === 'client.hostAll';
    case 'unpause':
      return c.t === 'speed' && c.speed > 0;
    default:
      return false;
  }
}

/** True when an action step is already done as it comes up (read once, on entry). Info steps never are. */
export function alreadyDone(step: TutorialStepId, g: Game, tool: Tool): boolean {
  const w = g.world;
  switch (step) {
    case 'pickShelf':
      return holdsTool(tool) || holders(g).length > 0;
    case 'placeShelf':
      return holders(g).length > 0;
    case 'addTower':
      return holders(g).some((e) => e.slots?.some((s) => s !== null));
    case 'hostMmo': {
      // Hosted, or no longer yours to host (a Founder's Call can take it away).
      const mmo = anchorOf(w);
      return !mmo || mmo.host !== null;
    }
    case 'unpause':
      return w.speed > 0;
    default:
      return false;
  }
}

/** The step after `step`, passing over action steps already done; the last step is 'done'. */
export function nextStep(step: TutorialStepId, g: Game, tool: Tool): TutorialStepId {
  const last = TUTORIAL_STEPS.length - 1;
  let i = TUTORIAL_STEPS.indexOf(step) + 1;
  while (i < last && alreadyDone(TUTORIAL_STEPS[i] ?? 'done', g, tool)) i++;
  return TUTORIAL_STEPS[Math.min(i, last)] ?? 'done';
}

/** Where a step should be when it comes up: itself, or the first step after it not done yet. */
export function resolveStep(step: TutorialStepId, g: Game, tool: Tool): TutorialStepId {
  return alreadyDone(step, g, tool) ? nextStep(step, g, tool) : step;
}

/** What the UI does as a step comes up, so its target is on screen: select the first shelf, on one of its tabs. */
export function enterOf(step: TutorialStepId): { selectHolder: PropTab } | null {
  if (step === 'addTower') return { selectHolder: 'servers' };
  if (step === 'hostMmo') return { selectHolder: 'general' };
  return null;
}

/** The first shelf or rack, for a step that works on it. */
export function firstHolder(g: Game): Entity | null {
  return holders(g).sort((a, b) => a.id - b.id)[0] ?? null;
}

/** A free tile near the middle of the room, for the first shelf. */
export function suggestedTile(g: Game): { x: number; y: number } | null {
  const { cols, rows } = g.world.room;
  const used = new Set(Object.values(g.world.entities).map((e) => e.y * cols + e.x));
  const cx = Math.floor((cols - 1) / 2);
  const cy = Math.floor((rows - 1) / 2);
  for (let r = 0; r < Math.max(cols, rows); r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && y >= 0 && x < cols && y < rows && !used.has(y * cols + x)) return { x, y };
      }
    }
  }
  return null;
}

function pointAt(g: Game, step: TutorialStepId): TutorialAnchor {
  const h = firstHolder(g);
  const at = h ? { tile: { x: h.x, y: h.y } } : {};
  switch (step) {
    case 'pickShelf':
      return { k: 'el', tut: ['build-shelf', 'build-rack'] };
    case 'placeShelf': {
      const t = suggestedTile(g);
      return t ? { k: 'tile', ...t } : { k: 'none' };
    }
    case 'addTower':
      return { k: 'el', tut: ['server.add:tower', 'server.add:basic'], ...at };
    case 'hostMmo':
      return { k: 'el', tut: ['client.host', 'program-clients'], ...at };
    case 'unpause':
      return { k: 'el', tut: ['speeds'] };
    case 'players':
      return { k: 'el', tut: ['stat-clients'] };
    case 'scripts':
      return { k: 'el', tut: ['program-automation'] };
    case 'fuse':
      return { k: 'el', tut: ['stat-power'] };
    case 'progress':
      return { k: 'el', tut: ['stat-next'] };
    default:
      return { k: 'none' };
  }
}

function factsOf(g: Game): TutorialFacts {
  const w = g.world;
  const eras: readonly { name: string; mainsW: number }[] = BALANCE.progression.eras;
  return {
    mmo: anchorOf(w)?.client ?? "your friend's game",
    cash: formatMoney(w.cash),
    shelfPrice: formatMoney(priceOf('shelf', derive(g).mods)),
    towerCompute: BALANCE.servers.tower.compute,
    mainsW: `${formatNumber(eras[w.era - 1]?.mainsW ?? 0)}W`,
    nextEra: eras[w.era]?.name ?? 'next place',
    repairs: BALANCE.scripts.autoRepair.need,
    script: SCRIPT_TEXT.autoRepair.name,
  };
}

/** The step showing, or null when the tutorial is finished or skipped. */
export function tutorialVM(g: Game): TutorialStepVM | null {
  const step = g.profile.onboarding.tutorialStep;
  if (step === null) return null;
  const t = TUTORIAL_TEXT[step](factsOf(g));
  const dialog = step === 'welcome' || step === 'done';
  return {
    id: step,
    dialog,
    title: t.title,
    body: t.body,
    next: t.next ?? null,
    anchor: pointAt(g, step),
    count: dialog ? null : { n: TUTORIAL_STEPS.indexOf(step), of: TUTORIAL_STEPS.length - 2 },
  };
}
