// The first-run tutorial (rebuild step 8.11, DESIGN §27.7, decisions RB-L11, RB-L16): its rules and its driver. A
// step finishes on the command the player sends (or the tool they pick), never by watching the game; a replay
// mid-game passes over what is already done.
import { describe, expect, it } from 'vitest';
import { TUTORIAL_STEPS, type TutorialStepId } from '../../content/index';
import { createGame, type Command } from '../../core/index';
import { createStore } from '../../app/store';
import { attachTutorial } from '../../app/ui/tutorial/driver';
import { createView } from '../../app/view/state';
import { TUTORIAL_TEXT } from '../../app/text/tutorial';
import { alreadyDone, finishedBy, finishedByTool, firstHolder, suggestedTile, tutKey, tutorialVM } from '../../app/vm/tutorial';

const SEED = 7;

function setup() {
  const store = createStore(createGame(SEED));
  const view = createView();
  const driver = attachTutorial(store, view);
  const step = (): TutorialStepId | null => store.game.profile.onboarding.tutorialStep;
  const placeShelf = (): void => {
    const t = suggestedTile(store.game);
    if (!t) throw new Error('no free tile');
    expect(store.dispatch({ t: 'place', kind: 'shelf', x: t.x, y: t.y })).toBeNull();
  };
  return { store, view, driver, step, placeShelf };
}

describe('the tutorial rules', () => {
  it('finish each action step on its own command and on nothing else', () => {
    const place: Command = { t: 'place', kind: 'shelf', x: 1, y: 1 };
    const add: Command = { t: 'server.add', rack: 1, kind: 'tower', slot: 0 };
    const dev: Command = { t: 'cluster.task', rack: 1, task: { kind: 'dev', id: 1 } };
    const gigs: Command = { t: 'cluster.task', rack: 1, task: null };
    expect(finishedBy('placeShelf', place)).toBe(true);
    expect(finishedBy('placeShelf', add)).toBe(false);
    expect(finishedBy('placeShelf', { t: 'place', kind: 'boxFan', x: 1, y: 1 })).toBe(false);
    expect(finishedBy('addTower', add)).toBe(true);
    expect(finishedBy('buildMmo', dev)).toBe(true);
    expect(finishedBy('buildMmo', gigs)).toBe(false);
    expect(finishedBy('unpause', { t: 'speed', speed: 1 })).toBe(true);
    expect(finishedBy('unpause', { t: 'speed', speed: 0 })).toBe(false);
    for (const info of ['welcome', 'launch', 'players', 'fuse', 'progress', 'done'] as const) expect(finishedBy(info, place)).toBe(false);
    expect(finishedByTool('pickShelf', { kind: 'build', item: 'shelf' })).toBe(true);
    expect(finishedByTool('pickShelf', { kind: 'build', item: 'boxFan' })).toBe(false);
    expect(finishedByTool('placeShelf', { kind: 'build', item: 'shelf' })).toBe(false);
  });

  it('give the buttons the keys the steps point at', () => {
    expect(tutKey({ t: 'server.add', rack: 1, kind: 'tower', slot: 0 })).toBe('server.add:tower');
    expect(tutKey({ t: 'cluster.task', rack: 1, task: { kind: 'dev', id: 2 } })).toBe('cluster.task:dev');
    expect(tutKey({ t: 'cluster.task', rack: 1, task: null })).toBe('cluster.task:gigs');
    expect(tutKey({ t: 'project.release', project: 3 })).toBe('project.release');
  });

  it('word every step, point every balloon somewhere, and give Next only where you cannot do it', () => {
    const g = createGame(SEED);
    for (const id of TUTORIAL_STEPS) {
      g.profile.onboarding.tutorialStep = id;
      const vm = tutorialVM(g);
      expect(vm?.title, id).toBeTruthy();
      expect(vm?.body.length, id).toBeGreaterThan(0);
      const action = ['pickShelf', 'placeShelf', 'addTower', 'buildMmo', 'unpause'].includes(id);
      expect(vm?.next === null, id).toBe(action);
      expect(vm?.dialog, id).toBe(id === 'welcome' || id === 'done');
      if (!vm?.dialog) expect(vm?.anchor.k, id).not.toBe('none');
      expect(TUTORIAL_TEXT[id]).toBeTypeOf('function');
    }
    g.profile.onboarding.tutorialStep = null;
    expect(tutorialVM(g)).toBeNull();
  });
});

describe('the tutorial driver', () => {
  it('plays through from the welcome to the end on what the player does', () => {
    const { store, view, driver, step, placeShelf } = setup();
    expect(step()).toBe('welcome');
    driver.next();
    expect(step()).toBe('pickShelf');
    view.tool.value = { kind: 'build', item: 'shelf' };
    expect(step()).toBe('placeShelf');
    // Putting the tool away before placing goes back to picking it.
    view.tool.value = { kind: 'idle' };
    expect(step()).toBe('pickShelf');
    view.tool.value = { kind: 'build', item: 'shelf' };
    placeShelf();
    expect(step()).toBe('addTower');
    const shelf = firstHolder(store.game);
    expect(view.selection.value).toBe(shelf?.id);
    expect(view.propTab.value).toBe('servers');
    expect(view.tool.value).toEqual({ kind: 'idle' });
    // A refused command finishes nothing.
    expect(store.dispatch({ t: 'server.add', rack: shelf?.id ?? 0, kind: 'blade', slot: 0 })).not.toBeNull();
    expect(step()).toBe('addTower');
    expect(store.dispatch({ t: 'server.add', rack: shelf?.id ?? 0, kind: 'tower', slot: 0 })).toBeNull();
    expect(step()).toBe('buildMmo');
    expect(view.propTab.value).toBe('general');
    const mmo = store.game.world.studio.projects[0];
    expect(store.dispatch({ t: 'cluster.task', rack: shelf?.id ?? 0, task: { kind: 'dev', id: mmo?.id ?? 0 } })).toBeNull();
    expect(step()).toBe('unpause');
    expect(store.dispatch({ t: 'speed', speed: 1 })).toBeNull();
    expect(step()).toBe('launch');
    for (const s of ['players', 'fuse', 'progress', 'done'] as const) {
      driver.next();
      expect(step()).toBe(s);
    }
    driver.next();
    expect(step()).toBeNull();
    expect(store.game.profile.onboarding.briefingsSeen).toContain(1);
  });

  it('replayed mid-game, passes over the steps already done', () => {
    const { store, view, driver, step, placeShelf } = setup();
    driver.skip();
    expect(step()).toBeNull();
    placeShelf();
    const shelf = firstHolder(store.game);
    store.dispatch({ t: 'server.add', rack: shelf?.id ?? 0, kind: 'tower', slot: 0 });
    store.dispatch({ t: 'cluster.task', rack: shelf?.id ?? 0, task: { kind: 'dev', id: store.game.world.studio.projects[0]?.id ?? 0 } });
    store.dispatch({ t: 'speed', speed: 1 });
    for (const s of ['pickShelf', 'placeShelf', 'addTower', 'buildMmo', 'unpause'] as const) expect(alreadyDone(s, store.game, view.tool.value), s).toBe(true);
    expect(store.dispatch({ t: 'tutorial.restart' })).toBeNull();
    expect(step()).toBe('welcome');
    driver.next();
    expect(step()).toBe('launch');
  });

  it('after a load on a step already done, settles on the next one', () => {
    const { store, driver, step, placeShelf } = setup();
    placeShelf();
    store.game.profile.onboarding.tutorialStep = 'placeShelf';
    driver.settle();
    expect(step()).toBe('addTower');
    driver.detach();
  });
});
