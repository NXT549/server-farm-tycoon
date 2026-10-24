// v0.9 clusters and cables (DESIGN §23.1, NW1).
import { describe, expect, it } from 'vitest';
import { cutCable, linkNodes, sellEntity, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, SAVE_VERSION, serialize } from '../src/save';
import { onlineCompute } from '../src/sim/contracts';
import { mods } from '../src/sim/modifiers';
import { cableCost, clusterCompute, clusterOf, clusters, linkError, mainClusterFor, overheadOf, rawClusterCompute } from '../src/sim/network';
import { runTicks } from '../src/sim/tick';
import type { GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const N = BALANCE.network;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** `n` racks in a row (one basic server each), two tiles apart, plus optional switches. */
function room(n: number, switches: { x: number; y: number }[] = []): GameState {
  const s = stateWith({ cash: 100_000, racks: Array.from({ length: n }, (_, i) => ({ x: i * 2, y: 1, servers: ['basic' as const] })), entities: switches.map((p) => ({ kind: 'netSwitch' as const, ...p })) });
  s.roomCols = 20;
  s.temps = new Array<number>(s.roomCols * s.roomRows).fill(BALANCE.heat.ambient);
  return s;
}

const racks = (s: GameState) => s.entities.filter((e) => e.kind === 'rack').map((e) => e.id);
const switchIds = (s: GameState) => s.entities.filter((e) => e.kind === 'netSwitch').map((e) => e.id);

function chain(s: GameState, ids: number[]): GameState {
  for (let i = 1; i < ids.length; i++) s = ok(linkNodes(s, ids[i - 1] ?? 0, ids[i] ?? 0));
  return s;
}

describe('clusters', () => {
  it('every lone rack is a cluster of one; switches alone are none', () => {
    const s = room(3, [{ x: 1, y: 3 }]);
    const all = clusters(s);
    expect(all.map((c) => c.racks)).toEqual(racks(s).map((id) => [id]));
    expect(all.every((c) => c.diameter === 0)).toBe(true);
    expect(clusterOf(s, switchIds(s)[0] ?? 0)).toBeUndefined();
  });

  it('cables join racks into one cluster with the lowest rack id', () => {
    const s0 = room(3);
    const ids = racks(s0);
    const s = chain(s0, ids);
    const all = clusters(s);
    expect(all).toHaveLength(1);
    expect(all[0]?.id).toBe(Math.min(...ids));
    expect(all[0]?.diameter).toBe(2);
  });

  it('a cable costs base + per tile, and checks length, ports and duplicates', () => {
    const s = room(4);
    const [a, b, c, d] = racks(s) as [number, number, number, number];
    const after = ok(linkNodes(deepFreeze(s), a, b));
    expect(s.cash - after.cash).toBe(cableCost(s, 2));
    expect(cableCost(s, 2)).toBe(N.cable.base + 2 * N.cable.perTile);
    expect(linkError(after, a, b)).toBe('Already linked');
    expect(linkError(after, a, d)).toMatch(/Too far/); // 6 tiles apart
    expect(linkError(after, c, c)).toBe('Pick a second rack or switch');
    expect(linkError(after, a, 12345)).toMatch(/Cables connect/);
  });

  it('ports run out: a rack takes two cables, a switch six', () => {
    const s = room(3, [{ x: 2, y: 3 }]);
    const [a, b, c] = racks(s) as [number, number, number];
    const sw = switchIds(s)[0] ?? 0;
    let t = ok(linkNodes(s, b, a));
    t = ok(linkNodes(t, b, c));
    expect(linkError(t, b, sw)).toMatch(/No free port/);
    expect(linkError(t, sw, a)).toBeNull();
  });

  it('overhead grows with diameter past the free hops; a switch keeps a big cluster tight', () => {
    expect(overheadOf({ diameter: N.freeHops })).toBe(0);
    expect(overheadOf({ diameter: N.freeHops + 2 })).toBeCloseTo(2 * N.perHop);
    expect(overheadOf({ diameter: 1000 })).toBe(N.maxOverhead);
    expect(overheadOf({ diameter: N.freeHops + 1 }, 2)).toBeCloseTo(2 * N.perHop);
    // A chain of 5 racks: diameter 4. A star of the same 5 through a switch: diameter 2.
    const s = room(5, [{ x: 4, y: 3 }]);
    const ids = racks(s);
    const line = clusters(chain(s, ids))[0];
    expect(line?.diameter).toBe(4);
    let star = s;
    for (const id of ids) star = ok(linkNodes(star, switchIds(s)[0] ?? 0, id));
    const hub = clusters(star)[0];
    expect(hub?.diameter).toBe(2);
    const m = mods(s);
    const lineC = line ? clusterCompute(chain(s, ids), line, m) : 0;
    const hubC = hub ? clusterCompute(star, hub, m) : 0;
    expect(hubC).toBeCloseTo(5 * BALANCE.servers.basic.compute);
    expect(lineC).toBeLessThan(hubC);
    expect(hub ? rawClusterCompute(star, hub, m) : 0).toBeCloseTo(hubC);
  });

  it('a merged cluster keeps the task of the bigger side (ties: the cable start), and changed racks reboot', () => {
    const s = room(3);
    const [a, b, c] = racks(s) as [number, number, number];
    let t = ok(linkNodes(s, a, b));
    for (const id of [a, b]) {
      const r = t.entities.find((e) => e.id === id);
      if (r) r.task = { kind: 'live', id: 999 };
    }
    // c (lone, contracts) joins the 2-rack live cluster: it takes the live task and reboots.
    t = ok(linkNodes(t, c, b));
    const rc = t.entities.find((e) => e.id === c);
    expect(rc?.task).toEqual({ kind: 'live', id: 999 });
    expect(rc?.slots?.[0]?.status).toBe('restarting');
    expect(t.entities.find((e) => e.id === a)?.slots?.[0]?.status).toBe('online');
    expect(mainClusterFor(t, { kind: 'live', id: 999 })?.racks).toHaveLength(3);
  });

  it('racks on a task stop counting as contract compute', () => {
    const s = room(2);
    const before = onlineCompute(s);
    const r = s.entities.find((e) => e.kind === 'rack');
    if (r) r.task = { kind: 'dev', id: 1 };
    expect(onlineCompute(s)).toBe(before - BALANCE.servers.basic.compute);
  });

  it('only the biggest cluster on a task serves it', () => {
    const s = room(3);
    const [a, b, c] = racks(s) as [number, number, number];
    const t = ok(linkNodes(s, a, b));
    for (const r of t.entities) if (r.kind === 'rack') r.task = { kind: 'dev', id: 5 };
    expect(mainClusterFor(t, { kind: 'dev', id: 5 })?.racks).toEqual([a, b]);
    expect(mainClusterFor(t, { kind: 'dev', id: 6 })).toBeUndefined();
    void c;
  });

  it('cutting refunds half and splits the cluster; selling a rack takes its cables', () => {
    const s = room(3);
    const ids = racks(s);
    const t = chain(s, ids);
    const cable = t.cables[0];
    const cut = ok(cutCable(deepFreeze(t), cable?.id ?? 0));
    expect(cut.cash - t.cash).toBe(Math.round(cableCost(s, 2) * BALANCE.sellRefund));
    expect(clusters(cut)).toHaveLength(2);
    const sold = ok(sellEntity(t, ids[1] ?? 0));
    expect(sold.cables).toHaveLength(0);
    expect(clusters(sold)).toHaveLength(2);
  });

  it('is deterministic and round-trips through a save', () => {
    const t = chain(room(3), racks(room(3)));
    const a = runTicks(deepFreeze(t), 30).state;
    const b = runTicks(t, 30).state;
    expect(a).toEqual(b);
    const r = deserialize(serialize(a));
    expect(r.ok && r.state.cables).toEqual(a.cables);
  });

  it('a v8 save loads with no cables', () => {
    const s = stateWith({});
    const { cables: _drop, ...rest } = s;
    const r = deserialize(JSON.stringify({ ...rest, saveVersion: 8 }));
    expect(r.ok && r.state.cables).toEqual([]);
    expect(r.ok && r.state.saveVersion).toBe(SAVE_VERSION);
  });
});
