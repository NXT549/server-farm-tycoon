// M35 first-run tutorial (DESIGN §20); v2.0 the Basement steps (DESIGN §25.4): a shelf, a tower, put it
// on your MMO. Step logic and the tutorial flag. The overlay is checked in the browser.
import { describe, expect, it } from 'vitest';
import { abandonCompany, addServer, completeTutorial, foundCompany, placeEntity, releaseProject, restartTutorial, sellCompany, setClusterTask, setTutorialStep, skipTutorial, startNewCompany, type ActionResult } from '../src/actions';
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

/** A new company with a shelf and one tower: where the studio step begins. */
function oneTower(): GameState {
  let s = startNewCompany(4);
  s = ok(placeEntity(s, 'shelf', 2, 2));
  const shelf = s.entities[0];
  if (!shelf) throw new Error('no shelf');
  return ok(addServer(s, shelf.id, 'tower'));
}

/** The shelf building your MMO. */
function building(): GameState {
  const s = oneTower();
  const shelf = s.entities[0];
  const mmo = s.studio.projects[0];
  if (!shelf || !mmo) throw new Error('setup');
  return ok(setClusterTask(s, shelf.id, { kind: 'dev', id: mmo.id }));
}

describe('step logic', () => {
  it('a brand-new game starts at the welcome card', () => {
    const s = createInitialState(1);
    expect(s.flags.tutorialStep).toBe(0);
    expect(stepId(0)).toBe('welcome');
    expect(resolveStep(0, s, idle)).toBe(0); // info steps wait for Next
  });

  it('teaches the shelf, a tower and the MMO before the info cards', () => {
    expect(TUTORIAL_STEPS).toEqual(['welcome', 'pickShelf', 'placeShelf', 'addTower', 'buildMmo', 'unpause', 'launch', 'players', 'fuse', 'progress', 'done']);
  });

  it('info steps have no action; action steps report done or not', () => {
    const s = startNewCompany(1);
    for (const id of ['welcome', 'launch', 'players', 'fuse', 'progress', 'done'] as const) expect(actionDone(id, s, idle)).toBeNull();
    for (const id of ['pickShelf', 'placeShelf', 'addTower', 'buildMmo', 'unpause'] as const) expect(actionDone(id, s, idle)).toBe(false);
  });

  it('each action step finishes when the player does it', () => {
    const s = startNewCompany(1);
    expect(resolveStep(step('pickShelf'), s, { buildKind: 'shelf' })).toBe(step('placeShelf'));
    expect(resolveStep(step('pickShelf'), s, { buildKind: 'boxFan' })).toBe(step('pickShelf'));
    const shelf = ok(placeEntity(s, 'shelf', 2, 2));
    expect(resolveStep(step('placeShelf'), shelf, idle)).toBe(step('addTower'));
    expect(resolveStep(step('addTower'), oneTower(), idle)).toBe(step('buildMmo'));
    expect(resolveStep(step('buildMmo'), building(), idle)).toBe(step('unpause'));
    expect(resolveStep(step('unpause'), { ...building(), speed: 1 }, idle)).toBe(step('launch'));
  });

  it('the MMO step stays done after the game launches and its shelf goes on hosting it', () => {
    const dev = building();
    const p = dev.studio.projects[0];
    if (!p) throw new Error('no project');
    const ready: GameState = { ...dev, studio: { ...dev.studio, projects: [{ ...p, work: p.need }] } };
    const shipped = ok(releaseProject(ready, p.id));
    expect(shipped.studio.games).toHaveLength(1);
    expect(shipped.entities.some((e) => e.task?.kind === 'dev')).toBe(false);
    expect(actionDone('buildMmo', shipped, idle)).toBe(true);
  });

  it('skips everything already done (a replay mid-game), but never past the last step', () => {
    const playing = { ...building(), speed: 2 as const };
    expect(resolveStep(step('pickShelf'), playing, idle)).toBe(step('launch'));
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

  it('finishing closes the old hints box and the Basement briefing; skipping leaves the briefing to come', () => {
    const s = deepFreeze(createInitialState(1));
    const done = ok(completeTutorial(s));
    expect(done.flags.tutorialStep).toBeNull();
    expect(done.flags.hintsDismissed).toBe(true);
    expect(done.flags.guidesSeen).toContain('era1');
    const skipped = ok(skipTutorial(s));
    expect(skipped.flags.tutorialStep).toBeNull();
    expect(skipped.flags.guidesSeen).not.toContain('era1');
  });

  it('Replay starts over, but not between companies', () => {
    const s = ok(completeTutorial(createInitialState(1)));
    expect(ok(restartTutorial(s)).flags.tutorialStep).toBe(0);
    const sale = stateWith({ seed: 21, tier: BALANCE.rebirth.minTier as 4, lifetime: 100_000 });
    expect(restartTutorial(ok(sellCompany(sale))).ok).toBe(false);
  });

  it('new companies keep the profile’s tutorial state: once done, never again', () => {
    const sale = stateWith({ seed: 21, tier: BALANCE.rebirth.minTier as 4, lifetime: 100_000 });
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

  it('a v11 save mid-tutorial lands on the matching Basement step (SV13)', () => {
    const s = stateWith({});
    const at = (old: number) => {
      const raw = structuredClone(s) as unknown as Record<string, unknown>;
      for (const k of ['tech', 'exp', 'company', 'sites', 'story']) delete raw[k];
      Object.assign(raw, { saveVersion: 11, licences: [], flags: { ...s.flags, tutorialStep: old } });
      const r = deserialize(JSON.stringify(raw));
      if (!r.ok) throw new Error(r.reason);
      return r.state.flags.tutorialStep;
    };
    // v1.0 order: welcome, pickRack, placeRack, addServer, startGame, devCluster, unpause, money, power, heat, progress, done.
    expect(at(1)).toBe(step('pickShelf'));
    expect(at(5)).toBe(step('buildMmo'));
    expect(at(7)).toBe(step('launch'));
    expect(at(11)).toBe(step('done'));
  });
});
