// M35 first-run tutorial (DESIGN §20), with the v0.9 studio steps (startGame, devCluster): step
// logic and the tutorial flag. The overlay is checked in the browser.
import { describe, expect, it } from 'vitest';
import { abandonCompany, completeTutorial, foundCompany, releaseProject, restartTutorial, sellCompany, setClusterTask, setTutorialStep, skipTutorial, startGame, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { createInitialState, type GameState } from '../src/state';
import { actionDone, resolveStep, stepId, TUTORIAL_STEPS } from '../src/tutorial';
import { deepFreeze, stateWith } from './helpers';

const idle = { buildKind: null };
const step = (id: (typeof TUTORIAL_STEPS)[number]) => TUTORIAL_STEPS.indexOf(id);

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** A rack with one server and enough cash for a small game: where the studio steps begin. */
const oneServer = () => stateWith({ cash: BALANCE.studio.sizes.small.cost * 2, racks: [{ x: 2, y: 2, servers: ['basic'] }] });
const rackId = (s: GameState) => s.entities.find((e) => e.kind === 'rack')?.id ?? -1;

/** Starts a small puzzle game (open from Tier 1), optionally with the rack's cluster developing it. */
function withProject(s: GameState, dev: boolean): GameState {
  const t = ok(startGame(s, { genre: 'puzzle', size: 'small', model: 'f2p' }));
  const p = t.studio.projects[0];
  if (!p) throw new Error('no project');
  return dev ? ok(setClusterTask(t, rackId(t), { kind: 'dev', id: p.id })) : t;
}

describe('step logic', () => {
  it('a brand-new game starts at the welcome card', () => {
    const s = createInitialState(1);
    expect(s.flags.tutorialStep).toBe(0);
    expect(stepId(0)).toBe('welcome');
    expect(resolveStep(0, s, idle)).toBe(0); // info steps wait for Next
  });

  it('teaches rack, server, a game and its dev cluster before the info cards', () => {
    expect(TUTORIAL_STEPS).toEqual(['welcome', 'pickRack', 'placeRack', 'addServer', 'startGame', 'devCluster', 'unpause', 'money', 'power', 'heat', 'progress', 'done']);
  });

  it('info steps have no action; action steps report done or not', () => {
    const s = createInitialState(1);
    for (const id of ['welcome', 'money', 'power', 'heat', 'progress', 'done'] as const) expect(actionDone(id, s, idle)).toBeNull();
    for (const id of ['pickRack', 'placeRack', 'addServer', 'startGame', 'devCluster', 'unpause'] as const) expect(actionDone(id, s, idle)).toBe(false);
  });

  it('each action step finishes when the player does it', () => {
    const s = createInitialState(1);
    expect(resolveStep(step('pickRack'), s, { buildKind: 'rack' })).toBe(step('placeRack'));
    expect(resolveStep(step('pickRack'), s, { buildKind: 'fanWall' })).toBe(step('pickRack'));
    const rack = stateWith({ racks: [{ x: 2, y: 2 }] });
    expect(resolveStep(step('placeRack'), rack, idle)).toBe(step('addServer'));
    const server = oneServer();
    expect(resolveStep(step('addServer'), server, idle)).toBe(step('startGame'));
    expect(resolveStep(step('startGame'), withProject(server, false), idle)).toBe(step('devCluster'));
    const dev = withProject(server, true);
    expect(resolveStep(step('devCluster'), dev, idle)).toBe(step('unpause'));
    expect(resolveStep(step('unpause'), { ...dev, speed: 1 }, idle)).toBe(step('money'));
  });

  it('a project with every rack still on contracts does not finish the dev-cluster step', () => {
    const project = deepFreeze(withProject(oneServer(), false));
    expect(project.entities.some((e) => e.task)).toBe(false);
    expect(actionDone('startGame', project, idle)).toBe(true);
    expect(actionDone('devCluster', project, idle)).toBe(false);
  });

  it('the studio steps stay done after the game ships and its racks go back to contracts', () => {
    const dev = withProject(oneServer(), true);
    const p = dev.studio.projects[0];
    if (!p) throw new Error('no project');
    const ready: GameState = { ...dev, studio: { ...dev.studio, projects: [{ ...p, work: p.need }] } };
    const shipped = ok(releaseProject(ready, p.id));
    expect(shipped.studio.projects).toHaveLength(0);
    expect(shipped.studio.games).toHaveLength(1);
    expect(shipped.entities.some((e) => e.task?.kind === 'dev')).toBe(false);
    expect(actionDone('startGame', shipped, idle)).toBe(true);
    expect(actionDone('devCluster', shipped, idle)).toBe(true);
  });

  it('skips everything already done (a replay mid-game), but never past the last step', () => {
    const playing = { ...withProject(oneServer(), true), speed: 2 as const };
    expect(resolveStep(step('pickRack'), playing, idle)).toBe(step('money'));
    expect(resolveStep(step('done'), playing, idle)).toBe(step('done'));
    expect(stepId(99)).toBe('done');
  });
});

describe('tutorial actions', () => {
  it('moves between valid steps only, without touching its input', () => {
    const s = deepFreeze(createInitialState(1));
    expect(ok(setTutorialStep(s, 3)).flags.tutorialStep).toBe(3);
    expect(setTutorialStep(s, 0)).toEqual({ ok: true, state: s });
    for (const bad of [-1, TUTORIAL_STEPS.length, 1.5]) expect(setTutorialStep(s, bad).ok).toBe(false);
  });

  it('finishing closes the old hints box; skipping leaves it as a lighter guide', () => {
    const s = deepFreeze(createInitialState(1));
    const done = ok(completeTutorial(s));
    expect(done.flags.tutorialStep).toBeNull();
    expect(done.flags.hintsDismissed).toBe(true);
    const skipped = ok(skipTutorial(s));
    expect(skipped.flags.tutorialStep).toBeNull();
    expect(skipped.flags.hintsDismissed).toBe(false);
  });

  it('Replay starts over, but not between companies', () => {
    const s = ok(completeTutorial(createInitialState(1)));
    expect(ok(restartTutorial(s)).flags.tutorialStep).toBe(0);
    const sale = stateWith({ seed: 21, tier: BALANCE.rebirth.minTier as 4, lifetime: 100_000 });
    sale.reputation = 60;
    sale.contractsCompleted = 30;
    expect(restartTutorial(ok(sellCompany(sale))).ok).toBe(false);
  });

  it('new companies keep the profile’s tutorial state: once done, never again', () => {
    const sale = stateWith({ seed: 21, tier: BALANCE.rebirth.minTier as 4, lifetime: 100_000 });
    sale.reputation = 60;
    sale.contractsCompleted = 30;
    sale.flags.tutorialStep = null;
    expect(ok(foundCompany(ok(sellCompany(sale)))).flags.tutorialStep).toBeNull();
    expect(abandonCompany(sale, 7).flags.tutorialStep).toBeNull();
    expect(abandonCompany({ ...sale, flags: { ...sale.flags, tutorialStep: 4 } }, 7).flags.tutorialStep).toBe(4);
  });
});

describe('saves', () => {
  it('a save from before the tutorial skips it; a save mid-tutorial keeps its step', () => {
    const s = createInitialState(5);
    const raw = JSON.parse(serialize(s)) as { flags: Record<string, unknown> };
    delete raw.flags.tutorialStep;
    const old = deserialize(JSON.stringify(raw));
    expect(old.ok && old.state.flags.tutorialStep).toBeNull();
    const mid = deserialize(serialize(ok(setTutorialStep(s, 4))));
    expect(mid.ok && mid.state.flags.tutorialStep).toBe(4);
  });
});
