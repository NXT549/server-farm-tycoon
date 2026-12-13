// Rebuild step 8.7: the Stats history sampler (one sample per tick, the event log) and the Stats view-model.
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_IDS, BALANCE, RETIRED_ACHIEVEMENTS } from '../../content/index';
import { createGame, runTicks, tick, type GameEvent } from '../../core/index';
import { createStore } from '../../app/store';
import { attachHistory } from '../../app/ui/shell';
import { createView } from '../../app/view/state';
import { eventText } from '../../app/text/en';
import { emptyHistory, recordTick, resetHistory } from '../../app/view/history';
import { CHART_H, CHART_W, chartPoints, statsVM } from '../../app/vm/stats';

const LEN = BALANCE.ui.historyTicks;

describe('the history sampler', () => {
  it('takes one sample per tick and keeps the last historyTicks', () => {
    const g = createGame(5);
    const h = emptyHistory();
    for (let i = 0; i < LEN + 5; i++) recordTick(h, g, tick(g));
    for (const list of [h.contracts, h.draw, h.capacity, h.hottest, h.grid, h.solar]) expect(list).toHaveLength(LEN);
    expect(h.draw[LEN - 1]).toBe(g.world.power.draw);
    expect(h.hottest.every((t) => t >= BALANCE.heat.ambient)).toBe(true);
    resetHistory(h);
    expect(h.draw).toEqual([]);
  });

  it('logs random-event and DDoS lines with the tick they happened in, and nothing else', () => {
    const g = createGame(5);
    const h = emptyHistory();
    runTicks(g, 3);
    const heat: GameEvent = { t: 'event.heatwave', mult: 2, ticks: 6 };
    const other: GameEvent = { t: 'era', era: 2 };
    recordTick(h, g, [heat, other]);
    expect(h.log).toEqual([{ tick: g.world.tick - 1, text: eventText(heat)?.text }]);
  });

  it('keeps the log to logSize lines', () => {
    const g = createGame(5);
    const h = emptyHistory();
    const flicker: GameEvent = { t: 'event.flicker', absorbed: true };
    for (let i = 0; i < BALANCE.events.logSize + 3; i++) recordTick(h, g, [flicker]);
    expect(h.log).toHaveLength(BALANCE.events.logSize);
  });

  it('starts fresh when a new company replaces the world inside the same Game', () => {
    const store = createStore(createGame(5));
    const view = createView();
    const off = attachHistory(store, view);
    store.advance(5);
    expect(view.history.draw).toHaveLength(5);
    expect(store.dispatch({ t: 'company.abandon', seed: 9 })).toBeNull();
    store.advance(1);
    off();
    for (const list of [view.history.contracts, view.history.draw, view.history.hottest]) expect(list).toHaveLength(1);
  });

  it('is fed every tick of a 4-tick batch through the store', () => {
    const store = createStore(createGame(5));
    const seen: number[] = [];
    const off = store.onTick((g) => seen.push(g.world.tick));
    store.advance(4);
    off();
    store.advance(2);
    expect(seen).toEqual([1, 2, 3, 4]);
  });
});

describe('chartPoints', () => {
  it('puts the newest value at the right edge and scales into the box', () => {
    const pts = chartPoints([0, 10], 10, 2).split(' ');
    expect(pts).toEqual([`0.0,${(CHART_H - 1).toFixed(1)}`, `${CHART_W.toFixed(1)},1.0`]);
  });
});

describe('the Stats view', () => {
  it('waits for two samples before drawing charts', () => {
    const g = createGame(5);
    const h = emptyHistory();
    expect(statsVM(g, h).charts).toBeNull();
    recordTick(h, g, tick(g));
    expect(statsVM(g, h).charts).toBeNull();
    recordTick(h, g, tick(g));
    const ch = statsVM(g, h).charts;
    expect(ch?.title).toBe(`The last ${LEN / BALANCE.time.ticksPerDay} days`);
    expect(ch?.power.draw.split(' ')).toHaveLength(2);
  });

  it('shows the head tiles, the log newest first, and every achievement still to earn', () => {
    const g = createGame(5);
    g.profile.achievements = [ACHIEVEMENT_IDS[0]];
    const h = emptyHistory();
    h.log = [{ tick: 1, text: 'first' }, { tick: 30, text: 'second' }];
    const vm = statsVM(g, h);
    expect(vm.tiles.map((t) => t.label)).toEqual(['Rep', 'Clients', 'Uptime', '◆ Points']);
    // Your friend's MMO is signed from the start, so a new company has one client.
    expect(vm.tiles[1]?.value).toBe('1');
    expect(vm.log.map((l) => l.text)).toEqual(['second', 'first']);
    expect(vm.log[0]?.when).toMatch(/^D\d/);
    expect(vm.achievements).toMatchObject({ got: 1, total: ACHIEVEMENT_IDS.length - RETIRED_ACHIEVEMENTS.length });
    expect(vm.achievements.items.filter((a) => a.done)).toHaveLength(1);
    // The studio's retired achievements are not offered to a new profile (V22).
    expect(vm.achievements.items.some((a) => a.goal.includes('(retired)'))).toBe(false);
  });

  it("keeps a retired achievement on the list of a profile that earned it, and counts it", () => {
    const g = createGame(5);
    const old = RETIRED_ACHIEVEMENTS[0];
    if (!old) throw new Error('no retired achievement');
    g.profile.achievements = [old];
    const vm = statsVM(g, emptyHistory());
    expect(vm.achievements).toMatchObject({ got: 1, total: ACHIEVEMENT_IDS.length - RETIRED_ACHIEVEMENTS.length + 1 });
    expect(vm.achievements.items.filter((a) => a.done).map((a) => a.goal)).toEqual([expect.stringContaining('(retired)')]);
  });

  it('shows the defence card only from the era attacks start in', () => {
    const g = createGame(5);
    expect(statsVM(g, emptyHistory()).defence).toBeNull();
    g.world.era = BALANCE.ddos.fromTier;
    const d = statsVM(g, emptyHistory()).defence;
    expect(d?.kv.map((x) => x.k)).toEqual(['Firewalls', 'Filtering', 'Typical attack', 'Record']);
    expect(d?.status).toBeNull();
  });
});
