// M12: rebirth and Founder Perks (DESIGN §13.5, §13.11; decisions RB1–RB4).
import { describe, expect, it } from 'vitest';
import {
  abandonCompany,
  buyPerk,
  debugTierUp,
  foundCompany,
  founderPointsFor,
  nextPointAt,
  placeEntity,
  sellCompany,
  type ActionResult,
} from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { contractSlots } from '../src/sim/contracts';
import { mods, perkPrice } from '../src/sim/modifiers';
import { tierGoals } from '../src/sim/progression';
import { runTicks, tick } from '../src/sim/tick';
import { createRng } from '../src/rng';
import { createInitialState, freshMeta, kitUpTo, type GameState } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const R = BALANCE.rebirth;
const PK = BALANCE.perks;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

/** A running Tier 4 company with some history, ready to sell. */
function sellable(lifetime = 100_000): GameState {
  const s = stateWith({ seed: 21, tier: R.minTier as 4, cash: 12_345, lifetime, tech: ['ups', 'pro'], racks: [{ x: 1, y: 1, servers: ['basic'] }] });
  s.upgrades.psu = 2;
  s.reputation = 60;
  s.contractsCompleted = 30;
  s.flags.hintsDismissed = true;
  return s;
}

describe('Founder Points (RB1)', () => {
  it('= floor(sqrt(run lifetime / divisor))', () => {
    for (const lifetime of [0, 2_499, 2_500, 100_000, 250_000, 1_000_000, 2_500_000]) {
      expect(founderPointsFor(lifetime)).toBe(Math.floor(Math.sqrt(lifetime / R.pointsDivisor)));
    }
    expect(founderPointsFor(R.pointsDivisor * 36)).toBe(6);
  });

  it('nextPointAt is the first lifetime that earns one more point', () => {
    for (const lifetime of [0, 50_000, 99_999, 100_000]) {
      const at = nextPointAt(lifetime);
      expect(founderPointsFor(at)).toBe(founderPointsFor(lifetime) + 1);
      expect(founderPointsFor(at - 1)).toBe(founderPointsFor(lifetime));
    }
  });
});

describe('selling the company', () => {
  it('rejects below Tier 4 and while already between runs', () => {
    expect(sellCompany(stateWith({ tier: (R.minTier - 1) as 3, lifetime: 1e6 })).ok).toBe(false);
    const sold = ok(sellCompany(sellable()));
    expect(sellCompany(sold).ok).toBe(false);
  });

  it('banks ◆ and lifetime, pauses, and stops the sim until the next company', () => {
    const s = deepFreeze(sellable(250_000));
    s.meta; // frozen input must survive
    const sold = ok(sellCompany(s));
    expect(sold.meta.founderPoints).toBe(founderPointsFor(250_000));
    expect(sold.meta.totalLifetime).toBe(250_000);
    expect(sold.flags.betweenRuns).toBe(true);
    expect(sold.speed).toBe(0);
    expect(tick(sold).state).toBe(sold);
    expect(placeEntity({ ...sold, cash: 1e6 }, 'rack', 5, 5).ok).toBe(false);
  });
});

describe('perks (RB4)', () => {
  it('cost ceil(base × growth^level) and stop at max', () => {
    const s = ok(sellCompany(sellable()));
    s.meta.founderPoints = 1e6;
    let st = s;
    for (let lv = 0; lv < PK.seed.max; lv++) {
      expect(perkPrice(st, 'seed')).toBe(Math.ceil(PK.seed.base * PK.seed.growth ** lv));
      st = ok(buyPerk(st, 'seed'));
    }
    expect(st.meta.perks.seed).toBe(PK.seed.max);
    expect(buyPerk(st, 'seed').ok).toBe(false);
  });

  it('can only be bought between runs, with enough ◆', () => {
    const running = sellable();
    running.meta.founderPoints = 100;
    expect(buyPerk(running, 'seed').ok).toBe(false);
    const sold = ok(sellCompany(sellable()));
    sold.meta.founderPoints = perkPrice(sold, 'brand') - 1;
    expect(buyPerk(sold, 'brand').ok).toBe(false);
    sold.meta.founderPoints += 1;
    const bought = ok(buyPerk(deepFreeze(sold), 'brand'));
    expect(bought.meta.perks.brand).toBe(1);
    expect(bought.meta.founderPoints).toBe(0);
  });

  it('feed the modifier layer: mains, pay, goals, upgrade prices and slots', () => {
    const s = stateWith({});
    Object.assign(s.meta.perks, { grid: 2, investors: 3, fastTrack: 1, bulkDeals: 2, office: 1 });
    const m = mods(s);
    expect(m.mainsW).toBe(BALANCE.progression.eras[0].mainsW + 2 * PK.grid.perLevel);
    expect(m.payMult).toBeCloseTo(1 + 3 * PK.investors.perLevel);
    expect(m.goalMult).toBeCloseTo(1 - PK.fastTrack.perLevel);
    expect(m.upgradePriceMult).toBeCloseTo(1 - 2 * PK.bulkDeals.perLevel);
    expect(contractSlots(s)).toBe(BALANCE.progression.eras[0].slots + PK.office.perLevel);
    const t3 = BALANCE.progression.eras[2];
    expect(tierGoals(s, 3).find((g) => g.kind === 'peakPlayers')!.need).toBe(Math.ceil(t3.goals.peakPlayers * (1 - PK.fastTrack.perLevel)));
  });
});

describe('founding the next company (RB1, RB2)', () => {
  it('keeps meta and dismissed hints, resets everything else, and applies start perks', () => {
    const sold = ok(sellCompany(sellable()));
    Object.assign(sold.meta.perks, { seed: 2, brand: 1, grid: 1 });
    const next = ok(foundCompany(deepFreeze(sold)));
    expect(next.meta).toEqual({ ...sold.meta, runs: sold.meta.runs + 1 });
    expect(next.flags.hintsDismissed).toBe(true);
    expect(next.flags.betweenRuns).toBe(false);
    expect(next.tier).toBe(1);
    expect(next.tick).toBe(0);
    expect(next.speed).toBe(0);
    expect(next.entities).toEqual([]);
    expect(next.tech).toEqual(kitUpTo(next.tier));
    expect(Object.values(next.upgrades).every((n) => n === 0)).toBe(true);
    expect(next.lifetimeEarnings).toBe(0);
    expect(next.contractsCompleted).toBe(0);
    expect(next.cash).toBe(BALANCE.start.cash + 2 * PK.seed.perLevel);
    expect(next.reputation).toBe(BALANCE.start.reputation + PK.brand.perLevel);
    expect(next.power.capacity).toBe(BALANCE.progression.eras[0].mainsW + PK.grid.perLevel);
  });

  it('is deterministic: the same state founds the same company', () => {
    const sold = ok(sellCompany(sellable()));
    const a = ok(foundCompany(sold));
    const b = ok(foundCompany(structuredClone(sold)));
    expect(a).toEqual(b);
    expect(runTicks(a, 100).state).toEqual(runTicks(b, 100).state);
    const other = ok(sellCompany(sellable()));
    other.rng = createRng(999);
    expect(ok(foundCompany(other)).seed).not.toBe(a.seed);
  });

  it('rejects while a company is running', () => {
    expect(foundCompany(sellable()).ok).toBe(false);
  });

  it('Patents keeps the buildings and servers you learned, each ready the day you reach its era (TE3)', () => {
    const sold = ok(sellCompany(sellable()));
    sold.meta.perks.patents = 1;
    sold.tech.push('substation', 'blade');
    const next = ok(foundCompany(sold));
    expect(next.tier).toBe(1);
    expect(next.tech).not.toContain('substation');
    expect(placeEntity({ ...next, cash: 1e6 }, 'substation', 3, 3).ok).toBe(false); // no Substation in the Basement
    expect(next.company.patents).toEqual(expect.arrayContaining(['ups', 'pro', 'substation', 'blade']));
    let s: GameState = { ...next, cash: 1e6 };
    s = ok(debugTierUp(s)); // the Garage
    expect(s.tech).toContain('ups');
    s = ok(debugTierUp(s)); // the Data Hall: no experience needed for what you patented
    expect(s.tech).toEqual(expect.arrayContaining(['pro', 'substation']));
    expect(s.tech).not.toContain('blade'); // that one waits for the Network
  });
});

describe('bankruptcy (RB2)', () => {
  it('keeps meta, allows perks and a new company, and counts the run toward the profile total', () => {
    let s = stateWith({ cash: -1, lifetime: 40_000 });
    s.events.nextAt = 1e9;
    s.meta.founderPoints = 5;
    s.meta.perks.seed = 1;
    s = runTicks(s, BALANCE.economy.bankruptTicks).state;
    expect(s.flags.gameOver).toBe(true);
    expect(s.meta.founderPoints).toBe(5);
    const bought = ok(buyPerk(s, 'grid'));
    const next = ok(foundCompany(bought));
    expect(next.flags.gameOver).toBe(false);
    expect(next.meta.perks).toMatchObject({ seed: 1, grid: 1 });
    expect(next.meta.founderPoints).toBe(5 - perkPrice(s, 'grid'));
    expect(next.meta.totalLifetime).toBe(40_000);
    expect(next.meta.runs).toBe(2);
  });
});

describe('abandoning a company from the menu (decision RB5)', () => {
  it('keeps ◆ and perks, earns nothing, and keeps no tech beyond the kit', () => {
    const s = sellable(90_000);
    s.meta.founderPoints = 3;
    s.meta.perks.investors = 2;
    const next = abandonCompany(deepFreeze(s), 77);
    expect(next.seed).toBe(77);
    expect(next.meta).toMatchObject({ founderPoints: 3, runs: 2, totalLifetime: 90_000 });
    expect(next.meta.perks.investors).toBe(2);
    expect(next.tech).toEqual(kitUpTo(next.tier));
  });
});

describe('win once per profile (RB3)', () => {
  it('shows the win screen the first time, then only a toast and the fastest-$1M stat', () => {
    const first = stateWith({ lifetime: BALANCE.economy.winLifetime });
    first.speed = 1;
    const r1 = tick(first);
    expect(r1.events.some((e) => e.type === 'won')).toBe(true);
    expect(r1.state.meta.wonEver).toBe(true);
    expect(r1.state.meta.fastest1MTicks).toBe(1);

    const later = stateWith({ lifetime: BALANCE.economy.winLifetime });
    later.meta = { ...freshMeta(), wonEver: true, fastest1MTicks: 500, runs: 2 };
    later.speed = 2;
    const r2 = tick(later);
    expect(r2.events.some((e) => e.type === 'won')).toBe(false);
    expect(r2.events.some((e) => e.type === 'toast' && e.text.includes('new record'))).toBe(true);
    expect(r2.state.flags.keepPlaying).toBe(true);
    expect(r2.state.speed).toBe(2);
    expect(r2.state.meta.fastest1MTicks).toBe(1);
  });
});

describe('save round-trips (SV2)', () => {
  it('mid-run with perks, and between runs', () => {
    const mid = createInitialState(4, { ...freshMeta(), runs: 3, founderPoints: 7, perks: { ...freshMeta().perks, seed: 2 } });
    const r1 = deserialize(serialize(runTicks(mid, 30).state));
    expect(r1.ok && r1.state.meta.founderPoints).toBe(7);
    const sold = ok(sellCompany(sellable()));
    const r2 = deserialize(serialize(sold));
    expect(r2.ok && r2.state).toEqual(sold);
    expect(r2.ok && ok(foundCompany(r2.state))).toEqual(ok(foundCompany(sold)));
  });
});
