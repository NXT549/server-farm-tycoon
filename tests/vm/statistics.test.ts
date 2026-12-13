// The Statistics window (DESIGN §27.4, decision RB-L7), made to fit 1280×720 in M109 (V23, decision UI2): Money and
// Company are one section, Automation is one line until a script is learned, and the next era is drawn first (the
// component's order; the view-model keeps it apart, as `objective`).
import { describe, expect, it } from 'vitest';
import { createGame, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { statisticsVM } from '../../app/vm/statistics';

const fresh = (): Game => createGame(3);

describe('Statistics', () => {
  it('has one Company section with the money in it, then clients, machines and automation', () => {
    const vm = statisticsVM(fresh());
    expect(vm.sections.map((s) => s.id)).toEqual(['company', 'clients', 'machines', 'automation']);
    expect(vm.sections[0]?.rows.map((r) => r.label)).toEqual(['Cash:', 'Income:', 'Era:', 'Reputation:']);
  });

  it('folds Automation to one line until a script is learned', () => {
    const g = fresh();
    const before = statisticsVM(g).sections.find((s) => s.id === 'automation');
    expect(before?.rows).toHaveLength(1);
    expect(before?.rows[0]).toMatchObject({ label: 'Scripts:', value: 'None yet' });
    g.world.automation.scripts.autoRepair = { level: 1, on: false, nextAt: 0, jobs: 0 };
    touchMods(g.world);
    expect(statisticsVM(g).sections.find((s) => s.id === 'automation')?.rows.map((r) => r.label)).toEqual(['Level:', 'Hands-off:', 'Fees:']);
  });

  it('adds the network once there is a site', () => {
    const g = fresh();
    g.world.sites.push({ id: 9000, location: 'nordic', modules: 1, health: 1, wattsPerCompute: 10, openedAt: 0 });
    touchMods(g.world);
    expect(statisticsVM(g).sections.at(-1)?.id).toBe('network');
  });
});
