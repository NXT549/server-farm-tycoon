// M18: DDoS attacks and defence (DESIGN §15.2, §15.5).
import { describe, expect, it } from 'vitest';
import { debugDdos, placeEntity } from '../src/actions';
import { BALANCE } from '../src/balance';
import { allocate } from '../src/sim/contracts';
import { ddosFactor, ddosLeak, defenceOf, filteredStrength, publicCompute } from '../src/sim/ddos';
import { mods } from '../src/sim/modifiers';
import { runTicks, tick } from '../src/sim/tick';
import { hostingCompute, miningIncome } from '../src/sim/workloads';
import { type Contract, type GameState, type Job, type ServerKind, type Tier } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const D = BALANCE.ddos;
const BASIC = BALANCE.servers.basic.compute;

/** Quiet state (no random events) with racks of 4 online servers doing the given jobs. */
function company(jobs: Job[], opts: { tier?: Tier; kind?: ServerKind; seed?: number; firewalls?: number } = {}): GameState {
  const kind = opts.kind ?? 'basic';
  const s = stateWith({
    seed: opts.seed ?? 1,
    tier: opts.tier ?? 5,
    racks: jobs.map((_, i) => ({ x: 2 + 2 * i, y: 2, servers: [kind, kind, kind, kind] })),
  });
  jobs.forEach((job, i) => (s.entities[i]!.job = job));
  s.entities.push({ id: s.nextId++, kind: 'substation', x: 9, y: 5 }, { id: s.nextId++, kind: 'ups', x: 9, y: 4 });
  // One Chiller covers every rack, so heat never interferes.
  s.entities.push({ id: s.nextId++, kind: 'chiller', x: 4, y: 4 });
  for (let i = 0; i < (opts.firewalls ?? 0); i++) s.entities.push({ id: s.nextId++, kind: 'firewall', x: i, y: 0 });
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  return s;
}

function attack(s: GameState, strength: number, ticksLeft = 6): GameState {
  const d = structuredClone(s);
  d.ddos.active = { strength, ticksLeft, leaked: false, worst: 0 };
  return d;
}

const contract = (id: number, compute: number): Contract => ({
  id, client: `C${id}`, type: 'web', compute, payPerTick: compute / 2, duration: 500, remaining: 500, satisfaction: 100, acceptedAtTick: 0, spikeTicks: 0,
});

describe('scheduling (own RNG stream)', () => {
  it('nothing is scheduled below Tier 2', () => {
    const s = stateWith({ seed: 3 });
    const out = runTicks(s, 300).state;
    expect(out.ddos.nextAt).toBe(0);
    expect(out.ddos.attacks).toBe(0);
  });

  it('from Tier 2 the first attack is scheduled firstMin–firstMax ticks out', () => {
    const s = stateWith({ seed: 3, tier: 2 });
    const next = tick(s).state;
    expect(next.ddos.nextAt).toBeGreaterThanOrEqual(1 + D.firstMin);
    expect(next.ddos.nextAt).toBeLessThanOrEqual(1 + D.firstMax);
  });

  it('never touches the main RNG stream', () => {
    const s = stateWith({ seed: 8, tier: 3 });
    const off = structuredClone(s);
    off.ddos.nextAt = 1e9;
    const a = runTicks(s, 400).state;
    const b = runTicks(off, 400).state;
    expect(a.ddos.attacks).toBeGreaterThan(0);
    expect(a.rng).toEqual(b.rng);
    expect(a.events.nextAt).toBe(b.events.nextAt);
  });

  it('is deterministic per seed', () => {
    const a = runTicks(company(['contracts'], { seed: 5 }), 1).state;
    a.ddos.nextAt = 0;
    const x = runTicks(a, 500).state;
    const y = runTicks(a, 500).state;
    expect(x.ddos).toEqual(y.ddos);
  });
});

describe('warning, start and duration', () => {
  it('warns warnTicks ahead, then attacks for exactly its duration', () => {
    let s = company(['contracts']);
    s.ddos.nextAt = s.tick + 10;
    const warnAt = 10 - D.warnTicks;
    for (let i = 1; i < warnAt; i++) s = tick(s).state;
    expect(s.ddos.incoming).toBeNull();
    const warned = tick(s);
    s = warned.state;
    expect(s.ddos.incoming?.startsAt).toBe(10);
    expect(warned.events.some((e) => e.type === 'toast' && /Threat intel/.test(e.text))).toBe(true);
    for (let i = 0; i < D.warnTicks - 1; i++) s = tick(s).state;
    expect(s.ddos.active).toBeNull();
    s = tick(s).state;
    const a = s.ddos.active;
    expect(a).not.toBeNull();
    if (!a) return;
    expect(a.ticksLeft).toBeGreaterThanOrEqual(D.durationMin);
    expect(a.ticksLeft).toBeLessThanOrEqual(D.durationMax);
    expect(s.ddos.attacks).toBe(1);
    expect(s.ddos.nextAt).toBeGreaterThanOrEqual(10 + D.gapMin);
    // In force for exactly N compute ticks (T1).
    const n = a.ticksLeft;
    s = runTicks(s, n - 1).state;
    expect(s.ddos.active).not.toBeNull();
    s = tick(s).state;
    expect(s.ddos.active).toBeNull();
  });

  it('rolls strength from public compute: fracMin–fracMax of it, at least minStrength', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = company(['contracts', 'contracts', 'mining'], { seed });
      s.ddos.attacks = 1; // past the first-attack probe
      const pub = publicCompute(s);
      expect(pub).toBe(8 * BASIC);
      const r = debugDdos(s);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const st = r.state.ddos.incoming?.strength ?? -1;
      expect(st).toBeGreaterThanOrEqual(Math.max(D.minStrength, Math.round(pub * D.fracMin)));
      expect(st).toBeLessThanOrEqual(Math.round(pub * D.fracMax));
    }
  });

  it("a company's first attack is a half-strength probe", () => {
    for (let seed = 1; seed <= 10; seed++) {
      const first = company(['contracts', 'contracts', 'contracts'], { seed });
      const later = structuredClone(first);
      later.ddos.attacks = 1;
      const a = debugDdos(first);
      const b = debugDdos(later);
      if (!a.ok || !b.ok) throw new Error('debugDdos failed');
      // Same roll on the same stream, so the probe is exactly the later attack × firstMult (before rounding).
      expect(a.state.ddos.incoming!.strength).toBeLessThanOrEqual(Math.max(D.minStrength, Math.ceil(b.state.ddos.incoming!.strength * D.firstMult)));
    }
  });

  it('debug trigger works below Tier 2 and attacks after warnTicks', () => {
    const s = company(['contracts'], { tier: 1 });
    const r = debugDdos(s);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    let d = runTicks(r.state, D.warnTicks - 1).state;
    expect(d.ddos.active).toBeNull();
    d = tick(d).state;
    expect(d.ddos.active).not.toBeNull();
  });
});

describe('defence', () => {
  it('Firewalls and DDoS Shield compute absorb attack units', () => {
    const s = company(['contracts', 'shield'], { firewalls: 2 });
    expect(defenceOf(s)).toBe(2 * D.firewallAbsorb + 4 * BASIC * D.shieldPerCompute);
  });

  it('Traffic Filtering shrinks every attack', () => {
    const s = company(['contracts']);
    s.upgrades.filtering = 3;
    expect(filteredStrength(100, mods(s))).toBeCloseTo(100 * (1 - 3 * BALANCE.upgrades.filtering.perLevel));
  });

  it('a leak scales contract and hosting compute, but not mining', () => {
    const s = attack(company(['contracts', 'hosting', 'mining']), 40);
    const pub = publicCompute(s);
    expect(pub).toBe(8 * BASIC);
    expect(ddosLeak(s)).toBe(40);
    const f = ddosFactor(s);
    expect(f).toBeCloseTo(1 - 40 / pub);
    expect(allocate(s).available).toBeCloseTo(4 * BASIC * f);
    expect(hostingCompute(s)).toBeCloseTo(4 * BASIC * f);
    expect(miningIncome(s)).toBeCloseTo(miningIncome(company(['contracts', 'hosting', 'mining'])));
  });

  it('a big enough leak knocks public compute out entirely', () => {
    const s = attack(company(['contracts']), 1000);
    expect(ddosFactor(s)).toBe(0);
    expect(allocate(s).available).toBe(0);
  });

  it('under-served contracts lose satisfaction during a leak (partial service)', () => {
    const s = attack(company(['contracts']), 20);
    s.contracts.push(contract(900, 4 * BASIC));
    const next = tick(deepFreeze(s)).state;
    expect(next.contracts[0]!.satisfaction).toBeLessThan(100);
  });

  it('a leak resets the HFT streak', () => {
    let s = company(['trading'], { kind: 'pro' });
    s = runTicks(s, 20).state;
    expect(s.trading.streak).toBe(20);
    s = tick(attack(s, 50)).state;
    expect(s.trading.streak).toBe(0);
  });
});

describe('outcome', () => {
  it('a fully absorbed attack is repelled: +rep', () => {
    const s = attack(company(['contracts'], { firewalls: 2 }), 2 * D.firewallAbsorb, 4);
    const out = runTicks(s, 4);
    expect(out.state.ddos.active).toBeNull();
    expect(out.state.ddos.repelled).toBe(1);
    expect(out.state.reputation).toBeCloseTo(s.reputation + D.repRepelled);
    expect(out.events.some((e) => e.type === 'toast' && /repelled/.test(e.text))).toBe(true);
  });

  it('an attack on a company with no public services hits nothing and says so', () => {
    const s = attack(company(['mining']), 30, 3);
    const out = runTicks(s, 3);
    expect(out.state.ddos.repelled).toBe(0);
    expect(out.events.some((e) => e.type === 'toast' && /hit nothing/.test(e.text))).toBe(true);
  });

  it('a leaking attack gives no rep and reports its worst share', () => {
    const s = attack(company(['contracts']), 20, 4);
    const out = runTicks(s, 4);
    expect(out.state.ddos.repelled).toBe(0);
    expect(out.state.reputation).toBe(s.reputation);
    expect(out.events.some((e) => e.type === 'toast' && /knocked out 50%/.test(e.text))).toBe(true);
  });
});

describe('Firewall entity', () => {
  it('needs its licence at Tier 2, then draws power and never trips', () => {
    const s = stateWith({ tier: 2, cash: 50_000 });
    expect(placeEntity(s, 'firewall', 0, 0).ok).toBe(false);
    const lic = stateWith({ tier: 2, cash: 50_000, licences: ['firewall'] });
    const r = placeEntity(lic, 'firewall', 0, 0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.power.draw).toBe(BALANCE.entities.firewall.watts);
    expect(defenceOf(r.state)).toBe(D.firewallAbsorb);
  });
});
