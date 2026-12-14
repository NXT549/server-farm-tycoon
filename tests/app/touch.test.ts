// Touch on the room (the mobile layout): a tap is a left click, a drag pans and clicks nothing, and a pinch zooms a
// step at a time. The controller takes plain finger positions, so no browser is needed.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { createGame } from '../../core/index';
import { PointerController } from '../../app/input/pointer';
import { createStore } from '../../app/store';
import { createView } from '../../app/view/state';

const T = BALANCE.room.tilePx;

function rig() {
  const store = createStore(createGame(1));
  const view = createView();
  view.viewport.w = 600;
  view.viewport.h = 400;
  view.camera.x = 0;
  view.camera.y = 0;
  view.camera.zoom = 1;
  return { store, view, pointer: new PointerController(store, view) };
}

describe('touch', () => {
  it('a tap with a tool in hand places it, like a click', () => {
    const { store, view, pointer } = rig();
    view.tool.value = { kind: 'build', item: 'shelf' };
    pointer.touchDown(1, T * 2.5, T * 1.5);
    expect(Object.keys(store.game.world.entities)).toHaveLength(0); // nothing until the finger lifts
    pointer.touchUp(1, T * 2.5, T * 1.5);
    const placed = Object.values(store.game.world.entities);
    expect(placed).toHaveLength(1);
    expect(placed[0]).toMatchObject({ kind: 'shelf', x: 2, y: 1 });
  });

  it('a drag pans the camera and places nothing', () => {
    const { store, view, pointer } = rig();
    view.tool.value = { kind: 'build', item: 'shelf' };
    const before = { x: view.camera.x, y: view.camera.y };
    pointer.touchDown(1, 300, 200);
    pointer.touchMove(1, 280, 190);
    pointer.touchMove(1, 240, 170);
    pointer.touchUp(1, 240, 170);
    expect(Object.keys(store.game.world.entities)).toHaveLength(0);
    expect(view.camera.x !== before.x || view.camera.y !== before.y).toBe(true);
  });

  it('a wobble inside the slop is still a tap', () => {
    const { store, view, pointer } = rig();
    view.tool.value = { kind: 'build', item: 'shelf' };
    pointer.touchDown(1, T * 3.5, T * 1.5);
    pointer.touchMove(1, T * 3.5 + BALANCE.ui.touchSlopPx - 2, T * 1.5);
    pointer.touchUp(1, T * 3.5, T * 1.5);
    expect(Object.keys(store.game.world.entities)).toHaveLength(1);
  });

  it('a pinch zooms with the fingers, back where it was when they close again, and lifting them taps nothing', () => {
    const { store, view, pointer } = rig();
    view.tool.value = { kind: 'build', item: 'shelf' };
    const zoom = view.camera.zoom;
    pointer.touchDown(1, 250, 200);
    pointer.touchDown(2, 350, 200);
    pointer.touchMove(1, 190, 200);
    pointer.touchMove(2, 410, 200); // 100 apart → 220: the room is 2.2 times as big
    expect(view.camera.zoom).toBeCloseTo(zoom * 2.2, 9);
    pointer.touchMove(1, 250, 200);
    pointer.touchMove(2, 350, 200);
    expect(view.camera.zoom).toBeCloseTo(zoom, 9);
    pointer.touchUp(2, 350, 200);
    pointer.touchUp(1, 250, 200);
    expect(Object.keys(store.game.world.entities)).toHaveLength(0);
  });

  it('a cancelled touch does nothing', () => {
    const { store, view, pointer } = rig();
    view.tool.value = { kind: 'build', item: 'shelf' };
    pointer.touchDown(1, T * 2.5, T * 1.5);
    pointer.touchUp(1, T * 2.5, T * 1.5, true);
    expect(Object.keys(store.game.world.entities)).toHaveLength(0);
  });
});
