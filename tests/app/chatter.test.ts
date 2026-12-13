// The living Log and the Timeline (M97, DESIGN §27.8.5). Chatter is a view of the state: the same game and hour
// give the same line (a hash of the seed and the hour, never Math.random), it speaks at most every chatterEvery
// hours and not every time, and only about what is there. The Timeline notes milestones as they happen, never a
// loaded game's past.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { createGame, snapshot, type Game } from '../../core/index';
import { touchLayout, touchMods } from '../../core/ops/_rev';
import { chatterAt } from '../../app/view/chatter';
import { SCRIPT_ICON } from '../../app/icons/maps';
import { CHATTER } from '../../app/text/chatter';
import { SCRIPT_TEXT } from '../../app/text/labels';
import { emptyHistory, recordTick } from '../../app/view/history';
import { speakerOf } from '../../app/view/log';
import { recordsVM, timelineVM } from '../../app/vm/stats';
import { runProfile } from '../../tools/bot/play';

const U = BALANCE.ui;

/** A bot game at day 120: games, contracts, staff and sites to talk about. */
function busy(): Game {
  let at: Game | null = null;
  runProfile(2, { days: 121, runs: 1, rebirthAt: Infinity, location: 'hometown', loans: false, noEnergy: false, watch: { tick(g) { if (g.world.tick === 120 * BALANCE.time.ticksPerDay) at = snapshot(g); } } });
  if (!at) throw new Error('the bot never reached day 120');
  return at;
}

describe('the living Log', () => {
  it('says the same thing for the same game and hour, and only on its hours', () => {
    const g = busy();
    const lines: string[] = [];
    let spoke = 0;
    for (let t = 1; t <= U.chatterEvery * 60; t++) {
      const a = chatterAt(g, t);
      const b = chatterAt(g, t);
      expect(a?.text).toBe(b?.text);
      expect(a?.who).toBe(b?.who);
      if (t % U.chatterEvery !== 0) expect(a).toBeNull();
      if (a) {
        spoke += 1;
        lines.push(`${speakerOf(a)} ${a.text}`);
        expect(a.source === 'people' || a.source === 'script').toBe(true);
        expect(a.text).not.toMatch(/\{\w+\}/);
        expect(a.who?.length).toBeGreaterThan(0);
      }
    }
    // Not every hour it could: one time in chatterOdds, more or less.
    expect(spoke).toBeGreaterThan(0);
    expect(spoke).toBeLessThan(60);
    expect(new Set(lines).size).toBeGreaterThan(1);
  });

  it('has nothing to say about an empty Basement', () => {
    const g = createGame(1);
    for (let t = 1; t <= U.chatterEvery * 20; t++) expect(chatterAt(g, t)).toBeNull();
  });

  // V22 (M107): a running script now and then says it had nothing to do, as a script, so the Scripts box hides it.
  it('lets a running script speak, as a script', () => {
    const g = createGame(1);
    g.world.automation.scripts.autoRepair = { level: 1, on: true, nextAt: 0, jobs: 0 };
    touchMods(g.world);
    let line = null;
    for (let t = 1; t <= U.chatterEvery * 200 && !line; t++) line = chatterAt(g, t);
    expect(line).toMatchObject({ source: 'script', who: SCRIPT_TEXT.autoRepair.name, icon: SCRIPT_ICON.autoRepair });
    expect(CHATTER.script[0]).toContain(line?.text);
    expect(line?.script).toBeUndefined(); // not a run: the History tab lists runs only
  });
});

describe('the Timeline', () => {
  it("notes a first server and an era move as they happen, not what a loaded game already had", () => {
    const g = createGame(1);
    const h = emptyHistory();
    recordTick(h, g, []);
    expect(h.timeline).toEqual([]);
    const id = g.world.nextId++;
    g.world.entities[id] = { id, kind: 'shelf', x: 1, y: 1, slots: [{ id: g.world.nextId++, kind: 'tower', status: 'online', timer: 0, wear: 0 }, null, null] };
    touchLayout(g.world);
    g.world.tick += 1;
    recordTick(h, g, []);
    g.world.era = 2;
    touchMods(g.world);
    g.world.tick += 1;
    recordTick(h, g, []);
    expect(h.timeline.map((m) => m.text)).toEqual(['Your first server comes online', 'Moved into Era 2 · Garage']);
    expect(timelineVM(h)[0]?.text).toBe('Moved into Era 2 · Garage');
    // A game opened mid-way: its first sample notes what is already true, and nothing is news.
    const loaded = emptyHistory();
    recordTick(loaded, g, []);
    recordTick(loaded, g, []);
    expect(loaded.timeline).toEqual([]);
  });

  it('counts a server bought while a new game is still paused', () => {
    const g = createGame(1);
    const id = g.world.nextId++;
    g.world.entities[id] = { id, kind: 'shelf', x: 1, y: 1, slots: [{ id: g.world.nextId++, kind: 'tower', status: 'online', timer: 0, wear: 0 }, null, null] };
    touchLayout(g.world);
    g.world.tick = 1;
    const h = emptyHistory();
    recordTick(h, g, []);
    expect(h.timeline.map((m) => m.text)).toEqual(['Your first server comes online']);
  });

  it('lists the records', () => {
    const r = recordsVM(busy());
    expect(r.map((x) => x.label)).toContain('Peak load');
    expect(r.find((x) => x.label === 'Companies founded')?.value).toBe('1');
  });
});
