// Rebuild step 7.3: keymap resolution, the Esc ladder and the keys the browser keeps.
import { describe, expect, it, vi } from 'vitest';
import { createStore } from '../../app/store';
import { createView } from '../../app/view/state';
import { Held, handleKey, KEYMAP, panHeld, type KeyActions, type KeyContext, type KeyInfo } from '../../app/input/keys';
import { BUILD_HOTKEYS, BUILD_ORDER, cancel, hotkeyToKind } from '../../app/input/tools';
import { createGame } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';

function setup() {
  const game = createGame(7);
  // Every item open and affordable, so a hotkey picks it up; the dock tests cover the refusals.
  game.world.debug.unlockAll = true;
  game.world.cash = 1_000_000;
  touchMods(game.world);
  const store = createStore(game);
  const view = createView();
  const actions: KeyActions = { toggleDebug: vi.fn(), openHandbook: vi.fn(), closeHandbook: vi.fn(), skipCinematic: vi.fn(), toggleMute: vi.fn() };
  const c: KeyContext = { store, view, actions };
  const held = new Held();
  const press = (key: string, extra: Partial<KeyInfo> = {}) => handleKey({ key, ...extra }, c, held);
  return { store, view, actions, c, held, press };
}

describe('the keymap', () => {
  it('binds no key twice', () => {
    const seen = new Set<string>();
    for (const b of KEYMAP) {
      for (const k of b.keys) {
        expect(seen.has(k), `${k} is bound twice`).toBe(false);
        seen.add(k);
      }
    }
  });

  it('has one build hotkey per item, all different', () => {
    const letters = BUILD_ORDER.map((k) => BUILD_HOTKEYS[k]);
    expect(new Set(letters).size).toBe(BUILD_ORDER.length);
    for (const k of BUILD_ORDER) expect(hotkeyToKind(BUILD_HOTKEYS[k].toLowerCase())).toBe(k);
  });

  it('gives every binding a label and a description for the Handbook', () => {
    for (const b of KEYMAP) {
      expect(b.label.length).toBeGreaterThan(0);
      expect(b.does.length).toBeGreaterThan(0);
    }
  });
});

describe('keys', () => {
  it('picks up an item with its hotkey and puts it down with Esc', () => {
    const { view, press } = setup();
    press('r');
    expect(view.tool.value).toEqual({ kind: 'build', item: 'rack' });
    press('Escape');
    expect(view.tool.value).toEqual({ kind: 'idle' });
  });

  it('is case-insensitive', () => {
    const { view, press } = setup();
    press('R');
    expect(view.tool.value).toEqual({ kind: 'build', item: 'rack' });
  });

  it('sets the speed and remembers it, and Space pauses then resumes at that speed', () => {
    const { store, view, press } = setup();
    press('3');
    expect(store.game.world.speed).toBe(4);
    press(' ');
    expect(store.game.world.speed).toBe(0);
    press(' ');
    expect(store.game.world.speed).toBe(4);
    expect(view.lastSpeed.value).toBe(4);
  });

  it('stops Space from scrolling the page and nothing else', () => {
    const { press } = setup();
    expect(press(' ')).toEqual({ prevent: true });
    expect(press('1')).toEqual({ prevent: false });
  });

  it('toggles the overlays', () => {
    const { view, press } = setup();
    press('p');
    expect(view.overlay.value).toBe('power');
    press('h');
    expect(view.overlay.value).toBe('heat');
    press('h');
    expect(view.overlay.value).toBe('none');
  });

  it('ignores auto-repeat for one-shot keys but not for movement', () => {
    const { store, press, held } = setup();
    press('1');
    press('3', { repeat: true });
    expect(store.game.world.speed).toBe(1);
    press('w', { repeat: true });
    expect(held.vector()).toEqual([0, -1]);
  });

  it('asks the shell for the Handbook, the debug panel and mute', () => {
    const { actions, press } = setup();
    press('b');
    press('`');
    press('m');
    expect(actions.openHandbook).toHaveBeenCalledOnce();
    expect(actions.toggleDebug).toHaveBeenCalledOnce();
    expect(actions.toggleMute).toHaveBeenCalledOnce();
  });

  it('returns null for a key nobody bound', () => {
    expect(setup().press('F13')).toBeNull();
  });
});

describe('what is left to the browser', () => {
  it.each([{ ctrl: true }, { meta: true }, { alt: true }])('leaves %o chords alone', (mod) => {
    const { view, store, press } = setup();
    const speed = store.game.world.speed;
    expect(press('1', mod)).toBeNull();
    expect(press('r', mod)).toBeNull();
    expect(press('a', mod)).toBeNull();
    expect(view.tool.value).toEqual({ kind: 'idle' });
    expect(store.game.world.speed).toBe(speed);
  });

  it('lets go of held movement keys when a chord starts (Alt+Tab would swallow the key-up)', () => {
    const { press, held } = setup();
    press('w');
    expect(held.vector()).toEqual([0, -1]);
    press('Tab', { alt: true });
    expect(held.vector()).toEqual([0, 0]);
  });

  it('ignores keys typed into a text field', () => {
    const { view, press } = setup();
    expect(press('r', { inField: true })).toBeNull();
    expect(press('b', { inField: true })).toBeNull();
    expect(view.tool.value).toEqual({ kind: 'idle' });
  });
});

describe('screens over the game', () => {
  it('lets a menu take the keys', () => {
    const { view, press } = setup();
    view.screen.value = 'menu';
    expect(press('r')).toBeNull();
    expect(view.tool.value).toEqual({ kind: 'idle' });
  });

  it('closes the Handbook with Esc or B', () => {
    const { view, actions, press } = setup();
    view.screen.value = 'handbook';
    press('Escape');
    press('b');
    expect(actions.closeHandbook).toHaveBeenCalledTimes(2);
    // From its Search field, Esc still closes it; B is typed into the field.
    press('b', { inField: true });
    press('Escape', { inField: true });
    expect(actions.closeHandbook).toHaveBeenCalledTimes(3);
  });

  it('lets a rebirth cinematic eat every key but Space, Enter and Esc, which skip it', () => {
    const { view, actions, store, press } = setup();
    const speed = store.game.world.speed;
    view.cinematic.value = true;
    expect(press('r')).toEqual({ prevent: false });
    expect(view.tool.value).toEqual({ kind: 'idle' });
    expect(store.game.world.speed).toBe(speed);
    for (const k of [' ', 'Enter', 'Escape']) expect(press(k)).toEqual({ prevent: true });
    expect(actions.skipCinematic).toHaveBeenCalledTimes(3);
  });
});

describe('the Esc ladder', () => {
  it('steps back one thing at a time: cable in hand, cable tool, armed button, item, selection', () => {
    const { view } = setup();
    view.selection.value = 5;
    view.tool.value = { kind: 'cable', from: 3 };
    view.confirm.value = 'sell:5';
    cancel(view);
    expect(view.tool.value).toEqual({ kind: 'cable', from: null });
    cancel(view);
    expect(view.tool.value).toEqual({ kind: 'idle' });
    expect(view.confirm.value).toBe('sell:5');
    cancel(view);
    expect(view.confirm.value).toBeNull();
    view.tool.value = { kind: 'build', item: 'rack' };
    cancel(view);
    expect(view.tool.value).toEqual({ kind: 'idle' });
    expect(view.selection.value).toBe(5);
    cancel(view);
    expect(view.selection.value).toBeNull();
  });

  it('picking something up disarms a button and clears the selection', () => {
    const { view, press } = setup();
    view.selection.value = 2;
    view.confirm.value = 'sell:2';
    press('r');
    expect(view.selection.value).toBeNull();
    expect(view.confirm.value).toBeNull();
  });
});

describe('movement', () => {
  it('opposite keys cancel, and releasing a key stops it', () => {
    const { press, held } = setup();
    press('a');
    press('d');
    expect(held.vector()).toEqual([0, 0]);
    held.delete('a');
    expect(held.vector()).toEqual([1, 0]);
  });

  it('pans the camera while held and not otherwise', () => {
    const { c, held, view, press } = setup();
    const before = { ...view.camera };
    panHeld(c, held, 100);
    expect(view.camera).toEqual(before);
    press('d');
    panHeld(c, held, 100);
    expect(view.camera.x).toBeGreaterThan(before.x);
    expect(view.camera.y).toBe(before.y);
  });
});
