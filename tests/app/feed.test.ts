// Rebuild steps 8.1 and 8.2: the feed's items and their lifetime, and the two-step confirm button's state.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import type { GameEvent } from '../../core/index';
import { createView } from '../../app/view/state';
import { isArmed, pressConfirm } from '../../app/view/confirm';
import { itemsFor, noteItem, pruneItems, pushItems } from '../../app/view/feed';

describe('feed items', () => {
  it('takes a leading emoji as the icon and the rest as the text', () => {
    const n = noteItem('info', '💡 Fan Walls learned', 1000);
    expect(n).toMatchObject({ icon: '💡', text: 'Fan Walls learned', level: 'info', until: 1000 + BALANCE.ui.toastMs });
  });

  it('falls back to a level mark when the line has no emoji', () => {
    expect(noteItem('bad', 'Power overload: servers tripped', 0).icon).toBe('⚠');
    expect(noteItem('warn', 'Slow down', 0).icon).toBe('•');
    expect(noteItem('info', 'Saved', 0).icon).toBe('·');
  });

  it('words events with the sentence catalogue, and skips events with none', () => {
    const events: GameEvent[] = [{ t: 'power.overload' }, { t: 'income', rack: 1, amount: 5 }];
    const items = itemsFor(events, 0);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ level: 'bad', icon: '⚠', text: 'Power overload: servers tripped' });
  });

  it('makes a moment card last longer than a note', () => {
    const [note] = itemsFor([{ t: 'power.overload' }], 0);
    const [moment] = itemsFor([{ t: 'moment', id: 'fuse', firstPlayer: 'Pip', mmo: 'Starwake', site: null, awardWon: false, course: null }], 0);
    expect(moment).toMatchObject({ level: 'card', title: 'The fuse' });
    expect(moment?.until).toBe(BALANCE.ui.momentMs);
    expect(note?.until).toBe(BALANCE.ui.toastMs);
    expect(BALANCE.ui.momentMs).toBeGreaterThan(BALANCE.ui.toastMs);
  });

  it('keeps the newest maxToasts', () => {
    let list = pushItems([], []);
    for (let i = 0; i < BALANCE.ui.maxToasts + 3; i++) list = pushItems(list, [noteItem('info', `n${i}`, 0)]);
    expect(list).toHaveLength(BALANCE.ui.maxToasts);
    expect(list[list.length - 1]?.text).toBe(`n${BALANCE.ui.maxToasts + 2}`);
  });

  it('drops expired items, and returns the same list when none expired', () => {
    const a = noteItem('info', 'a', 0);
    const b = noteItem('info', 'b', 100_000);
    const list = [a, b];
    expect(pruneItems(list, a.until - 1)).toBe(list);
    expect(pruneItems(list, a.until).map((x) => x.text)).toEqual(['b']);
  });
});

describe('two-step confirm', () => {
  it('arms on the first press and confirms on the second', () => {
    const v = createView();
    expect(pressConfirm(v, 'sell:12')).toBe(false);
    expect(isArmed(v, 'sell:12')).toBe(true);
    expect(pressConfirm(v, 'sell:12')).toBe(true);
    expect(isArmed(v, 'sell:12')).toBe(false);
  });

  it('pressing another button moves the arming; it never confirms the first', () => {
    const v = createView();
    pressConfirm(v, 'sell:12');
    expect(pressConfirm(v, 'delete-save')).toBe(false);
    expect(isArmed(v, 'sell:12')).toBe(false);
    expect(isArmed(v, 'delete-save')).toBe(true);
  });
});
