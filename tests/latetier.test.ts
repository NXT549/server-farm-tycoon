// M11: Substation, Chiller and Blade Server (DESIGN §13.9, §13.11).
import { describe, expect, it } from 'vitest';
import { addServer, placeEntity } from '../src/actions';
import { BALANCE } from '../src/balance';
import { allocate } from '../src/sim/contracts';
import { coolingGrid, heatGrid } from '../src/sim/heat';
import { availability } from '../src/sim/progression';
import { capacityOf } from '../src/sim/power';
import { tick } from '../src/sim/tick';
import { stateWith } from './helpers';

const E = BALANCE.entities;
const L = BALANCE.tech;

describe('Substation', () => {
  it('adds its capacity on top of mains', () => {
    const s = stateWith({ entities: [{ kind: 'substation', x: 0, y: 0 }] });
    expect(capacityOf(s)).toBe(BALANCE.progression.eras[0].mainsW + E.substation.capacityW);
  });
});

describe('Chiller', () => {
  it('cools a 7×7 square (radius 3)', () => {
    const s = stateWith({ entities: [{ kind: 'chiller', x: 4, y: 3 }] });
    s.roomCols = 12;
    s.temps = new Array(12 * s.roomRows).fill(BALANCE.heat.ambient);
    const grid = coolingGrid(s);
    const r = E.chiller.radius;
    for (let y = 0; y < s.roomRows; y++) {
      for (let x = 0; x < s.roomCols; x++) {
        const inside = Math.abs(x - 4) <= r && Math.abs(y - 3) <= r;
        expect(grid[y * s.roomCols + x], `(${x}, ${y})`).toBe(inside ? E.chiller.cooling : 0);
      }
    }
  });

  it('is clipped by the walls in a corner', () => {
    const s = stateWith({ entities: [{ kind: 'chiller', x: 0, y: 0 }] });
    const covered = coolingGrid(s).filter((c) => c > 0).length;
    const r = E.chiller.radius;
    expect(covered).toBe((r + 1) * Math.min(r + 1, s.roomRows));
  });

  it('draws its watts as cooling (never trips)', () => {
    const s = stateWith({ entities: [{ kind: 'chiller', x: 0, y: 0 }] });
    expect(tick(s).state.power.draw).toBe(E.chiller.watts);
  });
});

describe('Blade Server', () => {
  it('has the Blade stats: compute, watts and heat', () => {
    const s = stateWith({ racks: [{ x: 2, y: 2, servers: ['blade'] }] });
    s.entities.push({ id: s.nextId++, kind: 'substation', x: 0, y: 0 });
    const next = tick(s).state;
    expect(allocate(next).available).toBe(BALANCE.servers.blade.compute);
    expect(next.power.draw).toBe(BALANCE.servers.blade.watts);
    expect(heatGrid(next)[2 * next.roomCols + 2]).toBe(BALANCE.servers.blade.heat);
  });
});

describe('late-era tech (decision U3, v2.0 RT1)', () => {
  it('are era-gated, then tech-gated, then open', () => {
    for (const kind of ['substation', 'chiller', 'blade'] as const) {
      const tier = L[kind].era;
      expect(availability(stateWith({ tier: (tier - 1) as 1 }), kind)).toEqual({ ok: false, reason: 'era', tier });
      expect(availability(stateWith({ tier: tier as 4 }), kind)).toEqual({ ok: false, reason: 'tech', tech: kind });
      expect(availability(stateWith({ tier: tier as 4, tech: [kind] }), kind)).toEqual({ ok: true });
    }
  });

  it('placement and racking follow the tech', () => {
    const s = stateWith({ tier: 5, cash: 1e6, racks: [{ x: 0, y: 0 }] });
    expect(placeEntity(s, 'chiller', 3, 3).ok).toBe(false);
    expect(addServer(s, s.entities[0]!.id, 'blade').ok).toBe(false);
    const licensed = stateWith({ tier: 5, cash: 1e6, tech: ['chiller', 'blade', 'substation'], racks: [{ x: 0, y: 0 }] });
    expect(placeEntity(licensed, 'chiller', 3, 3).ok).toBe(true);
    expect(placeEntity(licensed, 'substation', 4, 4).ok).toBe(true);
    expect(addServer(licensed, licensed.entities[0]!.id, 'blade').ok).toBe(true);
  });
});

describe('power tripping with mixed server kinds (spec §6.1)', () => {
  it('still trips newest first, whatever the kind', () => {
    // Mains alone: a Blade can't fit, so it (and anything newer) trips; older Basics stay up. In the
    // Garage: the Basement blows its fuse instead (v2.0, DESIGN §25.4).
    const s = stateWith({ tier: 2, racks: [{ x: 0, y: 0, servers: ['basic', 'blade', 'basic'] }] });
    const slots = tick(s).state.entities[0]!.slots!;
    const fitsAfterBasics = 2 * BALANCE.servers.basic.watts + BALANCE.servers.blade.watts <= BALANCE.progression.eras[1].mainsW;
    expect(fitsAfterBasics).toBe(false);
    expect(slots[0]!.status).toBe('online');
    expect(slots[1]!.status).toBe('tripped');
    // The newest Basic tripped first but recovers at once because it fits on its own (lowest id first
    // that fits; decision P1), so it's restarting rather than tripped.
    expect(slots[2]!.status).toBe('restarting');
  });
});
