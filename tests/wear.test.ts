// v0.6 server wear (DESIGN §18): accrual, worn-out failures on their own stream, servicing, repair.
import { describe, expect, it } from 'vitest';
import { buyUpgrade, repairServer, serviceAll, serviceRack, serviceRackCost, serviceRackError } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize, SAVE_VERSION } from '../src/save';
import { serviceCostOf, wearFailChance, wearRate } from '../src/sim/modifiers';
import { runTicks, tick } from '../src/sim/tick';
import { freshWear, type Entity, type GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const W = BALANCE.wear;
const H = BALANCE.heat;

function rack(s: GameState, i = 0): Entity {
  const r = s.entities.filter((e) => e.slots)[i];
  if (!r?.slots) throw new Error('no rack');
  return r;
}

function setWear(s: GameState, wear: number, i = 0): GameState {
  for (const x of rack(s, i).slots ?? []) if (x) x.wear = wear;
  return s;
}

describe('wear accrual', () => {
  it('runs faster when hot, faster still when critical, and faster on dev racks', () => {
    const r: Entity = { id: 1, kind: 'rack', x: 0, y: 0, slots: [] };
    expect(wearRate(r, H.warn)).toBeCloseTo(W.perTick);
    expect(wearRate(r, H.warn + 1)).toBeCloseTo(W.perTick * W.hotMult);
    expect(wearRate(r, H.crit + 1)).toBeCloseTo(W.perTick * W.critMult);
    const dev: Entity = { ...r, task: { kind: 'dev', id: 1 } };
    expect(W.roleMult.dev ?? 1).toBeGreaterThan(1);
    expect(wearRate(dev, H.ambient)).toBeCloseTo(W.perTick * (W.roleMult.dev ?? 1));
    expect(wearRate(dev, H.crit + 1)).toBeCloseTo(W.perTick * W.critMult * (W.roleMult.dev ?? 1));
  });

  it('contracts and live racks wear at the base rate', () => {
    const r: Entity = { id: 1, kind: 'rack', x: 0, y: 0, slots: [] };
    expect(wearRate(r, H.ambient)).toBeCloseTo(W.perTick * (W.roleMult.contracts ?? 1));
    expect(wearRate({ ...r, task: { kind: 'live', id: 1 } }, H.ambient)).toBeCloseTo(W.perTick * (W.roleMult.live ?? 1));
    expect(wearRate({ ...r, task: { kind: 'live', id: 1 } }, H.ambient)).toBeLessThan(wearRate({ ...r, task: { kind: 'dev', id: 1 } }, H.ambient));
  });

  it('only ages online servers', () => {
    const s = stateWith({ racks: [{ x: 2, y: 2, servers: ['basic', ['basic', 'failed'], ['basic', 'tripped']] }] });
    const after = runTicks(s, 100).state;
    const [online, failed] = rack(after).slots ?? [];
    expect(online?.wear).toBeGreaterThan(0);
    expect(online?.wear).toBeLessThanOrEqual(100 * W.perTick * W.critMult);
    expect(failed?.wear).toBe(0);
  });

  it('fires serverWorn once when a server crosses the worn line', () => {
    const s = setWear(stateWith({ racks: [{ x: 2, y: 2, servers: ['basic'] }] }), W.failFrom - W.perTick / 2);
    const first = tick(s);
    expect(first.events.filter((e) => e.type === 'serverWorn')).toHaveLength(1);
    expect(first.events.some((e) => e.type === 'toast' && e.text.includes('worn'))).toBe(true);
    expect(tick(first.state).events.some((e) => e.type === 'serverWorn')).toBe(false);
  });
});

describe('worn-out failures', () => {
  it('has no failure chance below the worn line, rising to failMax at full wear', () => {
    expect(wearFailChance(0)).toBe(0);
    expect(wearFailChance(W.failFrom - 0.01)).toBe(0);
    expect(wearFailChance(W.failFrom)).toBe(0);
    expect(wearFailChance(0.8)).toBeGreaterThan(0);
    expect(wearFailChance(0.8)).toBeLessThan(wearFailChance(0.9));
    expect(wearFailChance(1)).toBeCloseTo(W.failMax);
  });

  it('fails worn servers on the wear stream and leaves the main RNG untouched', () => {
    const fresh = stateWith({ seed: 7, racks: [{ x: 2, y: 2, servers: ['basic', 'basic'] }] });
    const worn = setWear(stateWith({ seed: 7, racks: [{ x: 2, y: 2, servers: ['basic', 'basic'] }] }), 1);
    const a = runTicks(fresh, 300).state;
    const b = runTicks(worn, 300).state;
    expect(b.wear.failures).toBeGreaterThan(0);
    expect(a.wear.failures).toBe(0);
    expect(b.rng).toEqual(a.rng);
  });

  it('is deterministic for a seed', () => {
    const s = setWear(stateWith({ seed: 3, racks: [{ x: 2, y: 2, servers: ['basic', 'basic', 'basic'] }] }), 0.9);
    expect(runTicks(s, 200).state).toEqual(runTicks(s, 200).state);
  });
});

describe('servicing', () => {
  it('resets wear on working servers and charges price × serviceFrac × wear', () => {
    const s = setWear(stateWith({ cash: 5000, racks: [{ x: 2, y: 2, servers: ['basic', 'pro', ['basic', 'failed']] }] }), 0.5);
    const id = rack(s).id;
    const expected = serviceCostOf(s, 'basic', 0.5) + serviceCostOf(s, 'pro', 0.5);
    expect(expected).toBe(Math.round(BALANCE.servers.basic.cost * W.serviceFrac * 0.5) + Math.round(BALANCE.servers.pro.cost * W.serviceFrac * 0.5));
    expect(serviceRackCost(s, id)).toBe(expected);
    const r = serviceRack(deepFreeze(s), id);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.cash).toBe(5000 - expected);
    const [a, b, failed] = rack(r.state).slots ?? [];
    expect([a?.wear, b?.wear]).toEqual([0, 0]);
    expect(failed?.wear).toBe(0.5); // failed servers need a repair, not a service
    expect(r.state.meta.serviced).toBe(2);
  });

  it('refuses when nothing is worn or cash is short', () => {
    const s = stateWith({ cash: 1, racks: [{ x: 2, y: 2, servers: ['basic'] }] });
    expect(serviceRackError(s, rack(s).id)).toMatch(/Nothing to service/);
    setWear(s, 1);
    expect(serviceRackError(s, rack(s).id)).toMatch(/Not enough cash/);
    expect(serviceRack(s, rack(s).id).ok).toBe(false);
  });

  it('gets cheaper with On-call Techs', () => {
    const s = setWear(stateWith({ cash: 100_000, tier: 3, racks: [{ x: 2, y: 2, servers: ['pro'] }] }), 1);
    const before = serviceRackCost(s, rack(s).id);
    const up = buyUpgrade(s, 'oncall');
    expect(up.ok).toBe(true);
    if (!up.ok) return;
    expect(serviceRackCost(up.state, rack(up.state).id)).toBeLessThan(before);
  });

  it('services the most worn racks first while cash lasts', () => {
    const s = stateWith({ racks: [{ x: 2, y: 2, servers: ['pro'] }, { x: 3, y: 2, servers: ['pro'] }] });
    setWear(s, 0.7, 0);
    setWear(s, 0.9, 1);
    s.cash = serviceRackCost(s, rack(s, 1).id);
    const r = serviceAll(deepFreeze(s));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warning).toMatch(/1 of 2/);
    expect(rack(r.state, 1).slots?.[0]?.wear).toBe(0);
    expect(rack(r.state, 0).slots?.[0]?.wear).toBe(0.7);
  });

  it('a repair resets wear', () => {
    const s = stateWith({ cash: 5000, racks: [{ x: 2, y: 2, servers: [['basic', 'failed']] }] });
    setWear(s, 0.8);
    const r = repairServer(s, rack(s).id, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const after = runTicks(r.state, BALANCE.repair.ticks).state;
    expect(rack(after).slots?.[0]?.status).toBe('online');
    expect(rack(after).slots?.[0]?.wear).toBeLessThan(W.perTick * W.critMult);
  });

  it('Maintenance Crew services worn servers on its own', () => {
    const s = setWear(stateWith({ cash: 5000, racks: [{ x: 2, y: 2, servers: ['basic', 'basic'] }] }), W.failFrom + 0.05);
    s.meta.perks.autoMaint = 1;
    const after = tick(s).state;
    expect(rack(after).slots?.filter((x) => x !== null).map((x) => x?.wear)).toEqual([0, 0]);
    expect(after.cash).toBeLessThan(5000);
    expect(after.meta.serviced).toBe(2);
  });
});

describe('save v6', () => {
  it('migrates a v5 save: servers unworn, wear stream seeded, nothing serviced', () => {
    const s = setWear(stateWith({ seed: 21, racks: [{ x: 2, y: 2, servers: ['basic', 'pro'] }] }), 0.4);
    const raw = JSON.parse(serialize(s)) as Record<string, unknown> & { entities: { slots?: (Record<string, unknown> | null)[] }[]; meta: Record<string, unknown> };
    raw.saveVersion = 5;
    delete raw.wear;
    delete raw.meta.serviced;
    for (const e of raw.entities) for (const x of e.slots ?? []) if (x) delete x.wear;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.saveVersion).toBe(SAVE_VERSION);
    expect(rack(r.state).slots?.map((x) => x?.wear)).toEqual([0, 0, undefined, undefined]);
    expect(r.state.wear).toEqual(freshWear(21));
    expect(r.state.meta.serviced).toBe(0);
  });
});

describe('wear achievements (M31)', () => {
  const unlocked = (s: GameState) => tick(s).state.meta.achievements;

  it('Well Oiled unlocks after servicing enough servers on the profile', () => {
    const s = stateWith({ racks: [{ x: 2, y: 2, servers: ['basic'] }] });
    s.meta.serviced = BALANCE.achievements.wellOiled - 1;
    expect(unlocked(s)).not.toContain('wellOiled');
    s.meta.serviced = BALANCE.achievements.wellOiled;
    expect(unlocked(s)).toContain('wellOiled');
  });

  it('Silent Running needs the tier and no worn-out failure in this company', () => {
    const s = stateWith({ tier: 4, racks: [{ x: 2, y: 2, servers: ['basic'] }] });
    s.wear.failures = 1;
    expect(unlocked(s)).not.toContain('silentRunning');
    s.wear.failures = 0;
    expect(unlocked(s)).toContain('silentRunning');
  });
});
