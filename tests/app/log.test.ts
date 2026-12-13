// The Log (DESIGN §27.4; it replaced v2.0's feed, rebuild step 8.2) and the two-step confirm button's state
// (rebuild step 8.1). Lines keep what happened and when, led by the pixel icon the sentence catalogue gives them
// (RB-L8; since M93 the text holds no emoji and the icon is a field of its own).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import type { GameEvent } from '../../core/index';
import { createView } from '../../app/view/state';
import { isArmed, pressConfirm } from '../../app/view/confirm';
import { lineFor, linesFor, momentFrom, pushLines, speakerOf, stampOf } from '../../app/view/log';
import { SCRIPT_TEXT } from '../../app/text/labels';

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
    const lines = linesFor([{ t: 'moment', id: 'fuse', firstPlayer: 'Pip', mmo: 'Starwake', site: null, course: null }], 7);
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

// V22 (M106): a script's run is one line of its own, spoken by the script, that tells the chores its jobs reported.
describe("scripts' lines", () => {
  const placed = (contract: number, client: string, host: number): GameEvent => ({ t: 'client.placed', contract, client, host, site: null });

  it('folds the clients a script placed into its own line, and keeps it out of the System lines', () => {
    const lines = linesFor([placed(7, 'Acme', 3), placed(8, 'Bolt', 3), { t: 'script.ran', script: 'salesDesk', jobs: 2, at: [] }], 40);
    expect(lines).toHaveLength(1);
    const [line] = lines;
    expect(line).toMatchObject({ source: 'script', script: 'salesDesk', who: SCRIPT_TEXT.salesDesk.name, icon: 'briefcase', text: 'Took on Acme and Bolt', tick: 40 });
    if (line) expect(speakerOf(line)).toBe(`${SCRIPT_TEXT.salesDesk.name}:`);
  });

  it('names one move with where it went, and counts the jobs that report nothing', () => {
    expect(linesFor([placed(9, 'Acme', 12), { t: 'script.ran', script: 'scheduler', jobs: 1, at: [] }], 0)[0]?.text).toBe('Moved Acme to cluster #12');
    expect(linesFor([{ t: 'script.ran', script: 'autoRepair', jobs: 3, at: [] }], 0)[0]?.text).toBe('Repaired 3 failed servers');
    expect(linesFor([{ t: 'script.ran', script: 'autoRepair', jobs: 1, at: [] }], 0)[0]?.text).toBe('Repaired a failed server');
  });

  it('says "and n more" past two names', () => {
    const many = ['Acme', 'Bolt', 'Cask', 'Dune'].map((n, i) => placed(i + 1, n, 3));
    expect(linesFor([...many, { t: 'script.ran', script: 'accountManager', jobs: 4, at: [] }], 0)[0]?.text).toBe('Renewed Acme, Bolt and 2 more');
  });

  it("tells the player's own chores as lines of their own", () => {
    // A placement with no script.ran after it is the player's: it is told in order, before the event that follows it.
    const lines = linesFor([placed(7, 'Acme', 3), { t: 'power.overload' }, placed(8, 'Bolt', 4)], 5);
    expect(lines.map((l) => l.text)).toEqual(['Acme now runs on cluster #3', 'Power overload: servers tripped', 'Bolt now runs on cluster #4']);
    expect(lines.every((l) => l.source === 'sys' && l.script === undefined)).toBe(true);
  });

  it('tells a tune-up with its bonus', () => {
    const tuned: GameEvent = { t: 'rack.tuned', racks: 1, bonus: BALANCE.tune.base, ticks: BALANCE.tune.ticks };
    const [line] = linesFor([tuned, tuned, { t: 'script.ran', script: 'autoService', jobs: 2, at: [] }], 0);
    expect(line?.text).toBe(`Gave 2 worn racks a Quick tune: +${Math.round(BALANCE.tune.base * 100)}% compute for ${BALANCE.tune.ticks}h`);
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
