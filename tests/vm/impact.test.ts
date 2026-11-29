// The Upgrade Impact box (DESIGN §27.8.1, G1): what a part or a server would change, worked out before you pay.
// Each prediction is checked by doing it: apply the command, then measure the rack with the core's own queries.
import { describe, expect, it } from 'vitest';
import { BALANCE, PART_SLOTS, type PartSlot } from '../../content/index';
import { apply, createGame, derive, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { rackCompute } from '../../core/queries/contracts';
import { serverWatts } from '../../core/queries/power';
import { buildAfter, buildTier, className, clientRate, impactVM } from '../../app/vm/impact';

function rich(): Game {
  const g = createGame(9);
  g.world.debug.unlockAll = true;
  g.world.cash = 1_000_000;
  touchMods(g.world);
  return g;
}

function rackWithServers(g: Game, n: number): number {
  expect(apply(g, { t: 'place', kind: 'rack', x: 2, y: 2 }).ok).toBe(true);
  const id = Object.values(g.world.entities).find((e) => e.kind === 'rack')?.id ?? -1;
  for (let i = 0; i < n; i++) expect(apply(g, { t: 'server.add', rack: id, kind: 'basic' }).ok).toBe(true);
  return id;
}

const measured = (g: Game, id: number): { compute: number; watts: number } => {
  const e = g.world.entities[id];
  if (!e) throw new Error('no rack');
  const m = derive(g).mods;
  const watts = (e.slots ?? []).reduce((a, s) => a + (s && s.status === 'online' ? serverWatts(s, e, m) : 0), 0);
  return { compute: rackCompute(e, m), watts };
};

describe('build classes', () => {
  it('sums the part tiers and names the class', () => {
    expect(buildTier({ cpu: 'standard', mem: 'standard', accel: 'none', psu: 'standard' })).toBe(4);
    expect(className(4)).toBe('Standard');
    expect(className(12)).toBe('Enterprise');
    expect(buildTier({ cpu: 'manyCore', mem: 'highMem', accel: 'gpu', psu: 'titanium' })).toBe(
      BALANCE.parts.cpu.manyCore.tier + BALANCE.parts.mem.highMem.tier + BALANCE.parts.accel.gpu.tier + BALANCE.parts.psu.titanium.tier,
    );
  });
});

describe('the Upgrade Impact box', () => {
  it('predicts what every part does to the rack, and the rack does exactly that once it is fitted', () => {
    for (const slot of PART_SLOTS) {
      for (const id of Object.keys(BALANCE.parts[slot])) {
        const g = rich();
        const rack = rackWithServers(g, 2);
        const vm = impactVM(g, rack, { k: 'part', slot: slot as PartSlot, id });
        expect(vm, `${slot}/${id}`).not.toBeNull();
        const e = g.world.entities[rack];
        if (!e) throw new Error('no rack');
        const next = buildAfter(e, { k: 'part', slot: slot as PartSlot, id });
        const r = apply(g, { t: 'rack.build', rack, build: next });
        if (!r.ok) continue; // a part this company can't fit yet: nothing to check
        // A refit reboots the rack. Measure at the same tick, as if it were back: letting the clock run would let a
        // random event change the multipliers the box read, and the box predicts for things as they are now.
        for (const s of g.world.entities[rack]?.slots ?? []) if (s) s.status = 'online';
        const after = measured(g, rack);
        expect(after.compute, `${slot}/${id} compute`).toBeCloseTo(vm?.numbers.compute[1] ?? NaN, 6);
        expect(after.watts, `${slot}/${id} watts`).toBe(vm?.numbers.watts[1]);
        expect(vm?.cls.tier).toBe(buildTier(next));
      }
    }
  });

  it('predicts one more server: its compute and watts on top of what runs now', () => {
    const g = rich();
    const rack = rackWithServers(g, 1);
    const before = measured(g, rack);
    const vm = impactVM(g, rack, { k: 'server', kind: 'basic' });
    expect(vm?.numbers.compute[0]).toBeCloseTo(before.compute, 6);
    expect(apply(g, { t: 'server.add', rack, kind: 'basic' }).ok).toBe(true);
    const after = measured(g, rack);
    expect(after.compute).toBeCloseTo(vm?.numbers.compute[1] ?? NaN, 6);
    expect(after.watts).toBe(vm?.numbers.watts[1]);
    expect(vm?.lines.find((l) => l.label === 'Compute')?.dir).toBe('up');
  });

  it('says what a gig rack earns at what clients pay now', () => {
    const g = rich();
    const rack = rackWithServers(g, 1);
    const vm = impactVM(g, rack, { k: 'server', kind: 'basic' });
    const rate = clientRate(g);
    expect(rate).toBeGreaterThan(0);
    const dc = (vm?.numbers.compute[1] ?? 0) - (vm?.numbers.compute[0] ?? 0);
    expect(vm?.lines.find((l) => l.label === 'Clients pay')?.value).toContain((dc * rate).toFixed(2));
  });

  it('speaks in build speed for a dev rack, and in players for a live one', () => {
    const g = rich();
    const rack = rackWithServers(g, 2);
    const project = g.world.studio.projects[0];
    if (!project) throw new Error('no MMO project');
    expect(apply(g, { t: 'cluster.task', rack, task: { kind: 'dev', id: project.id } }).ok).toBe(true);
    const dev = impactVM(g, rack, { k: 'server', kind: 'basic' });
    expect(dev?.role).toBe(`Building ${project.title}`);
    expect(dev?.lines.map((l) => l.label)).toContain('Build speed');
    project.work = project.need;
    expect(apply(g, { t: 'project.release', project: project.id }).ok).toBe(true);
    const live = impactVM(g, rack, { k: 'server', kind: 'basic' });
    expect(live?.role).toMatch(/^Hosting /);
    expect(live?.lines.map((l) => l.label)).toEqual(expect.arrayContaining(['Players', 'Worth up to']));
  });

  it('is null for something that holds no servers', () => {
    const g = rich();
    expect(apply(g, { t: 'place', kind: 'boxFan', x: 4, y: 4 }).ok).toBe(true);
    const fan = Object.values(g.world.entities).find((e) => e.kind === 'boxFan')?.id ?? -1;
    expect(impactVM(g, fan, { k: 'server', kind: 'basic' })).toBeNull();
  });
});
