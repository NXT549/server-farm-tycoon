// M16: client types and partial service (DESIGN §14.3, §14.7; decisions C6, C7).
import { describe, expect, it } from 'vitest';
import { acceptOffer } from '../src/actions';
import { BALANCE } from '../src/balance';
import { allocate, contractNeed, generateOffer, openClientTypes, streamingMult } from '../src/sim/contracts';
import { runTicks, tick } from '../src/sim/tick';
import { type ClientType, type Contract, type GameState } from '../src/state';
import { stateWith } from './helpers';

const CT = BALANCE.clientTypes;
const C = BALANCE.contracts;

/** Quiet state with `n` online Basic servers on a Contracts rack. */
function withServers(n: number, seed = 1): GameState {
  const s = stateWith({ seed, racks: [{ x: 1, y: 1, servers: Array.from({ length: n }, () => 'basic' as const) }] });
  s.events.nextAt = 1e9;
  s.entities.push({ id: s.nextId++, kind: 'substation', x: 8, y: 5 });
  return s;
}

function add(s: GameState, type: ClientType, compute: number, extra: Partial<Contract> = {}): Contract {
  const c: Contract = {
    id: s.nextId++, client: type, type, compute, payPerTick: 10, duration: 500, remaining: 500, satisfaction: 100, acceptedAtTick: 0, spikeTicks: 0, ...extra,
  };
  s.contracts.push(c);
  return c;
}

const basic = BALANCE.servers.basic.compute;

describe('partial service (C7)', () => {
  it('pays for the share served and costs satisfaction in proportion to the shortfall', () => {
    const s = withServers(1); // 10 compute
    const c = add(s, 'web', 2 * basic); // half served
    s.power.draw = 0;
    const next = tick(s).state;
    expect(next.lifetimeEarnings).toBeCloseTo(c.payPerTick * 0.5);
    expect(next.contracts[0]!.satisfaction).toBeCloseTo(100 - C.satUnserved * 0.5);
  });

  it('uptime and the daily bonus only count full service', () => {
    const s = withServers(1);
    add(s, 'web', basic + 5);
    const day = runTicks(s, BALANCE.time.ticksPerDay).state;
    expect(day.uptimeHistory.every((x) => !x)).toBe(true);
    expect(day.reputation).toBe(s.reputation);
  });
});

describe('client types (C6)', () => {
  it('Research Batch never loses satisfaction and is served after everyone else', () => {
    const s = withServers(1);
    const r = add(s, 'research', basic, { acceptedAtTick: 0 });
    const w = add(s, 'web', basic, { acceptedAtTick: 5 }); // younger, but strict clients come first
    const alloc = allocate(s);
    expect(alloc.fraction[w.id]).toBe(1);
    expect(alloc.fraction[r.id]).toBe(0);
    expect(runTicks(s, 30).state.contracts.find((c) => c.id === r.id)!.satisfaction).toBe(100);
  });

  it('Fintech loses satisfaction strictness× as fast', () => {
    const s = withServers(0);
    add(s, 'fintech', basic);
    expect(tick(s).state.contracts[0]!.satisfaction).toBeCloseTo(100 - C.satUnserved * CT.fintech.strictness);
  });

  it('Fintech offers need a UPS to accept', () => {
    const s = withServers(1);
    s.tier = 3;
    s.offers = [{ id: 7000, client: 'Fin', type: 'fintech', compute: 10, payPerTick: 9, duration: 100 }];
    const r = acceptOffer(s, 7000);
    expect(!r.ok && r.reason).toMatch(/UPS/);
    s.entities.push({ id: s.nextId++, kind: 'ups', x: 6, y: 4 });
    expect(acceptOffer(s, 7000).ok).toBe(true);
  });

  it('Streaming peaks in the evening and dips at night', () => {
    const ST = BALANCE.streaming;
    expect(streamingMult(ST.eveningFrom)).toBe(ST.eveningMult);
    expect(streamingMult(ST.nightUntil - 1)).toBe(ST.nightMult);
    expect(streamingMult(12)).toBe(1);
    const s = withServers(0);
    const c = add(s, 'streaming', 20);
    expect(contractNeed(c, ST.eveningFrom)).toBe(Math.ceil(20 * ST.eveningMult));
    expect(contractNeed(c, 0)).toBe(Math.ceil(20 * ST.nightMult));
    expect(contractNeed(c, 12)).toBe(20);
    expect(contractNeed({ ...c, type: 'web' }, ST.eveningFrom)).toBe(20);
  });

  it('open by tier, and generated offers use only open types with their pay rate', () => {
    expect(openClientTypes(stateWith({ tier: 1 }))).toEqual(['web']);
    expect(openClientTypes(stateWith({ tier: 2 })).sort()).toEqual(['research', 'streaming', 'web']);
    expect(openClientTypes(stateWith({ tier: 3 })).sort()).toEqual(['fintech', 'research', 'streaming', 'web']);
    const s = stateWith({ seed: 12, tier: 3 });
    s.reputation = 40;
    const seen = new Set<ClientType>();
    for (let i = 0; i < 300; i++) {
      const o = generateOffer(s);
      seen.add(o.type);
      const rate = o.payPerTick / o.compute;
      expect(rate).toBeGreaterThanOrEqual(C.rateMin * CT[o.type].rate - 0.01);
      expect(rate).toBeLessThanOrEqual(C.rateMax * CT[o.type].rate + 0.01);
    }
    expect([...seen].sort()).toEqual(['fintech', 'research', 'streaming', 'web']);
  });

  it('Tier 1 offers are all Web Host', () => {
    const s = stateWith({ seed: 3 });
    for (let i = 0; i < 50; i++) expect(generateOffer(s).type).toBe('web');
  });
});
