// M25: server builds, parts per rack (DESIGN §17.1, §17.5, decision SB1). v0.9 (GS5): parts multiply
// compute by the rack's role (contracts / dev / live) instead of the retired v0.3 jobs; ASIC is gone.
import { describe, expect, it } from 'vitest';
import { addServer, fillRack, refitCost, sellServer, sellValue, serverRefund, setRackBuild, setRackBuildError, startGame, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { onlineCompute, rackCompute, roleCompute } from '../src/sim/contracts';
import { heatGrid } from '../src/sim/heat';
import { buildPrice, partDef, partIds, partPrice, placedStats, priceOf, serverPriceIn, serverStats } from '../src/sim/modifiers';
import { drawOf } from '../src/sim/power';
import { runTicks } from '../src/sim/tick';
import { DEFAULT_BUILD, PART_SLOTS, ROLE_IDS, type Entity, type GameState, type Role, type ServerBuild, type Tier } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const P = BALANCE.parts;
const build = (b: Partial<ServerBuild>): ServerBuild => ({ ...DEFAULT_BUILD, ...b });

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** The task part of a rack in `role` (contracts = no task). Only the role matters to placedStats. */
const inRole = (role: Role): Pick<Entity, 'task'> => (role === 'contracts' ? {} : { task: { kind: role, id: 1 } });

/**
 * One rack of `n` basic servers in `role` with `b`, plenty of power, quiet. A dev rack works on a real
 * project, set directly so its servers stay online (setClusterTask would reboot them).
 */
function rack(role: 'contracts' | 'dev', b: Partial<ServerBuild>, n = 4, tier: Tier = 5): GameState {
  let s = stateWith({ tier, cash: 100_000, racks: [{ x: 2, y: 2, servers: Array.from({ length: n }, () => 'basic' as const) }] });
  s.entities.push({ id: s.nextId++, kind: 'substation', x: 9, y: 5 });
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  if (role === 'dev') {
    s = ok(startGame(s, { genre: 'puzzle', size: 'small', model: 'f2p' }));
    s.entities[0]!.task = { kind: 'dev', id: s.studio.projects[0]?.id ?? -1 }; // entities[0] is the rack stateWith placed
    s.cash = 100_000;
  }
  s.entities[0]!.build = build(b); // entities[0] is the rack stateWith placed
  return s;
}

describe('identity', () => {
  it('the default build gives exactly the chassis stats for every role', () => {
    const s = stateWith({ tier: 6 });
    for (const role of ROLE_IDS) {
      for (const kind of ['basic', 'pro', 'blade'] as const) {
        expect(placedStats(s, kind, inRole(role))).toEqual(serverStats(s, kind));
        expect(placedStats(s, kind, { ...inRole(role), build: { ...DEFAULT_BUILD } })).toEqual(serverStats(s, kind));
      }
    }
    expect(buildPrice(s, 'blade', DEFAULT_BUILD)).toBe(0);
  });
});

describe('parts', () => {
  it('each part multiplies watts and heat, and compute by the rack role', () => {
    const s = stateWith({ tier: 6 });
    const base = serverStats(s, 'pro');
    for (const slot of PART_SLOTS) {
      for (const id of partIds(slot)) {
        const def = partDef(slot, id);
        for (const role of ROLE_IDS) {
          const st = placedStats(s, 'pro', { ...inRole(role), build: build({ [slot]: id }) });
          expect(st.watts).toBe(def.watts === 1 ? base.watts : Math.round(base.watts * def.watts));
          expect(st.heat).toBeCloseTo(base.heat * def.heat);
          expect(st.compute).toBeCloseTo(base.compute * (def.compute[role] ?? 1));
        }
      }
    }
  });

  it('GPUs speed up game development but not contracts; Many-Core hosts the most players', () => {
    const s = stateWith({ tier: 6 });
    const c = (role: Role, b: Partial<ServerBuild>) => placedStats(s, 'basic', { ...inRole(role), build: build(b) }).compute;
    expect(c('dev', { accel: 'gpu' })).toBeCloseTo(BALANCE.servers.basic.compute * P.accel.gpu.compute.dev);
    expect(c('contracts', { accel: 'gpu' })).toBe(BALANCE.servers.basic.compute);
    expect(c('dev', { accel: 'gpu' })).toBeGreaterThan(c('dev', { cpu: 'manyCore' }));
    expect(c('live', { cpu: 'manyCore' })).toBeGreaterThan(c('live', { cpu: 'highClock' }));
    expect(c('live', { cpu: 'manyCore' })).toBeGreaterThan(c('live', { accel: 'gpu' }));
  });

  it('rack compute and role compute include the build; a dev rack gives contracts nothing', () => {
    const s = rack('dev', { accel: 'gpu' });
    const per = BALANCE.servers.basic.compute * P.accel.gpu.compute.dev;
    expect(rackCompute(s, s.entities[0]!)).toBeCloseTo(4 * per);
    expect(roleCompute(s, 'dev')).toBeCloseTo(4 * per);
    expect(roleCompute(s, 'contracts')).toBe(0);
    expect(onlineCompute(s)).toBe(0);
    const c = rack('contracts', { cpu: 'highClock' });
    expect(onlineCompute(c)).toBeCloseTo(4 * BALANCE.servers.basic.compute * P.cpu.highClock.compute.contracts);
  });

  it('heat stacks the part with the role: GPUs in a dev rack', () => {
    const plain = rack('dev', {});
    const gpu = rack('dev', { accel: 'gpu' });
    const i = 2 * plain.roomCols + 2;
    expect(heatGrid(gpu)[i]).toBeCloseTo(heatGrid(plain)[i]! * P.accel.gpu.heat);
  });

  it('a dev rack runs hotter than the same rack on contracts (role heatMult)', () => {
    const work = rack('contracts', { cpu: 'highClock' });
    const dev = rack('dev', { cpu: 'highClock' });
    const i = 2 * work.roomCols + 2;
    expect(heatGrid(dev)[i]).toBeCloseTo((heatGrid(work)[i]! * BALANCE.roles.dev.heatMult) / BALANCE.roles.contracts.heatMult);
  });

  it('power draw uses the parts (Titanium saves watts)', () => {
    const plain = rack('contracts', {});
    const ti = rack('contracts', { psu: 'titanium' });
    expect(drawOf(ti)).toBe(4 * Math.round(BALANCE.servers.basic.watts * P.psu.titanium.watts));
    expect(drawOf(ti)).toBeLessThan(drawOf(plain));
  });
});

describe('prices and refunds', () => {
  it('a part costs its share of the chassis price, and a new server in the rack pays for the parts', () => {
    const s = stateWith({ tier: 6 });
    expect(partPrice(s, 'pro', 'accel', 'gpu')).toBe(Math.round(BALANCE.servers.pro.cost * P.accel.gpu.costFrac));
    const r = rack('dev', { accel: 'gpu', psu: 'titanium' }, 1);
    r.licences.push('pro');
    const e = r.entities[0]!;
    const price = serverPriceIn(r, 'pro', e);
    expect(price).toBe(priceOf(r, 'pro') + partPrice(r, 'pro', 'accel', 'gpu') + partPrice(r, 'pro', 'psu', 'titanium'));
    const after = ok(addServer(r, e.id, 'pro'));
    expect(after.cash).toBe(r.cash - price);
  });

  it('fill uses the price with parts', () => {
    const r = rack('contracts', { accel: 'gpu' }, 0);
    const per = serverPriceIn(r, 'basic', r.entities[0]!);
    expect(per).toBe(priceOf(r, 'basic') + partPrice(r, 'basic', 'accel', 'gpu'));
    r.cash = 2 * per + 5;
    const d = ok(fillRack(r, r.entities[0]!.id, 'basic'));
    expect(d.entities[0]!.slots!.filter((x) => x).length).toBe(2);
    expect(d.cash).toBe(5);
  });

  it('selling refunds 50% of the chassis and the parts', () => {
    const r = rack('dev', { accel: 'gpu' }, 1);
    const e = r.entities[0]!;
    const refund = serverRefund(r, 'basic', e);
    expect(refund).toBe(Math.round(priceOf(r, 'basic') * BALANCE.sellRefund) + Math.round(partPrice(r, 'basic', 'accel', 'gpu') * BALANCE.sellRefund));
    expect(ok(sellServer(r, e.id, 0)).cash).toBe(r.cash + refund);
    expect(sellValue(r, e.id)).toBeGreaterThan(Math.round(priceOf(r, 'rack') * BALANCE.sellRefund) + Math.round(priceOf(r, 'basic') * BALANCE.sellRefund));
  });
});

describe('refitting (setRackBuild)', () => {
  it('costs each new part minus 50% of the one it replaces, per server, and reboots the rack', () => {
    const s = deepFreeze(rack('contracts', { cpu: 'highClock' }));
    const target = build({ cpu: 'manyCore', psu: 'titanium' });
    const per =
      partPrice(s, 'basic', 'cpu', 'manyCore') - Math.round(partPrice(s, 'basic', 'cpu', 'highClock') * BALANCE.sellRefund) + partPrice(s, 'basic', 'psu', 'titanium');
    expect(refitCost(s, s.entities[0]!.id, target)).toBe(4 * per);
    const d = ok(setRackBuild(s, s.entities[0]!.id, target));
    expect(d.cash).toBe(s.cash - 4 * per);
    expect(d.entities[0]!.build).toEqual(target);
    expect(d.entities[0]!.slots!.every((x) => x?.status === 'restarting')).toBe(true);
  });

  it('a dev rack keeps its task through a refit', () => {
    const s = deepFreeze(rack('dev', {}));
    const d = ok(setRackBuild(s, s.entities[0]!.id, build({ accel: 'gpu' })));
    expect(d.entities[0]!.task).toEqual(s.entities[0]!.task);
  });

  it('downgrading sells parts back (a negative cost)', () => {
    const s = rack('dev', { accel: 'gpu' });
    const back = refitCost(s, s.entities[0]!.id, DEFAULT_BUILD);
    expect(back).toBe(-4 * Math.round(partPrice(s, 'basic', 'accel', 'gpu') * BALANCE.sellRefund));
    expect(ok(setRackBuild(s, s.entities[0]!.id, { ...DEFAULT_BUILD })).cash).toBe(s.cash - back);
  });

  it('an empty rack changes for free', () => {
    const s = rack('dev', {}, 0);
    expect(refitCost(s, s.entities[0]!.id, build({ accel: 'gpu' }))).toBe(0);
  });

  it('respects part tiers, cash and no-op changes', () => {
    const low = rack('contracts', {}, 4, 2);
    expect(setRackBuildError(low, low.entities[0]!.id, build({ cpu: 'manyCore' }))).toMatch(/Reach/);
    expect(setRackBuildError(low, low.entities[0]!.id, build({ cpu: 'highClock' }))).toBeNull();
    expect(setRackBuildError(low, low.entities[0]!.id, { ...DEFAULT_BUILD })).toMatch(/already/);
    const poor = rack('contracts', {});
    poor.cash = 1;
    expect(setRackBuildError(poor, poor.entities[0]!.id, build({ cpu: 'highClock' }))).toMatch(/cash/);
  });
});

describe('saves', () => {
  it('a rack build survives a save round trip, and the game keeps running', () => {
    const s = runTicks(rack('dev', { accel: 'gpu', mem: 'highMem' }), 10).state;
    expect(s.entities[0]!.task?.kind).toBe('dev');
    expect(s.studio.projects[0]?.work ?? 0).toBeGreaterThan(0); // the GPU build really worked on the game
    const r = deserialize(serialize(s));
    expect(r.ok && r.state).toEqual(s);
  });
});
