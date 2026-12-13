// Heat, failures and wear by themselves (spec §6.2–6.3; decisions H1, H2, W1). These state the rules
// (parity with the legacy steps was tests/parity until Decision 1, M93; the golden traces guard them now).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { derive, hashState, snapshot } from '../../core/index';
import { heatHeadroom, tempAt } from '../../core/queries/heat';
import { wearFailChance, wearRate } from '../../core/queries/wear';
import { failures } from '../../core/systems/failures';
import { heat } from '../../core/systems/heat';
import { ctxFor, gameWith } from './helpers';

const H = BALANCE.heat;
const W = BALANCE.wear;
const GARAGE = 2;
const SETTLE_TICKS = 200;
const full = ['basic', 'basic', 'basic', 'basic'] as const;

describe('heat', () => {
  it('an empty room stays at ambient', () => {
    const g = gameWith();
    for (let i = 0; i < SETTLE_TICKS; i++) heat.step(g, ctxFor(g));
    for (const t of g.world.room.temps) expect(t).toBeCloseTo(H.ambient, 10);
  });

  it('a working rack heats its tile most, its neighbours less, and cooling in reach brings it down', () => {
    const g = gameWith({ era: GARAGE, holders: [{ x: 3, y: 3, servers: [...full] }] });
    for (let i = 0; i < SETTLE_TICKS; i++) heat.step(g, ctxFor(g));
    const rack = { x: 3, y: 3 };
    const hot = tempAt(g.world, rack);
    expect(hot).toBeGreaterThan(tempAt(g.world, { x: 4, y: 3 }));
    expect(tempAt(g.world, { x: 4, y: 3 })).toBeGreaterThan(tempAt(g.world, { x: 8, y: 3 }));
    expect(tempAt(g.world, { x: 8, y: 3 })).toBeGreaterThanOrEqual(H.ambient);

    const cooled = gameWith({ era: GARAGE, holders: [{ x: 3, y: 3, servers: [...full] }], entities: [{ kind: 'fanWall', x: 4, y: 3 }] });
    for (let i = 0; i < SETTLE_TICKS; i++) heat.step(cooled, ctxFor(cooled));
    expect(tempAt(cooled.world, rack)).toBeLessThan(hot);
  });

  it('counts online server-hours on tiles above the warning line, and warns about a critical rack at most every toastEvery ticks', () => {
    const g = gameWith({ era: GARAGE, holders: [{ x: 0, y: 0, servers: ['basic', 'basic', ['basic', 'tripped']] }] });
    g.world.room.temps.fill(H.crit + 20);
    const ctx = ctxFor(g);
    heat.step(g, ctx);
    expect(g.world.progress.exp.hotHours).toBe(2);
    const rack = derive(g).holders[0];
    expect(ctx.events).toEqual([{ t: 'heat.critical', rack: rack?.id, x: 0, y: 0 }]);
    g.world.tick += H.toastEvery - 1;
    const soon = ctxFor(g);
    heat.step(g, soon);
    expect(soon.events).toEqual([]);
    g.world.tick += 1;
    const later = ctxFor(g);
    heat.step(g, later);
    expect(later.events).toHaveLength(1);
  });
});

describe('heat headroom (M108, decision B21)', () => {
  it('is the cooling in reach, less the heat made on the tile, plus what the air takes up to the critical line', () => {
    const air = (H.crit - H.ambient) / H.mult;
    const bare = gameWith({ era: GARAGE, holders: [{ x: 3, y: 3, servers: ['basic', 'basic'] }] });
    const heatOf = 2 * BALANCE.servers.basic.heat;
    expect(heatHeadroom(bare, { x: 3, y: 3 })).toBeCloseTo(air - heatOf, 10);
    // A CRAC two tiles away reaches it; one three tiles away does not.
    const cooled = gameWith({ era: GARAGE, holders: [{ x: 3, y: 3, servers: ['basic', 'basic'] }], entities: [{ kind: 'crac', x: 5, y: 3 }, { kind: 'crac', x: 6, y: 3 }] });
    const crac = BALANCE.entities.crac.cooling * derive(cooled).mods.coolingMult;
    expect(heatHeadroom(cooled, { x: 3, y: 3 })).toBeCloseTo(air - heatOf + crac, 10);
    // Servers that are off make no heat.
    const off = gameWith({ era: GARAGE, holders: [{ x: 3, y: 3, servers: ['basic', ['basic', 'tripped']] }] });
    expect(heatHeadroom(off, { x: 3, y: 3 })).toBeCloseTo(air - BALANCE.servers.basic.heat, 10);
  });
});

describe('failures and wear', () => {
  it('rolls heat failures on the main stream only above critical, and the same seed fails the same servers', () => {
    const build = () => gameWith({ seed: 11, era: GARAGE, holders: Array.from({ length: 10 }, (_, i) => ({ x: i, y: 0, servers: [...full] })) });
    const cool = build();
    const mainBefore = [...cool.world.rng.main.s];
    failures.step(cool, ctxFor(cool));
    expect(cool.world.rng.main.s).toEqual(mainBefore);

    const run = () => {
      const g = build();
      g.world.room.temps.fill(H.crit + 1);
      const events = [];
      for (let i = 0; i < 40; i++) {
        const ctx = ctxFor(g);
        failures.step(g, ctx);
        events.push(...ctx.events);
      }
      return { g, events };
    };
    const a = run();
    const b = run();
    const failed = a.events.filter((e) => e.t === 'server.failed' && e.cause === 'heat');
    expect(failed.length).toBeGreaterThan(0);
    expect(hashState(a.g)).toBe(hashState(b.g));
    expect(a.g.world.rng.main.s).not.toEqual(mainBefore);
  });

  it('ages online servers by the rate for their tile, towers faster, and never past 1', () => {
    const g = gameWith({ holders: [{ kind: 'shelf', x: 0, y: 0, servers: ['tower', ['tower', 'tripped']] }] });
    const shelf = derive(g).holders[0];
    if (!shelf?.slots) throw new Error('no shelf');
    failures.step(g, ctxFor(g));
    expect(shelf.slots[0]?.wear).toBeCloseTo(wearRate(H.ambient) * (W.serverMult.tower ?? 1), 12);
    expect(shelf.slots[1]?.wear).toBe(0);
    expect(wearRate(H.crit + 1)).toBe(wearRate(H.ambient) * W.critMult);
    expect(wearRate(H.warn + 1)).toBe(wearRate(H.ambient) * W.hotMult);
    expect(wearRate(H.ambient, 2)).toBe(wearRate(H.ambient) * 2); // the Course's wear (V22, DESIGN §28.5.1)
    const server = shelf.slots[0];
    if (server) server.wear = 1;
    const copy = snapshot(g);
    failures.step(copy, ctxFor(copy));
    expect(derive(copy).servers[0]?.server.wear).toBe(1);
  });

  it('a server crossing the wear line is announced once; worn failures roll on the wear stream', () => {
    const g = gameWith({ era: GARAGE, holders: [{ x: 0, y: 0, servers: ['basic'] }] });
    const server = derive(g).servers[0]?.server;
    if (!server) throw new Error('no server');
    server.wear = W.failFrom - 1e-9;
    const mainBefore = [...g.world.rng.main.s];
    const wearBefore = [...g.world.rng.wear.s];
    const ctx = ctxFor(g);
    failures.step(g, ctx);
    const rack = derive(g).holders[0]?.id;
    expect(ctx.events.filter((e) => e.t !== 'server.failed')).toEqual([{ t: 'server.worn', rack }, { t: 'wear.warning', count: 1 }]);
    expect(g.world.rng.main.s).toEqual(mainBefore);
    expect(g.world.rng.wear.s).not.toEqual(wearBefore);
    expect(wearFailChance(W.failFrom - 0.01)).toBe(0);
    expect(wearFailChance(1)).toBe(W.failMax);
  });
});
