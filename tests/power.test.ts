import { describe, expect, it } from 'vitest';
import { addServer, placeEntity, sellEntity, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { capacityOf, drawOf, pue, serverDrawOf } from '../src/sim/power';
import { tick, runTicks } from '../src/sim/tick';
import { allServers, type GameState, type ServerStatus } from '../src/state';
import { deepFreeze, stateWith, type RackSpec, type StateSpec } from './helpers';

// Numbers come from balance.ts so tuning doesn't break these tests.
const W = BALANCE.servers.basic.watts;
// v2.0: newest-first tripping is the rule from the Garage on; the Basement blows its fuse instead (fuse.test.ts).
const MAINS = BALANCE.progression.eras[1].mainsW;
const garage = (spec: StateSpec) => stateWith({ tier: 2, ...spec });
/** Basic servers that fit on mains alone. */
const FIT = Math.floor(MAINS / W);

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

function statuses(s: GameState): Record<number, ServerStatus> {
  return Object.fromEntries(allServers(s).map((p) => [p.server.id, p.server.status]));
}

/** Packs `online` online and `tripped` tripped basic servers into racks along row 0 (online first, so lower ids). */
function racks(online: number, tripped = 0): RackSpec[] {
  const list: ['basic', ServerStatus][] = [
    ...Array.from({ length: online }, () => ['basic', 'online'] as ['basic', ServerStatus]),
    ...Array.from({ length: tripped }, () => ['basic', 'tripped'] as ['basic', ServerStatus]),
  ];
  const out: RackSpec[] = [];
  for (let i = 0; i < list.length; i += 4) out.push({ x: i / 4, y: 0, servers: list.slice(i, i + 4) });
  return out;
}

describe('draw and capacity (spec §6.1)', () => {
  it('capacity is mains plus PDUs; draw is online servers + cooling + UPS', () => {
    const s = garage({
      lifetime: 10_000,
      racks: [{ x: 0, y: 0, servers: ['basic', ['basic', 'tripped'], ['basic', 'failed'], ['pro', 'restarting']] }],
      entities: [
        { kind: 'pdu', x: 1, y: 0 },
        { kind: 'fanWall', x: 2, y: 0 },
        { kind: 'ups', x: 3, y: 0 },
      ],
    });
    expect(capacityOf(s)).toBe(MAINS + BALANCE.entities.pdu.capacityW);
    // tripped and failed draw 0; restarting reserves its watts (decision P1)
    expect(drawOf(s)).toBe(W + BALANCE.servers.pro.watts + BALANCE.entities.fanWall.watts + BALANCE.entities.ups.watts);
  });
});

describe('tripping (spec §6.1)', () => {
  it('trips servers newest first until draw fits, and never trips cooling', () => {
    const n = FIT + 2;
    const s = deepFreeze(garage({ racks: racks(n), entities: [{ kind: 'fanWall', x: 9, y: 5 }] }));
    const draw = n * W + BALANCE.entities.fanWall.watts;
    let trips = 0;
    while (draw - trips * W > MAINS) trips++;
    const ids = allServers(s).map((p) => p.server.id).sort((a, b) => a - b);
    const next = tick(s).state;
    const st = statuses(next);
    ids.forEach((id, i) => expect(st[id]).toBe(i >= n - trips ? 'tripped' : 'online'));
    expect(next.power.overloaded).toBe(true);
    expect(next.power.draw).toBeLessThanOrEqual(next.power.capacity);
    expect(next.entities.some((e) => e.kind === 'fanWall')).toBe(true);
    expect(Object.values(statuses(s)).every((x) => x === 'online')).toBe(true); // input untouched
  });

  it('emits an overload toast', () => {
    const r = tick(garage({ racks: racks(FIT + 1) }));
    expect(r.events.some((e) => e.type === 'toast' && e.level === 'bad')).toBe(true);
  });
});

describe('recovery (spec §6.1)', () => {
  const overloaded = () => garage({ cash: 10_000, racks: racks(FIT + 2) });

  it('stays tripped while there is no spare capacity', () => {
    const s = runTicks(overloaded(), 10).state;
    expect(Object.values(statuses(s)).filter((x) => x === 'tripped')).toHaveLength(2);
  });

  it('after adding a PDU, tripped servers restart with exactly a 2-tick delay', () => {
    let s = tick(overloaded()).state;
    const trippedIds = Object.entries(statuses(s)).filter(([, v]) => v === 'tripped').map(([k]) => Number(k));
    expect(trippedIds).toHaveLength(2);
    s = ok(placeEntity(s, 'pdu', 9, 5));
    // DESIGN §4.0: recovery starts in tick T and the server is restarting (no compute) during
    // ticks T and T+1; stepTimers flips it online at the end of T+1, in time for T+2.
    s = tick(s).state; // T
    for (const id of trippedIds) expect(statuses(s)[id]).toBe('restarting');
    s = tick(s).state; // T+1
    for (const id of trippedIds) expect(statuses(s)[id]).toBe('online');
    expect(s.power.overloaded).toBe(false);
  });

  it('restarts lowest id first and reserves power so there is no restart stampede', () => {
    // FIT−1 online leaves room for exactly one more server.
    const s0 = garage({ racks: racks(FIT - 1, 3) });
    const tripped = allServers(s0).filter((p) => p.server.status === 'tripped').map((p) => p.server.id).sort((a, b) => a - b);
    let s = tick(s0).state;
    expect(statuses(s)[tripped[0]!]).toBe('restarting');
    expect(statuses(s)[tripped[1]!]).toBe('tripped');
    expect(statuses(s)[tripped[2]!]).toBe('tripped');
    s = runTicks(s, 5).state;
    expect(Object.values(statuses(s)).filter((x) => x === 'online')).toHaveLength(FIT);
    expect(s.power.draw).toBeLessThanOrEqual(MAINS);
  });

  it('selling a PDU overloads again and the newest servers trip', () => {
    let s = garage({ cash: 100_000, entities: [{ kind: 'pdu', x: 9, y: 5 }] });
    const n = FIT + 4; // fits with the PDU, not without
    for (let r = 0; r < Math.ceil(n / 4); r++) s = ok(placeEntity(s, 'rack', r, 0));
    const rackIds = s.entities.filter((e) => e.kind === 'rack').map((e) => e.id);
    for (let i = 0; i < n; i++) s = ok(addServer(s, rackIds[Math.floor(i / 4)]!, 'basic'));
    expect(allServers(s).every((p) => p.server.status === 'online')).toBe(true);
    const pdu = s.entities.find((e) => e.kind === 'pdu')!;
    s = ok(sellEntity(s, pdu.id));
    s = tick(s).state;
    expect(allServers(s).filter((p) => p.server.status === 'online')).toHaveLength(FIT);
  });
});

describe('addServer (spec §5, decision N1)', () => {
  it('goes online immediately when the watts fit, and charges the cost', () => {
    const s = garage({ cash: 1000, racks: [{ x: 0, y: 0 }] });
    const next = ok(addServer(deepFreeze(s), s.entities[0]!.id, 'basic'));
    expect(next.cash).toBe(1000 - BALANCE.servers.basic.cost);
    expect(allServers(next)[0]!.server.status).toBe('online');
    expect(next.power.draw).toBe(W);
    expect(next.flags.hints.placedServer).toBe(true);
  });

  it('starts tripped (with a warning) when there is no headroom', () => {
    const s = garage({ cash: 1000, racks: [...racks(FIT), { x: 8, y: 5 }] });
    const rack = s.entities[s.entities.length - 1]!;
    const r = addServer(s, rack.id, 'basic');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warning).toMatch(/power/i);
    expect(r.state.entities[r.state.entities.length - 1]!.slots![0]!.status).toBe('tripped');
  });

  it('rejects full racks, locked Pro servers and unaffordable servers', () => {
    const full = garage({ cash: 10_000, racks: [{ x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    expect(addServer(full, full.entities[0]!.id, 'basic').ok).toBe(false);
    const rack = garage({ cash: 10_000, racks: [{ x: 0, y: 0 }] });
    expect(addServer(rack, rack.entities[0]!.id, 'pro').ok).toBe(false);
    const poor = garage({ cash: BALANCE.servers.basic.cost - 1, racks: [{ x: 0, y: 0 }] });
    expect(addServer(poor, poor.entities[0]!.id, 'basic').ok).toBe(false);
    const unlocked = garage({ cash: 10_000, tier: 3, tech: ['pro'], racks: [{ x: 0, y: 0 }] });
    expect(addServer(unlocked, unlocked.entities[0]!.id, 'pro').ok).toBe(true);
  });

  it('warns when placing cooling pushes draw over capacity (decision P2)', () => {
    // Pre-place fans until one more would tip draw over capacity.
    const fanW = BALANCE.entities.fanWall.watts;
    const fans = Math.floor((MAINS - FIT * W) / fanW);
    const s = garage({
      cash: 1000,
      racks: racks(FIT),
      entities: Array.from({ length: fans }, (_, i) => ({ kind: 'fanWall' as const, x: i, y: 5 })),
    });
    const r = placeEntity(s, 'fanWall', 9, 5);
    expect(r.ok && r.warning).toBeTruthy();
  });
});

describe('PUE (DESIGN §16.2)', () => {
  it('is total draw over server draw, and null with no servers drawing', () => {
    const none = garage({ entities: [{ kind: 'fanWall', x: 0, y: 0 }] });
    expect(pue(none)).toBeNull();
    const s = garage({ racks: [{ x: 1, y: 1, servers: ['basic', 'basic'] }], entities: [{ kind: 'fanWall', x: 2, y: 1 }] });
    const serverW = 2 * BALANCE.servers.basic.watts;
    expect(serverDrawOf(s)).toBe(serverW);
    expect(pue(s)).toBeCloseTo((serverW + BALANCE.entities.fanWall.watts) / serverW);
    const bare = garage({ racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    expect(pue(bare)).toBe(1);
  });
});
