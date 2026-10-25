// M10: upgrades through the modifier layer (DESIGN §13.4, §13.7, §13.11).
import { describe, expect, it } from 'vitest';
import {
  buyUpgrade,
  cancelPenalty,
  debugTriggerEvent,
  placeEntity,
  repairCost,
  repairServer,
  sellServer,
  type ActionResult,
} from '../src/actions';
import { BALANCE } from '../src/balance';
import { allocate } from '../src/sim/contracts';
import { coolingGrid, heatGrid } from '../src/sim/heat';
import { mods, upgradePrice, type Mods } from '../src/sim/modifiers';
import { drawOf } from '../src/sim/power';
import { tick } from '../src/sim/tick';
import { createInitialState, UPGRADE_IDS, type Contract, type GameState, type Tier, type UpgradeId } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const U = BALANCE.upgrades;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

function withUpgrades(s: GameState, levels: Partial<Record<UpgradeId, number>>): GameState {
  Object.assign(s.upgrades, levels);
  return s;
}

function addContract(s: GameState, compute: number, extra: Partial<Contract> = {}): Contract {
  const c: Contract = {
    id: s.nextId++, client: 'Acme', compute, payPerTick: 10, duration: 500, remaining: 500, satisfaction: 100, acceptedAtTick: 0, spikeTicks: 0, ...extra,
    type: extra.type ?? 'web',
  };
  s.contracts.push(c);
  return c;
}

function quiet(s: GameState): GameState {
  s.events.nextAt = 1e9;
  return s;
}

describe('modifier identity (DESIGN §13.7)', () => {
  it('a fresh state gives exactly the v0.1 numbers', () => {
    const m = mods(createInitialState(1));
    for (const k of ['computeMult', 'heatMult', 'wattsMult', 'coolingMult', 'priceMult', 'electricityMult', 'repairCostMult', 'payMult', 'upgradePriceMult', 'goalMult', 'ddosMult'] as const) {
      expect(m[k], k).toBe(1);
    }
    expect(m.repairTicks).toBe(BALANCE.repair.ticks);
    expect(m.satUnserved).toBe(BALANCE.contracts.satUnserved);
    expect(m.mainsW).toBe(BALANCE.progression.eras[0].mainsW);
  });
});

describe('each upgrade changes only its own numbers', () => {
  const expected: Record<UpgradeId, (n: number) => Partial<Mods>> = {
    psu: (n) => ({ wattsMult: 1 - U.psu.perLevel * n }),
    aisles: (n) => ({ coolingMult: 1 + U.aisles.perLevel * n }),
    overclock: (n) => ({ computeMult: 1 + U.overclock.perLevel * n, heatMult: 1 + U.overclock.heatPerLevel * n }),
    energy: (n) => ({ electricityMult: 1 - U.energy.perLevel * n }),
    bulk: (n) => ({ priceMult: 1 - U.bulk.perLevel * n }),
    oncall: (n) => ({ repairCostMult: 1 - U.oncall.perLevel * n, repairTicks: BALANCE.repair.ticks - U.oncall.ticksPerLevel * n }),
    sales: (n) => ({ payMult: 1 + U.sales.perLevel * n }),
    accounts: (n) => ({ satUnserved: BALANCE.contracts.satUnserved - U.accounts.perLevel * n }),
    filtering: (n) => ({ ddosMult: 1 - U.filtering.perLevel * n }),
    solar: (n) => ({ solarPeakW: U.solar.perLevel * n }),
  };
  for (const id of UPGRADE_IDS) {
    it(id, () => {
      const base = mods(createInitialState(1));
      const n = U[id].max;
      const m = mods(withUpgrades(createInitialState(1), { [id]: n }));
      expect(m).toEqual({ ...base, ...expected[id](n) });
    });
  }
});

describe('upgrades reach the systems', () => {
  it('Efficient PSUs cut server draw (whole watts)', () => {
    const s = stateWith({ racks: [{ x: 0, y: 0, servers: ['basic', 'basic'] }] });
    const before = drawOf(s);
    withUpgrades(s, { psu: 2 });
    expect(drawOf(s)).toBe(2 * Math.round(BALANCE.servers.basic.watts * (1 - 2 * U.psu.perLevel)));
    expect(drawOf(s)).toBeLessThan(before);
  });

  it('Overclocking raises compute in allocation and heat on the tile', () => {
    const s = withUpgrades(stateWith({ racks: [{ x: 1, y: 1, servers: ['basic'] }] }), { overclock: 1 });
    expect(allocate(s).available).toBeCloseTo(BALANCE.servers.basic.compute * (1 + U.overclock.perLevel));
    expect(heatGrid(s)[1 * s.roomCols + 1]).toBeCloseTo(BALANCE.servers.basic.heat * (1 + U.overclock.heatPerLevel));
    // A contract sized to one overclocked Basic is served at level 1 but not at level 0.
    addContract(s, BALANCE.servers.basic.compute * (1 + U.overclock.perLevel));
    expect(allocate(s).servedIds).toHaveLength(1);
    expect(allocate(withUpgrades(s, { overclock: 0 })).servedIds).toHaveLength(0);
  });

  it('Hot/Cold Aisles raise cooling on every covered tile', () => {
    const s = withUpgrades(stateWith({ entities: [{ kind: 'fanWall', x: 2, y: 2 }] }), { aisles: 3 });
    expect(coolingGrid(s)[2 * s.roomCols + 2]).toBeCloseTo(BALANCE.entities.fanWall.cooling * (1 + 3 * U.aisles.perLevel));
  });

  it('Energy Deal lowers the electricity bill', () => {
    const run = (lv: number) => {
      const s = quiet(withUpgrades(stateWith({ racks: [{ x: 0, y: 0, servers: ['basic'] }] }), { energy: lv }));
      return s.cash - tick(s).state.cash;
    };
    expect(run(2)).toBeCloseTo(run(0) * (1 - 2 * U.energy.perLevel));
  });

  it('Bulk Purchasing lowers entity and server prices; the sell refund uses the current price', () => {
    const s = withUpgrades(stateWith({ cash: 10_000, racks: [{ x: 0, y: 0, servers: ['basic'] }] }), { bulk: 2 });
    const price = Math.round(BALANCE.entities.pdu.cost * (1 - 2 * U.bulk.perLevel));
    expect(ok(placeEntity(s, 'pdu', 3, 3)).cash).toBe(10_000 - price);
    const sold = ok(sellServer(s, s.entities[0]!.id, 0));
    expect(sold.cash - s.cash).toBe(Math.round(Math.round(BALANCE.servers.basic.cost * (1 - 2 * U.bulk.perLevel)) * BALANCE.sellRefund));
  });

  it('On-call Techs make repairs cheaper and shorter', () => {
    const s = withUpgrades(stateWith({ cash: 1000, racks: [{ x: 0, y: 0, servers: [['basic', 'failed']] }] }), { oncall: 2 });
    const cost = repairCost(s, 'basic');
    expect(cost).toBe(Math.round(BALANCE.servers.basic.cost * BALANCE.repair.costFrac * (1 - 2 * U.oncall.perLevel)));
    let r = ok(repairServer(s, s.entities[0]!.id, 0));
    expect(r.cash).toBe(1000 - cost);
    const ticks = BALANCE.repair.ticks - 2 * U.oncall.ticksPerLevel;
    for (let i = 0; i < ticks; i++) {
      expect(r.entities[0]!.slots![0]!.status).toBe('repairing');
      r = tick(quiet(r)).state;
    }
    expect(r.entities[0]!.slots![0]!.status).toBe('online');
  });

  it('Sales Team pays more at payout, bonus and penalty included', () => {
    const s = quiet(withUpgrades(stateWith({ racks: [{ x: 0, y: 0, servers: ['basic'] }] }), { sales: 2 }));
    s.power.draw = 0; // stepCosts uses last tick's draw; keep this tick's cash change pure pay
    const c = addContract(s, 10, { remaining: 1 });
    const mult = 1 + 2 * U.sales.perLevel;
    const next = tick(s).state;
    const electricity = next.power.draw * BALANCE.power.electricityPerW;
    expect(next.lifetimeEarnings).toBeCloseTo(c.payPerTick * mult * (1 + BALANCE.contracts.completeBonusTicks));
    expect(next.cash - s.cash + electricity).toBeCloseTo(c.payPerTick * mult * (1 + BALANCE.contracts.completeBonusTicks));
    expect(cancelPenalty(s, c)).toBeCloseTo(BALANCE.contracts.cancelPenaltyTicks * c.payPerTick * mult);
  });

  it('Account Managers soften satisfaction loss when unserved', () => {
    const s = quiet(withUpgrades(stateWith({}), { accounts: 3 }));
    addContract(s, 10);
    expect(tick(s).state.contracts[0]!.satisfaction).toBe(100 - (BALANCE.contracts.satUnserved - 3 * U.accounts.perLevel));
  });

  it('Power Flicker is still exactly 2 ticks offline with On-call Techs maxed (E1)', () => {
    const s = quiet(withUpgrades(stateWith({ racks: [{ x: 0, y: 0, servers: ['basic'] }] }), { oncall: U.oncall.max }));
    addContract(s, 10);
    let st = ok(debugTriggerEvent(s, 'flicker'));
    const served: boolean[] = [];
    for (let i = 0; i < 3; i++) {
      const before = st.contracts[0]!.satisfaction;
      st = tick(st).state;
      served.push(st.contracts[0]!.satisfaction > before);
    }
    expect(served).toEqual([false, false, true]);
  });
});

describe('buying upgrades (decision UP1)', () => {
  it('prices follow round(base × growth^level)', () => {
    const s = stateWith({});
    for (let lv = 0; lv < U.sales.max; lv++) {
      s.upgrades.sales = lv;
      expect(upgradePrice(s, 'sales')).toBe(Math.round(U.sales.base * U.sales.growth ** lv));
    }
  });

  it('charges the price, adds a level, and never mutates its input', () => {
    const s = deepFreeze(stateWith({ tier: 2, cash: 1e6 }));
    const next = ok(buyUpgrade(s, 'psu'));
    expect(next.upgrades.psu).toBe(1);
    expect(next.cash).toBe(1e6 - U.psu.base);
    expect(s.upgrades.psu).toBe(0);
  });

  it('rejects below its tier, at max level and without the cash', () => {
    expect(buyUpgrade(stateWith({ tier: (U.sales.tier - 1) as Tier, cash: 1e9 }), 'sales').ok).toBe(false);
    expect(buyUpgrade(withUpgrades(stateWith({ tier: 3, cash: 1e9 }), { oncall: U.oncall.max }), 'oncall').ok).toBe(false);
    expect(buyUpgrade(stateWith({ tier: 2, cash: U.psu.base - 1 }), 'psu').ok).toBe(false);
  });

  it('updates the shown power draw straight away (paused game)', () => {
    const s = stateWith({ tier: 2, cash: 1e6, racks: [{ x: 0, y: 0, servers: ['basic'] }] });
    s.power.draw = drawOf(s);
    expect(ok(buyUpgrade(s, 'psu')).power.draw).toBeLessThan(s.power.draw);
  });
});
