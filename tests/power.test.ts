import { describe, expect, it } from 'vitest';
import { addServer, placeEntity, sellEntity, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { capacityOf, drawOf } from '../src/sim/power';
import { tick, runTicks } from '../src/sim/tick';
import { allServers, type GameState, type ServerStatus } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

function statuses(s: GameState): Record<number, ServerStatus> {
  return Object.fromEntries(allServers(s).map((p) => [p.server.id, p.server.status]));
}

const W = BALANCE.servers.basic.watts; // 250

describe('draw and capacity (spec §6.1)', () => {
  it('capacity is mains plus PDUs; draw is online servers + cooling + UPS', () => {
    const s = stateWith({
      lifetime: 10_000,
      racks: [{ x: 0, y: 0, servers: ['basic', ['basic', 'tripped'], ['basic', 'failed'], ['pro', 'restarting']] }],
      entities: [
        { kind: 'pdu', x: 1, y: 0 },
        { kind: 'fanWall', x: 2, y: 0 },
        { kind: 'ups', x: 3, y: 0 },
      ],
    });
    expect(capacityOf(s)).toBe(2000 + 3000);
    // tripped and failed draw 0; restarting reserves its watts (decision P1)
    expect(drawOf(s)).toBe(W + BALANCE.servers.pro.watts + BALANCE.entities.fanWall.watts + BALANCE.entities.ups.watts);
  });
});

describe('tripping (spec §6.1)', () => {
  it('trips servers newest first until draw fits, and never trips cooling', () => {
    // 3 racks: 9 basic servers = 2,250W plus a fan wall (100W) on a 2,000W mains.
    const s = deepFreeze(
      stateWith({
        racks: [
          { x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
          { x: 1, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
          { x: 2, y: 0, servers: ['basic'] },
        ],
        entities: [{ kind: 'fanWall', x: 3, y: 0 }],
      }),
    );
    const ids = allServers(s).map((p) => p.server.id).sort((a, b) => a - b);
    const next = tick(s).state;
    const st = statuses(next);
    // 2,350W → needs 350W shed → the two newest servers trip.
    expect(st[ids[8]!]).toBe('tripped');
    expect(st[ids[7]!]).toBe('tripped');
    for (const id of ids.slice(0, 7)) expect(st[id]).toBe('online');
    expect(next.power.overloaded).toBe(true);
    expect(next.power.draw).toBeLessThanOrEqual(next.power.capacity);
    expect(next.entities.some((e) => e.kind === 'fanWall')).toBe(true);
    // Input state untouched
    expect(Object.values(statuses(s)).every((x) => x === 'online')).toBe(true);
  });

  it('emits an overload toast, throttled', () => {
    const s = stateWith({
      racks: [
        { x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
        { x: 1, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
        { x: 2, y: 0, servers: ['basic'] },
      ],
    });
    const r = tick(s);
    expect(r.events.some((e) => e.type === 'toast' && e.level === 'bad')).toBe(true);
  });
});

describe('recovery (spec §6.1)', () => {
  const overloaded = () =>
    stateWith({
      cash: 10_000,
      racks: [
        { x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
        { x: 1, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
        { x: 2, y: 0, servers: ['basic', 'basic'] },
      ],
    });

  it('stays tripped while there is no spare capacity', () => {
    const s = runTicks(overloaded(), 10).state;
    expect(Object.values(statuses(s)).filter((x) => x === 'tripped')).toHaveLength(2);
  });

  it('after adding a PDU, tripped servers restart with exactly a 2-tick delay', () => {
    let s = tick(overloaded()).state; // 10 × 250 = 2,500W on 2,000W → 2 tripped
    const trippedIds = Object.entries(statuses(s)).filter(([, v]) => v === 'tripped').map(([k]) => Number(k));
    expect(trippedIds).toHaveLength(2);
    s = ok(placeEntity(s, 'pdu', 5, 5));
    // DESIGN §4.0: recovery starts in tick T and the server is restarting (no compute) during
    // ticks T and T+1; stepTimers flips it online at the end of T+1, in time for T+2.
    s = tick(s).state; // T
    for (const id of trippedIds) expect(statuses(s)[id]).toBe('restarting');
    s = tick(s).state; // T+1
    for (const id of trippedIds) expect(statuses(s)[id]).toBe('online');
    expect(s.power.overloaded).toBe(false);
  });

  it('restarts lowest id first and reserves power so there is no restart stampede', () => {
    // Capacity 2,000W. 7 online (1,750W) + 3 tripped → only one fits.
    const s0 = stateWith({
      racks: [
        { x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
        { x: 1, y: 0, servers: ['basic', 'basic', 'basic', ['basic', 'tripped']] },
        { x: 2, y: 0, servers: [['basic', 'tripped'], ['basic', 'tripped']] },
      ],
    });
    const tripped = allServers(s0).filter((p) => p.server.status === 'tripped').map((p) => p.server.id).sort((a, b) => a - b);
    let s = tick(s0).state;
    expect(statuses(s)[tripped[0]!]).toBe('restarting');
    expect(statuses(s)[tripped[1]!]).toBe('tripped');
    expect(statuses(s)[tripped[2]!]).toBe('tripped');
    s = runTicks(s, 5).state;
    expect(Object.values(statuses(s)).filter((x) => x === 'online')).toHaveLength(8);
    expect(s.power.draw).toBeLessThanOrEqual(2000);
  });

  it('selling a PDU overloads again and the newest servers trip', () => {
    let s = stateWith({ cash: 10_000, entities: [{ kind: 'pdu', x: 5, y: 5 }] });
    s = ok(placeEntity(s, 'rack', 0, 0));
    s = ok(placeEntity(s, 'rack', 1, 0));
    s = ok(placeEntity(s, 'rack', 2, 0));
    s = { ...s, cash: 100_000 };
    const racks = s.entities.filter((e) => e.kind === 'rack');
    for (const rack of racks) for (let i = 0; i < 4; i++) s = ok(addServer(s, rack.id, 'basic'));
    expect(allServers(s).every((p) => p.server.status === 'online')).toBe(true); // 3,000W on 5,000W
    const pdu = s.entities.find((e) => e.kind === 'pdu')!;
    s = ok(sellEntity(s, pdu.id));
    s = tick(s).state;
    expect(allServers(s).filter((p) => p.server.status === 'online')).toHaveLength(8);
  });
});

describe('addServer (spec §5, decision N1)', () => {
  it('goes online immediately when the watts fit, and charges the cost', () => {
    const s = stateWith({ cash: 1000, racks: [{ x: 0, y: 0 }] });
    const next = ok(addServer(deepFreeze(s), s.entities[0]!.id, 'basic'));
    expect(next.cash).toBe(400);
    expect(allServers(next)[0]!.server.status).toBe('online');
    expect(next.power.draw).toBe(W);
    expect(next.flags.hints.placedServer).toBe(true);
  });

  it('starts tripped (with a warning) when there is no headroom', () => {
    const s = stateWith({
      cash: 1000,
      racks: [
        { x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
        { x: 1, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
        { x: 2, y: 0 },
      ],
    });
    const r = addServer(s, s.entities[2]!.id, 'basic');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warning).toMatch(/power/i);
    expect(r.state.entities[2]!.slots![0]!.status).toBe('tripped');
  });

  it('rejects full racks, locked Pro servers and unaffordable servers', () => {
    const full = stateWith({ cash: 10_000, racks: [{ x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    expect(addServer(full, full.entities[0]!.id, 'basic').ok).toBe(false);
    const rack = stateWith({ cash: 10_000, racks: [{ x: 0, y: 0 }] });
    expect(addServer(rack, rack.entities[0]!.id, 'pro').ok).toBe(false);
    const poor = stateWith({ cash: 599, racks: [{ x: 0, y: 0 }] });
    expect(addServer(poor, poor.entities[0]!.id, 'basic').ok).toBe(false);
    const unlocked = stateWith({ cash: 10_000, lifetime: 25_000, racks: [{ x: 0, y: 0 }] });
    expect(addServer(unlocked, unlocked.entities[0]!.id, 'pro').ok).toBe(true);
  });

  it('warns when placing cooling pushes draw over capacity (decision P2)', () => {
    const s = stateWith({
      cash: 1000,
      racks: [
        { x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
        { x: 1, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] },
      ],
    });
    const r = placeEntity(s, 'fanWall', 4, 0);
    expect(r.ok && r.warning).toBeTruthy();
  });
});
