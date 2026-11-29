// The Log (DESIGN §27.4; it replaced v2.0's feed, rebuild step 8.2) and the two-step confirm button's state
// (rebuild step 8.1). Lines keep what happened and when, led by the pixel icon the sentence catalogue gives them
// (RB-L8; since M93 the text holds no emoji and the icon is a field of its own).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import type { GameEvent } from '../../core/index';
import { createView } from '../../app/view/state';
import { isArmed, pressConfirm } from '../../app/view/confirm';
import { lineFor, linesFor, momentFrom, pushLines, speakerOf, stampOf } from '../../app/view/log';

const LOG_LINES = BALANCE.ui.logLines;

describe('log lines', () => {
  it('leads a line with the icon the catalogue gives its event', () => {
    const [line] = linesFor([{ t: 'breakthrough', tech: 'fanWall' }], 30);
    expect(line).toMatchObject({ icon: 'idea', text: 'Breakthrough: Fan Wall', level: 'info', tick: 30, source: 'sys' });
  });

  it('has no icon when the catalogue gives none', () => {
    expect(lineFor('bad', 'Power overload: servers tripped', 0).icon).toBeNull();
    expect(linesFor([{ t: 'power.overload' }], 0)[0]?.icon).toBeNull();
  });

  it('words events with the sentence catalogue, and skips events with none', () => {
    const events: GameEvent[] = [{ t: 'power.overload' }, { t: 'income', rack: 1, amount: 5 }];
    const lines = linesFor(events, 50);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: 'bad', text: 'Power overload: servers tripped', tick: 50, source: 'sys' });
  });

  it('makes a moment a story line, and pops it for momentMs', () => {
    const lines = linesFor([{ t: 'moment', id: 'fuse', firstPlayer: 'Pip', mmo: 'Starwake', site: null, awardWon: false, course: null }], 7);
    expect(lines[0]).toMatchObject({ source: 'story', title: 'The fuse', tick: 7 });
    expect(momentFrom(lines, 1000)?.until).toBe(1000 + BALANCE.ui.momentMs);
    expect(momentFrom(linesFor([{ t: 'power.overload' }], 7), 1000)).toBeNull();
  });

  it('keeps the newest LOG_LINES lines', () => {
    let list = pushLines([], []);
    for (let i = 0; i < LOG_LINES + 3; i++) list = pushLines(list, [lineFor('info', `n${i}`, i)]);
    expect(list).toHaveLength(LOG_LINES);
    expect(list[list.length - 1]?.text).toBe(`n${LOG_LINES + 2}`);
    expect(list[0]?.text).toBe('n3');
  });

  it('stamps the day and hour, and names the speaker', () => {
    expect(stampOf(0)).toBe('D1 00:00');
    expect(stampOf(BALANCE.time.ticksPerDay * 2 + 14)).toBe('D3 14:00');
    expect(speakerOf(lineFor('info', 'x', 0))).toBe('SYS -> HQ:');
    expect(speakerOf(lineFor('warn', 'x', null, 'you'))).toBe('SYS -> YOU:');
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
