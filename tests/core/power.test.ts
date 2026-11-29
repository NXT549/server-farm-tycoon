// The power system by itself (spec §6.1; decisions P1, P2, BS1, AU2, TE2). These state the rules
// (parity with the legacy stepPower was tests/parity until Decision 1, M93; the golden traces guard it now).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { eraDef } from '../../core/index';
import { capacityOf, drawOf, pue } from '../../core/queries/power';
import { power } from '../../core/systems/power';
import { ctxFor, gameWith, statuses, type HolderSpec, type ServerSpec } from './helpers';

const W = BALANCE.servers.basic.watts;
const TOWER_W = BALANCE.servers.tower.watts;
const GARAGE = 2;
const MAINS = eraDef(GARAGE).mainsW;
const HOUSE = BALANCE.progression.eras[0].mainsW;
/** Basic servers that fit on the Garage's mains alone. */
const FIT = Math.floor(MAINS / W);
const PER_RACK = 4;
const PER_SHELF = 3;

/** `online` online then `tripped` tripped basic servers in racks along row 0 (online first, so lower ids). */
function racks(online: number, tripped = 0): HolderSpec[] {
  const list: ServerSpec[] = [...Array.from({ length: online }, (): ServerSpec => 'basic'), ...Array.from({ length: tripped }, (): ServerSpec => ['basic', 'tripped'])];
  const out: HolderSpec[] = [];
  for (let i = 0; i < list.length; i += PER_RACK) out.push({ x: i / PER_RACK, y: 0, servers: list.slice(i, i + PER_RACK) });
  return out;
}

describe('draw and capacity', () => {
  it('capacity is the mains plus PDUs; tripped and failed servers draw nothing, restarting ones reserve theirs', () => {
    const g = gameWith({
      era: GARAGE,
      holders: [{ x: 0, y: 0, servers: ['basic', ['basic', 'tripped'], ['basic', 'failed'], ['pro', 'restarting']] }],
      entities: [{ kind: 'pdu', x: 1, y: 0 }, { kind: 'fanWall', x: 2, y: 0 }, { kind: 'ups', x: 3, y: 0 }],
    });
    expect(capacityOf(g)).toBe(MAINS + BALANCE.entities.pdu.capacityW);
    const servers = W + BALANCE.servers.pro.watts;
    const total = servers + BALANCE.entities.fanWall.watts + BALANCE.entities.ups.watts;
    expect(drawOf(g)).toBe(total);
    expect(pue(g)).toBe(total / servers);
    expect(pue(gameWith({ era: GARAGE }))).toBeNull();
  });
});

describe('overload from the Garage on', () => {
  it('trips servers newest first until the draw fits, never cooling, and says so once', () => {
    const n = FIT + 2;
    const g = gameWith({ era: GARAGE, holders: racks(n), entities: [{ kind: 'fanWall', x: 9, y: 5 }] });
    const fan = BALANCE.entities.fanWall.watts;
    let trips = 0;
    while (n * W + fan - trips * W > MAINS) trips++;
    const ctx = ctxFor(g);
    power.step(g, ctx);
    const ids = Object.keys(statuses(g)).map(Number).sort((a, b) => a - b);
    const trippedIds = ids.filter((id) => statuses(g)[id] === 'tripped');
    expect(trippedIds).toEqual(ids.slice(ids.length - trips));
    expect(g.world.power).toMatchObject({ overloaded: true, draw: n * W + fan - trips * W, capacity: MAINS, fuseTicks: 0 });
    expect(ctx.events).toEqual([{ t: 'power.overload' }]);

    // Within the throttle window the same overload is not announced again.
    g.world.tick += 1;
    for (const p of Object.values(g.world.entities)) for (const s of p.slots ?? []) if (s) s.status = 'online';
    const again = ctxFor(g);
    power.step(g, again);
    expect(again.events).toEqual([]);
    g.world.tick += BALANCE.power.overloadToastEvery;
    for (const p of Object.values(g.world.entities)) for (const s of p.slots ?? []) if (s) s.status = 'online';
    const later = ctxFor(g);
    power.step(g, later);
    expect(later.events).toEqual([{ t: 'power.overload' }]);
  });

  it('restarts tripped servers lowest id first, each reserving its watts', () => {
    const online = FIT - 2;
    const g = gameWith({ era: GARAGE, holders: racks(online, PER_RACK) });
    const ctx = ctxFor(g);
    power.step(g, ctx);
    const tripped = Object.entries(statuses(g)).filter(([, s]) => s !== 'online').map(([id, s]) => [Number(id), s] as const).sort((a, b) => a[0] - b[0]);
    // Two fit; the lowest two ids get them, the rest stay tripped.
    expect(tripped.map(([, s]) => s)).toEqual(['restarting', 'restarting', 'tripped', 'tripped']);
    expect(g.world.power.draw).toBe(FIT * W);
    expect(g.world.power.overloaded).toBe(false);
    expect(ctx.events).toEqual([]);
    const restarting = Object.values(g.world.entities).flatMap((e) => e.slots ?? []).filter((s) => s?.status === 'restarting');
    for (const s of restarting) expect(s?.timer).toBe(BALANCE.power.restartDelay);
  });
});

describe('the Basement fuse', () => {
  const overload = Math.floor(HOUSE / TOWER_W) + 1;
  const shelves = (n: number): HolderSpec[] => {
    const out: HolderSpec[] = [];
    for (let i = 0; i < n; i += PER_SHELF) out.push({ kind: 'shelf', x: out.length, y: 0, servers: Array.from({ length: Math.min(PER_SHELF, n - i) }, (): ServerSpec => 'tower') });
    return out;
  };

  it('blows on an overload: every server trips and nothing restarts while it is out', () => {
    const g = gameWith({ holders: shelves(overload) });
    const ctx = ctxFor(g);
    power.step(g, ctx);
    expect(new Set(Object.values(statuses(g)))).toEqual(new Set(['tripped']));
    expect(g.world.power).toMatchObject({ fuseTicks: BALANCE.power.fuseTicks, draw: 0, overloaded: true });
    expect(ctx.events).toEqual([{ t: 'power.fuse' }]);

    const next = ctxFor(g);
    power.step(g, next);
    expect(new Set(Object.values(statuses(g)))).toEqual(new Set(['tripped']));
    expect(next.events).toEqual([]);

    // Once the timers step has counted it down, servers come back lowest id first.
    g.world.power.fuseTicks = 0;
    power.step(g, ctxFor(g));
    expect(Object.values(statuses(g)).filter((s) => s === 'restarting')).toHaveLength(overload - 1);
  });

  it('does not blow when only fans are over the limit: that is the throttled warning', () => {
    const fans = Math.floor(HOUSE / BALANCE.entities.boxFan.watts) + 1;
    const g = gameWith({ entities: Array.from({ length: fans }, (_, i) => ({ kind: 'boxFan' as const, x: i % 10, y: 1 + Math.floor(i / 10) })) });
    const ctx = ctxFor(g);
    power.step(g, ctx);
    expect(g.world.power.fuseTicks).toBe(0);
    expect(ctx.events).toEqual([{ t: 'power.overload' }]);
  });
});

describe('power experience', () => {
  it('counts an hour at the strain share of capacity or more, overloaded or not', () => {
    const atLimit = Math.ceil((BALANCE.power.strainShare * MAINS) / W);
    const g = gameWith({ era: GARAGE, holders: racks(atLimit) });
    power.step(g, ctxFor(g));
    expect(g.world.progress.exp.overloads).toBe(1);
    const calm = gameWith({ era: GARAGE, holders: racks(1) });
    power.step(calm, ctxFor(calm));
    expect(calm.world.progress.exp.overloads).toBe(0);
  });
});
