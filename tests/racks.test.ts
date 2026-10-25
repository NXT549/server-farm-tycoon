// Bigger racks (M14, DESIGN §14.1) and v0.9 rack roles (DESIGN §23.1, §23.4; decision SV11).
import { describe, expect, it } from 'vitest';
import { expandRack, sellValue, setClusterTask, startGame, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, SAVE_VERSION, serialize } from '../src/save';
import { allocate, roleCompute } from '../src/sim/contracts';
import { heatGrid } from '../src/sim/heat';
import { runTicks } from '../src/sim/tick';
import { createInitialState, freshIncome, rackRole, type Contract, type GameState } from '../src/state';
import { TUTORIAL_STEPS } from '../src/tutorial';
import { deepFreeze, stateWith } from './helpers';

const S = BALANCE.racks.sizes;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

function quiet(s: GameState): GameState {
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  return s;
}

describe('bigger racks (R1)', () => {
  it('grow 4 → 8 → 12 slots with tier and cash checks, keeping the servers', () => {
    const s = stateWith({ cash: 1e6, racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    const id = s.entities[0]!.id;
    expect(expandRack(s, id).ok).toBe(false); // Tier 1
    s.tier = S[0]!.tier as 2;
    const eight = ok(expandRack(deepFreeze(s), id));
    expect(eight.entities[0]!.slots).toHaveLength(S[0]!.slots);
    expect(eight.entities[0]!.slots![0]!.kind).toBe('basic');
    expect(eight.cash).toBe(1e6 - S[0]!.cost);
    expect(expandRack(eight, id).ok).toBe(false); // 12 needs a higher tier
    const twelve = ok(expandRack({ ...eight, tier: S[1]!.tier as 4 }, id));
    expect(twelve.entities[0]!.slots).toHaveLength(S[1]!.slots);
    expect(expandRack(twelve, id).ok).toBe(false); // largest
    expect(expandRack({ ...s, cash: S[0]!.cost - 1 }, id).ok).toBe(false);
  });

  it('refunds half of the size steps when sold', () => {
    const s = stateWith({ tier: 4, cash: 1e6, racks: [{ x: 1, y: 1 }] });
    const id = s.entities[0]!.id;
    const big = ok(expandRack(ok(expandRack(s, id)), id));
    const extra = Math.round(S[0]!.cost * BALANCE.sellRefund) + Math.round(S[1]!.cost * BALANCE.sellRefund);
    expect(sellValue(big, id)).toBe(sellValue(s, id) + extra);
  });

  it('put all their servers\' heat on one tile', () => {
    const s = stateWith({ racks: [{ x: 2, y: 2, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    const rack = s.entities[0]!;
    rack.slots = [...rack.slots!, ...Array.from({ length: 8 }, (_, i) => ({ id: 1000 + i, kind: 'basic' as const, status: 'online' as const, timer: 0, wear: 0 }))];
    expect(heatGrid(s)[2 * s.roomCols + 2]).toBeCloseTo(12 * BALANCE.servers.basic.heat);
  });
});

describe('rack roles (v0.9)', () => {
  it('a rack with no task serves contracts; a task sets its role', () => {
    expect(rackRole({})).toBe('contracts');
    expect(rackRole({ task: { kind: 'dev', id: 7 } })).toBe('dev');
    expect(rackRole({ task: { kind: 'live', id: 7 } })).toBe('live');
  });

  it('a cluster task reboots running servers, leaves failed ones, and rejects a no-op', () => {
    const s = stateWith({ cash: 200_000, racks: [{ x: 1, y: 1, servers: ['basic', ['basic', 'failed']] }] });
    const id = s.entities[0]!.id;
    const started = ok(startGame(s, { genre: 'puzzle', size: 'small', model: 'f2p' }));
    const project = started.studio.projects[0]!.id; // startGame always adds one project
    expect(setClusterTask(started, id, null).ok).toBe(false); // already on contracts
    expect(setClusterTask(started, id, { kind: 'dev', id: project + 1000 }).ok).toBe(false); // no such project
    const dev = ok(setClusterTask(deepFreeze(started), id, { kind: 'dev', id: project }));
    const rack = dev.entities[0]!;
    expect(rackRole(rack)).toBe('dev');
    expect(rack.slots![0]).toMatchObject({ status: 'restarting', timer: BALANCE.power.restartDelay });
    expect(rack.slots![1]!.status).toBe('failed');
    expect(setClusterTask(dev, id, { kind: 'dev', id: project }).ok).toBe(false);
    const back = ok(setClusterTask(dev, id, null));
    expect(back.entities[0]!.task).toBeUndefined();
    expect(rackRole(back.entities[0]!)).toBe('contracts');
  });

  it('contracts only get compute from racks with no task', () => {
    const s = stateWith({ racks: [{ x: 1, y: 1, servers: ['basic'] }, { x: 3, y: 1, servers: ['basic'] }, { x: 5, y: 1, servers: ['basic'] }] });
    s.entities[1]!.task = { kind: 'dev', id: 900 };
    s.entities[2]!.task = { kind: 'live', id: 901 };
    const c = BALANCE.servers.basic.compute;
    expect(allocate(s).available).toBe(c);
    expect(roleCompute(s, 'contracts')).toBe(c);
    expect(roleCompute(s, 'dev')).toBe(c);
    expect(roleCompute(s, 'live')).toBe(c);
  });

  it('a dev rack runs hotter than a contracts rack by its role heat multiplier', () => {
    const s = stateWith({ racks: [{ x: 1, y: 1, servers: ['basic'] }, { x: 4, y: 1, servers: ['basic'] }, { x: 7, y: 1, servers: ['basic'] }] });
    s.entities[1]!.task = { kind: 'dev', id: 900 };
    s.entities[2]!.task = { kind: 'live', id: 901 };
    const g = heatGrid(s);
    const base = g[1 * s.roomCols + 1]!;
    expect(base).toBeCloseTo(BALANCE.servers.basic.heat * BALANCE.roles.contracts.heatMult);
    expect(g[1 * s.roomCols + 4]).toBeCloseTo((base * BALANCE.roles.dev.heatMult) / BALANCE.roles.contracts.heatMult);
    expect(g[1 * s.roomCols + 7]).toBeCloseTo((base * BALANCE.roles.live.heatMult) / BALANCE.roles.contracts.heatMult);
    expect(BALANCE.roles.dev.heatMult).toBeGreaterThan(BALANCE.roles.contracts.heatMult);
  });
});

describe('save migrations', () => {
  it('an old v2 save loads at the current version, racks on contracts', () => {
    const now = stateWith({ seed: 6, racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    const c: Contract = { id: 900, client: 'Old', type: 'web', compute: 10, payPerTick: 5, duration: 50, remaining: 20, satisfaction: 90, acceptedAtTick: 0, spikeTicks: 0 };
    now.contracts.push(c);
    const raw = structuredClone(now) as unknown as Record<string, unknown>;
    // Everything added after v2: DDoS (v4), wear (v6), location/bank (v7), energy (v8), cables/studio (v9), income (v10).
    for (const k of ['ddos', 'wear', 'location', 'bank', 'energy', 'cables', 'studio', 'income']) delete raw[k];
    const meta = raw.meta as Record<string, unknown>;
    delete meta.serviced;
    delete meta.locations;
    raw.saveVersion = 2;
    for (const e of raw.entities as Record<string, unknown>[]) {
      delete e.task;
      for (const x of (e.slots as (Record<string, unknown> | null)[] | undefined) ?? []) if (x) delete x.wear;
    }
    for (const list of ['contracts', 'offers']) for (const x of raw[list] as Record<string, unknown>[]) delete x.type;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.saveVersion).toBe(SAVE_VERSION);
    expect(rackRole(r.state.entities[0]!)).toBe('contracts');
    expect(r.state.contracts[0]!.type).toBe('web');
    expect(r.state.offers.every((o) => o.type === 'web')).toBe(true);
    expect(r.state.income).toEqual(freshIncome());
    expect(r.state.studio).toEqual(createInitialState(6).studio);
    expect(r.state.cables).toEqual([]);
    expect(r.state.entities[0]!.slots![0]!.wear).toBe(0);
    expect(runTicks(r.state, 20).state.tick).toBe(r.state.tick + 20);
  });

  it('a v9 save mid-tutorial keeps its place by step id (the step list changed)', () => {
    // v9 steps: welcome, accept, pickRack, placeRack, addServer, unpause, money, power, heat, progress, done.
    const at = (old: number | null) => {
      const s = stateWith({});
      const r = deserialize(JSON.stringify({ ...s, saveVersion: 9, flags: { ...s.flags, tutorialStep: old } }));
      if (!r.ok) throw new Error(r.reason);
      return r.state.flags.tutorialStep;
    };
    expect(at(null)).toBeNull();
    expect(at(1)).toBe(TUTORIAL_STEPS.indexOf('pickShelf')); // 'accept' is gone; v2.0: racks became shelves
    expect(at(5)).toBe(TUTORIAL_STEPS.indexOf('unpause'));
    expect(at(10)).toBe(TUTORIAL_STEPS.indexOf('done'));
  });

  it('a v9 save drops its rack jobs, job state, ASIC chips and retired achievements', () => {
    const now = stateWith({ seed: 4, tier: 3, racks: [{ x: 1, y: 1, servers: ['basic'] }, { x: 3, y: 1, servers: ['basic'] }, { x: 5, y: 1, servers: ['basic'] }] });
    now.meta.achievements = ['firstContract'];
    const raw = structuredClone(now) as unknown as Record<string, unknown>;
    delete raw.income;
    raw.saveVersion = 9;
    Object.assign(raw, {
      market: { price: 12, history: [11, 12] },
      hosting: { users: 300 },
      botfarm: { heat: 2 },
      training: { progress: 0.5 },
      trading: { pnl: 40 },
      jobIncome: { mining: 5, hosting: 3 },
    });
    raw.meta = { ...(raw.meta as Record<string, unknown>), achievements: ['firstContract', 'fiveNines', 'busted', 'diversified'] };
    const [mining, training, plain] = raw.entities as Record<string, unknown>[];
    Object.assign(mining!, { job: 'mining', build: { cpu: 'standard', mem: 'standard', accel: 'asic', psu: 'standard' } });
    Object.assign(training!, { job: 'training', build: { cpu: 'standard', mem: 'standard', accel: 'gpu', psu: 'standard' } });
    Object.assign(plain!, { job: 'contracts' });
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = r.state;
    expect(s.saveVersion).toBe(SAVE_VERSION);
    const loaded = s as unknown as Record<string, unknown>;
    for (const k of ['market', 'hosting', 'botfarm', 'training', 'trading', 'jobIncome']) expect(loaded).not.toHaveProperty(k);
    for (const e of s.entities) {
      expect(e).not.toHaveProperty('job');
      expect(e.task).toBeUndefined();
      expect(rackRole(e)).toBe('contracts');
    }
    expect(s.entities[0]!.build?.accel).toBe('none');
    expect(s.entities[1]!.build?.accel).toBe('gpu');
    expect(s.entities[2]!.build).toBeUndefined();
    expect(s.income).toEqual(freshIncome());
    expect(s.meta.achievements).toEqual(['firstContract']);
    expect(runTicks(quiet(s), 20).state.tick).toBe(s.tick + 20);
  });

  it('a current save round-trips', () => {
    const s = runTicks(quiet(stateWith({ seed: 2, tier: 2 })), 40).state;
    const r = deserialize(serialize(s));
    expect(r.ok && r.state).toEqual(s);
  });
});
