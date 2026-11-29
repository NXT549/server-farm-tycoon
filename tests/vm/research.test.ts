// The Research program's view-model (M94, DESIGN §27.8.2). Every button carries the command it sends, so the
// tests apply them: what the program offers is what the core accepts.
import { describe, expect, it } from 'vitest';
import { BALANCE, FINANCE_IDS } from '../../content/index';
import { apply, createGame, tick, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { researchVM } from '../../app/vm/research';

const R = BALANCE.research;

function garage(): Game {
  const g = createGame(1);
  g.world.era = 2;
  g.world.cash = 100_000;
  touchMods(g.world);
  tick(g);
  return g;
}

describe('the Research program', () => {
  it('in the Basement: you alone, the board locked, the queue on its idle path', () => {
    const g = createGame(1);
    const vm = researchVM(g, { tab: 'hardware' });
    expect(vm.people).toHaveLength(1);
    expect(vm.people[0]).toMatchObject({ key: 'you', name: 'You', skill: R.youSkill, queue: 'hardware', fire: null });
    expect(vm.hire.locked).not.toBeNull();
    expect(vm.hire.candidates).toEqual([]);
    expect(vm.queue.items).toEqual([]);
    expect(vm.queue.idle).not.toBeNull();
    expect(vm.queue.add.length).toBeGreaterThan(0);
    expect(vm.finance.map((f) => f.id)).toEqual(R.queues.finance);
    expect(vm.finance).toHaveLength(FINANCE_IDS.length);
  });

  it('Add, Move up, Move down and Remove edit the list, and the core takes each', () => {
    const g = createGame(1);
    const first = researchVM(g, { tab: 'hardware' }).queue.add;
    const [a, b] = first;
    if (!a || !b) throw new Error('nothing to add');
    expect(apply(g, a.b.cmd).ok).toBe(true);
    expect(apply(g, researchVM(g, { tab: 'hardware' }).queue.add.find((x) => x.id === b.id)?.b.cmd ?? { t: 'research.boost' }).ok).toBe(true);
    let q = researchVM(g, { tab: 'hardware' }).queue;
    expect(q.items.map((i) => i.id)).toEqual([a.id, b.id]);
    expect(q.idle).toBeNull();
    expect(q.items[0]?.up).toBeNull();
    const down = q.items[0]?.down;
    if (!down) throw new Error('no Move down');
    expect(apply(g, down.cmd).ok).toBe(true);
    q = researchVM(g, { tab: 'hardware' }).queue;
    expect(q.items.map((i) => i.id)).toEqual([b.id, a.id]);
    const remove = q.items[0]?.remove;
    if (!remove) throw new Error('no Remove');
    expect(apply(g, remove.cmd).ok).toBe(true);
    expect(researchVM(g, { tab: 'hardware' }).queue.items.map((i) => i.id)).toEqual([a.id]);
  });

  it('moves you between queues with the chips, the active one being yours', () => {
    const g = createGame(1);
    const you = researchVM(g, { tab: 'hardware' }).people[0];
    const finance = you?.move.find((m) => m.cmd.t === 'staff.assign' && m.cmd.queue === 'finance');
    expect(you?.move.find((m) => m.active)?.label).toBe('Hardware');
    if (!finance) throw new Error('no Finance chip');
    expect(apply(g, finance.cmd).ok).toBe(true);
    expect(researchVM(g, { tab: 'finance' }).people[0]?.queue).toBe('finance');
  });

  it('hires from the board in the Garage, and shows the new hire with a Let go button', () => {
    const g = garage();
    const vm = researchVM(g, { tab: 'hardware' });
    expect(vm.hire.locked).toBeNull();
    expect(vm.hire.candidates).toHaveLength(R.candidates);
    const pick = vm.hire.candidates[0];
    if (!pick) throw new Error('no candidate');
    expect(pick.hire.off).toBe(false);
    expect(apply(g, pick.hire.cmd).ok).toBe(true);
    const after = researchVM(g, { tab: 'hardware' });
    expect(after.people).toHaveLength(2);
    expect(after.people[1]?.name).toBe(pick.name);
    expect(after.people[1]?.fire?.confirm).toBe(`fire:${pick.id}`);
    // The cap is one in the Garage: the next hire says why not.
    const next = after.hire.candidates[0];
    expect(next?.hire.off).toBe(true);
    expect(after.summary).toContain('You and 1 staff');
  });

  it('the all-nighter: ready, then on, then resting', () => {
    const g = createGame(1);
    const vm = researchVM(g, { tab: 'hardware' });
    expect(vm.boost.b.off).toBe(false);
    expect(vm.boost.status).toContain('Ready');
    expect(apply(g, vm.boost.b.cmd).ok).toBe(true);
    const on = researchVM(g, { tab: 'hardware' });
    expect(on.boost.on).toBe(true);
    expect(on.boost.b.off).toBe(true);
    for (let i = 0; i < R.boost.ticks; i++) tick(g);
    const resting = researchVM(g, { tab: 'hardware' });
    expect(resting.boost.on).toBe(false);
    expect(resting.boost.status).toContain('resting');
  });
});
