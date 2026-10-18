// M26: the Founder Skill Tree (DESIGN §17.2, §17.5, decisions ST1, ST2).
import { describe, expect, it } from 'vitest';
import { buyPerk, buyPerkError, founderPointsFor, foundCompany, salePoints, sellCompany, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, SAVE_VERSION, serialize } from '../src/save';
import { filteredStrength } from '../src/sim/ddos';
import { mods, partPrice, repairCostOf } from '../src/sim/modifiers';
import { TREE, perkChildren, perkParent, perkReachable } from '../src/sim/skilltree';
import { runTicks, tick } from '../src/sim/tick';
import { createInitialState, freshMeta, PERK_IDS, type GameState, type MetaState, type PerkId } from '../src/state';
import { stateWith } from './helpers';

const PK = BALANCE.perks;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** A sold company with plenty of ◆ (so perks can be bought). */
function between(perks: Partial<Record<PerkId, number>> = {}): GameState {
  const s = stateWith({ tier: 4, lifetime: 200_000 });
  Object.assign(s.meta.perks, perks);
  const sold = ok(sellCompany(s));
  sold.meta.founderPoints = 1_000;
  return sold;
}

function metaWith(perks: Partial<Record<PerkId, number>>): MetaState {
  const m = freshMeta();
  Object.assign(m.perks, perks);
  return m;
}

describe('tree shape', () => {
  it('every node has a known parent, no cycles, and four branches under the root', () => {
    for (const id of PERK_IDS) {
      expect(TREE[id].id).toBe(id);
      let cur: PerkId | null = id;
      for (let depth = 0; cur !== null; depth++) {
        expect(depth).toBeLessThan(PERK_IDS.length);
        cur = perkParent(cur);
        if (cur !== null) expect(PERK_IDS).toContain(cur);
      }
    }
    expect(perkChildren(null)).toEqual(['seed', 'grid', 'brand', 'autoMaint']);
    expect(PERK_IDS).toHaveLength(19);
  });
});

describe('buying', () => {
  it('a node needs its parent first', () => {
    const s = between();
    expect(buyPerkError(s, 'investors')).toMatch(/Needs Seed Funding/);
    expect(perkReachable(s, 'investors')).toBe(false);
    const withSeed = ok(buyPerk(s, 'seed'));
    expect(buyPerkError(withSeed, 'investors')).toBeNull();
    expect(ok(buyPerk(withSeed, 'investors')).meta.perks.investors).toBe(1);
  });

  it('levels bought before the tree are grandfathered: they keep working, but more needs the parent', () => {
    const s = between({ fastTrack: 2, brand: 0 });
    expect(mods(s).goalMult).toBeCloseTo(1 - 2 * PK.fastTrack.perLevel);
    expect(buyPerkError(s, 'fastTrack')).toMatch(/Needs Brand Recognition/);
  });
});

describe('new node effects reach their systems', () => {
  it('Venture Fund raises rack-job income, not contract pay', () => {
    const plain = stateWith({ tier: 3, racks: [{ x: 2, y: 2, servers: ['basic', 'basic'] }] });
    plain.entities[0]!.job = 'science';
    plain.events.nextAt = 1e9;
    plain.ddos.nextAt = 1e9;
    const funded = structuredClone(plain);
    funded.meta.perks.ventureFund = 3;
    const a = tick(plain).state.jobIncome.science;
    const b = tick(funded).state.jobIncome.science;
    expect(b).toBeCloseTo(a * (1 + 3 * PK.ventureFund.perLevel));
    expect(mods(funded).payMult).toBe(mods(plain).payMult);
  });

  it('Solar Subsidies, Cooling Research, Client Relations, Silicon Partners and Hardened Network', () => {
    const s = stateWith({ tier: 6 });
    const base = mods(s);
    Object.assign(s.meta.perks, { greenEnergy: 2, coolingResearch: 3, slaGrace: 1, siliconPartners: 2, hardened: 4 });
    const m = mods(s);
    expect(m.electricityMult).toBeCloseTo(base.electricityMult * (1 - 2 * PK.greenEnergy.perLevel));
    expect(m.coolingMult).toBeCloseTo(base.coolingMult * (1 + 3 * PK.coolingResearch.perLevel));
    expect(m.satUnserved).toBeCloseTo(base.satUnserved * (1 - PK.slaGrace.perLevel));
    expect(partPrice(s, 'blade', 'accel', 'gpu')).toBe(Math.round(BALANCE.servers.blade.cost * BALANCE.parts.accel.gpu.costFrac * (1 - 2 * PK.siliconPartners.perLevel)));
    expect(filteredStrength(100, m)).toBeCloseTo(100 * (1 - 4 * PK.hardened.perLevel));
  });

  it('Golden Parachute adds ◆ to a sale', () => {
    const s = stateWith({ tier: 4, lifetime: 1_000_000 });
    const base = founderPointsFor(s.lifetimeEarnings);
    expect(salePoints(s)).toBe(base);
    s.meta.perks.goldenParachute = 2;
    expect(salePoints(s)).toBe(Math.floor(base * (1 + 2 * PK.goldenParachute.perLevel)));
    expect(ok(sellCompany(s)).meta.founderPoints).toBe(salePoints(s));
  });

  it('Prefab Datacenter widens the starting room; Head Start starts at Tier 2', () => {
    const s = createInitialState(3, metaWith({ prefab: 2, headStart: 1 }));
    expect(s.roomCols).toBe(BALANCE.start.cols + 2 * PK.prefab.perLevel);
    expect(s.temps).toHaveLength(s.roomCols * s.roomRows);
    expect(s.tier).toBe(2);
    expect(runTicks(s, 30).state.tick).toBe(30);
    // The next company founded from a profile with these skills gets them too.
    const sold = between({ prefab: 1, headStart: 1 });
    const next = ok(foundCompany(sold));
    expect(next.roomCols).toBe(BALANCE.start.cols + PK.prefab.perLevel);
    expect(next.tier).toBe(2);
  });

  it('Insurance cuts police-raid fines', () => {
    const farm = (insurance: number) => {
      const s = stateWith({ seed: 2, tier: 3, cash: 100_000, racks: [{ x: 2, y: 2, servers: ['basic', 'basic', 'basic', 'basic'] }] });
      s.entities[0]!.job = 'botfarm';
      s.meta.perks.insurance = insurance;
      s.botfarm.suspicion = BALANCE.botfarm.maxSuspicion;
      s.tick = BALANCE.time.ticksPerDay - 1;
      s.events.nextAt = 1e9;
      s.ddos.nextAt = 1e9;
      return s;
    };
    // Find a seed where the day-boundary raid happens, then compare fines with and without Insurance.
    for (let seed = 1; seed <= 40; seed++) {
      const a = farm(0);
      a.rng = createInitialState(seed).rng;
      const b = structuredClone(a);
      b.meta.perks.insurance = 2;
      const ra = tick(a).state;
      if (ra.botfarm.raids !== 1) continue;
      const rb = tick(b).state;
      expect(rb.botfarm.raids).toBe(1);
      // Same income and power bill in both; only the fine differs, by the Insurance share of it.
      const fine = BALANCE.botfarm.fineTicks * ra.jobIncome.botfarm;
      expect(rb.cash - ra.cash).toBeCloseTo(fine * 2 * PK.insurance.perLevel);
      return;
    }
    throw new Error('no raid in 40 seeds');
  });
});

describe('Maintenance Crew auto-repair (ST2)', () => {
  function broken(cash: number, autoMaint: number): GameState {
    const s = stateWith({ cash, racks: [{ x: 2, y: 2, servers: [['basic', 'failed'], 'basic', ['basic', 'failed']] }] });
    s.meta.perks.autoMaint = autoMaint;
    s.events.nextAt = 1e9;
    return s;
  }

  it('repairs failed servers lowest id first while cash covers it', () => {
    const one = repairCostOf(broken(0, 1), 'basic');
    const s = broken(one + 10, 1); // the power bill is paid before the timers step
    const next = tick(s).state;
    const slots = next.entities[0]!.slots!;
    expect(slots[0]!.status).toBe('repairing');
    expect(slots[2]!.status).toBe('failed');
    expect(next.cash).toBeGreaterThanOrEqual(0);
  });

  it('a repair it starts takes exactly the repair time', () => {
    let s = tick(broken(100_000, 1)).state;
    for (let i = 0; i < mods(s).repairTicks - 1; i++) {
      s = tick(s).state;
      expect(s.entities[0]!.slots![0]!.status).toBe('repairing');
    }
    s = tick(s).state;
    expect(s.entities[0]!.slots![0]!.status).toBe('online');
  });

  it('does nothing without the skill; levels 2–3 make repairs cheaper', () => {
    expect(tick(broken(100_000, 0)).state.entities[0]!.slots![0]!.status).toBe('failed');
    const lv3 = broken(0, 3);
    expect(repairCostOf(lv3, 'basic')).toBe(Math.round(repairCostOf(broken(0, 1), 'basic') * (1 - 2 * PK.autoMaint.perLevel)) );
  });
});

describe('save v4 → v5 (SV6)', () => {
  it('adds the new skills at 0 and keeps the old levels', () => {
    const s = stateWith({});
    Object.assign(s.meta.perks, { investors: 3, seed: 2 });
    const raw = JSON.parse(serialize(s)) as { saveVersion: number; meta: { perks: Record<string, number> } };
    raw.saveVersion = 4;
    for (const id of ['ventureFund', 'goldenParachute', 'greenEnergy', 'prefab', 'siliconPartners', 'coolingResearch', 'slaGrace', 'autoMaint', 'hardened', 'insurance', 'headStart']) {
      delete raw.meta.perks[id];
    }
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state.saveVersion).toBe(SAVE_VERSION);
    expect(r.state.meta.perks.investors).toBe(3);
    expect(r.state.meta.perks.headStart).toBe(0);
    expect(Object.keys(r.state.meta.perks).sort()).toEqual([...PERK_IDS].sort());
  });
});
