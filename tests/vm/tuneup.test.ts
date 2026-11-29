// The Tune-up program's view-model and its sweep (M95, DESIGN §27.8.3): the bad sectors come from a hash (the same
// holder and tick give the same sweep, and no RNG stream moves), a click saves one only while it shows ahead of
// the head, the score is the share saved, and the buttons carry the commands the core takes.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { apply, createGame, type Game } from '../../core/index';
import { touchLayout } from '../../core/ops/_rev';
import { canSave, headAt, holderBlocks, sweepBlocks, sweepPlan, sweepScore, tuneupVM } from '../../app/vm/tuneup';

const T = BALANCE.tune;

function withWornRack(): { g: Game; id: number } {
  const g = createGame(1);
  const w = g.world;
  w.era = 2;
  w.cash = 100_000;
  const id = w.nextId++;
  w.entities[id] = { id, kind: 'rack', x: 2, y: 2, slots: [{ id: w.nextId++, kind: 'basic', status: 'online', timer: 0, wear: BALANCE.wear.failFrom }, null, null, null] };
  touchLayout(w);
  return { g, id };
}

describe('the sweep', () => {
  it('places 3–6 bad sectors by a hash: the same holder and tick give the same sweep, and no stream moves', () => {
    const g = createGame(1);
    const rng = JSON.stringify(g.world.rng);
    const a = sweepPlan(7, 120, 32);
    expect(sweepPlan(7, 120, 32)).toEqual(a);
    expect(a.bad.length).toBeGreaterThanOrEqual(T.badMin);
    expect(a.bad.length).toBeLessThanOrEqual(T.badMax);
    expect(new Set(a.bad.map((b) => b.at)).size).toBe(a.bad.length);
    for (const b of a.bad) {
      expect(b.at).toBeGreaterThanOrEqual(0);
      expect(b.at).toBeLessThan(32);
      expect(b.shows).toBeLessThanOrEqual(b.at / 32);
    }
    expect(JSON.stringify(g.world.rng)).toBe(rng);
    expect(sweepPlan(7, 0, 0).bad).toEqual([]);
  });

  it('saves a bad sector only while it shows and the head has not reached it; the score is the share saved', () => {
    const plan = sweepPlan(3, 50, 40);
    const first = plan.bad[0];
    if (!first) throw new Error('no bad sector');
    const none = new Set<number>();
    expect(canSave(plan, first.at, first.shows, none)).toBe(true);
    // Before it shows, a click on it does nothing.
    if (first.shows > 0) expect(canSave(plan, first.at, first.shows - 0.01, none)).toBe(false);
    const after = (first.at + 1) / plan.blocks + 1e-9;
    expect(headAt(plan, after)).toBeGreaterThan(first.at);
    expect(canSave(plan, first.at, after, none)).toBe(false);
    const saved = new Set([first.at]);
    expect(canSave(plan, first.at, first.shows, saved)).toBe(false);
    expect(sweepScore(plan, saved)).toBeCloseTo(1 / plan.bad.length);
    expect(sweepScore(plan, new Set(plan.bad.map((b) => b.at)))).toBe(1);
    expect(sweepScore({ blocks: 4, bad: [] }, none)).toBe(0);
  });

  it('draws the map: worn blocks by wear, moved behind the head, bad ahead, saved and lost', () => {
    const { g, id } = withWornRack();
    const e = g.world.entities[id];
    if (!e) throw new Error('no rack');
    const base = holderBlocks(e);
    expect(base).toHaveLength((e.slots?.length ?? 0) * T.blocksPerServer);
    expect(base.filter((k) => k === 'worn')).toHaveLength(Math.round(BALANCE.wear.failFrom * T.blocksPerServer));
    expect(base.slice(T.blocksPerServer).every((k) => k === 'free')).toBe(true);
    const plan = sweepPlan(id, g.world.tick, base.length);
    const end = sweepBlocks(base, plan, 1, new Set());
    for (const b of plan.bad) expect(end[b.at]).toBe('lost');
    expect(end.filter((k) => k === 'moved').length).toBeGreaterThan(0);
  });
});

describe('the program', () => {
  it('lists All racks and each holder, and runs a Quick tune or a sweep through rack.tune', () => {
    const { g, id } = withWornRack();
    const all = tuneupVM(g, null);
    expect(all.selected).toBe('all');
    expect(all.holders[0]).toMatchObject({ id: 'all', worn: true });
    expect(all.holders[1]).toMatchObject({ id, worn: true });
    expect(all.quick.cmd).toEqual({ t: 'rack.tune', rack: 'all', score: 0 });
    const one = tuneupVM(g, id);
    expect(one.blocks?.length).toBeGreaterThan(0);
    expect(one.start?.off).toBe(false);
    expect(one.start?.cmd).toEqual({ t: 'rack.tune', rack: id, score: 0 });
    expect(apply(g, { t: 'rack.tune', rack: id, score: 1 }).ok).toBe(true);
    const done = tuneupVM(g, id);
    expect(done.status.bonus).toBe(`+${Math.round((T.base + T.extra) * 100)}% for ${T.ticks}h`);
    expect(done.start?.off).toBe(true);
    expect(done.holders[1]).toMatchObject({ worn: false });
  });
});
