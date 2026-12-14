// V24 Part B's economy (M121, DESIGN §31.3): geometric prices, refunds that never pay back more than a purchase cost,
// milestones that double a kind's compute, the bulk buys (server.fill, server.swap), and the big-number guard.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BALANCE, ENTITY_KINDS, type EntityKind, type ServerKind } from '../../content/index';
import { apply, check, createGame, derive, replay, type Game, type GameEvent, type LogEntry } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { safe } from '../../core/ops/num';
import { kindMultOf, milestonesReached, nextMilestone, prevMilestone } from '../../core/queries/milestones';
import { ownedOf, priceOf, priceOfN, refundOf, serverPriceIn, unitPrice } from '../../core/queries/prices';
import { fillPlan, holderOf, swapPlan } from '../../core/queries/servers';
import { serverStats } from '../../core/queries/stats';
import { SCENARIOS, logFile } from '../../tools/bot/golden';
import { gameWith } from './helpers';

const RICH = 1e12;

/** Everything open and plenty of cash: what each test buys is the only thing that limits it. */
function rich(g: Game = createGame(7)): Game {
  g.world.debug.unlockAll = true;
  g.world.cash = RICH;
  touchMods(g.world);
  return g;
}

/** Place `kind` and return its id. */
function put(g: Game, kind: EntityKind, x: number, y: number): number {
  const r = apply(g, { t: 'place', kind, x, y });
  if (!r.ok) throw new Error(`place ${kind} refused: ${JSON.stringify(r.reason)}`);
  return g.world.nextId - 1;
}

function eventsOf(g: Game, c: Parameters<typeof apply>[1]): GameEvent[] {
  const r = apply(g, c);
  if (!r.ok) throw new Error(`${c.t} refused: ${JSON.stringify(r.reason)}`);
  return r.events;
}

describe('geometric prices (DESIGN §31.3)', () => {
  it('make each next machine of a kind dearer by its growth, after Bulk Purchasing', () => {
    const g = rich();
    const m = derive(g).mods;
    const def = BALANCE.entities.rack;
    expect(priceOf(g, 'rack')).toBe(Math.round(def.cost * m.priceMult));
    put(g, 'rack', 1, 1);
    expect(ownedOf(g, 'rack')).toBe(1);
    expect(priceOf(g, 'rack')).toBe(Math.round(def.cost * def.growth * m.priceMult));
    put(g, 'rack', 3, 1);
    expect(priceOf(g, 'rack')).toBe(Math.round(def.cost * def.growth ** 2 * m.priceMult));
  });

  it('charge each unit of a bulk purchase at its own price, the next one charged exactly as quoted', () => {
    const g = rich();
    const quoted = priceOfN(g, 'shelf', 3);
    const before = g.world.cash;
    for (let i = 0; i < 3; i++) {
      const next = priceOf(g, 'shelf');
      const cash = g.world.cash;
      put(g, 'shelf', 1 + 2 * i, 1);
      expect(cash - g.world.cash).toBe(next);
    }
    expect(before - g.world.cash).toBe(quoted);
  });

  it('count every server of a kind, failed ones too, and price a server as its chassis plus the rack parts', () => {
    const g = rich(gameWith({ holders: [{ x: 1, y: 1, servers: ['basic', ['basic', 'failed'], null, null] }] }));
    expect(ownedOf(g, 'basic')).toBe(2);
    const rack = derive(g).holders.find((e) => e.x === 1 && e.y === 1);
    if (!rack) throw new Error('no rack');
    const m = derive(g).mods;
    const price = serverPriceIn(g, 'basic', rack);
    expect(price).toBeGreaterThanOrEqual(unitPrice('basic', 2, m));
    const cash = g.world.cash;
    eventsOf(g, { t: 'server.add', rack: rack.id, kind: 'basic' });
    expect(cash - g.world.cash).toBe(price);
    expect(ownedOf(g, 'basic')).toBe(3);
    // The next one is dearer: three are owned now.
    expect(serverPriceIn(g, 'basic', rack) - price).toBe(unitPrice('basic', 3, m) - unitPrice('basic', 2, m));
  });
});

describe('refunds never beat the price (DESIGN §31.3)', () => {
  const placeable = ENTITY_KINDS.filter((k) => BALANCE.entities[k].cost > 0);

  it.each(placeable)('a %s bought and sold at once loses money, however many are owned', (kind) => {
    const g = rich();
    for (let owned = 0; owned < 4; owned++) {
      const before = g.world.cash;
      const id = put(g, kind, 2 + 2 * owned, 2);
      expect(apply(g, { t: 'sell', id }).ok).toBe(true);
      expect(g.world.cash).toBeLessThan(before);
      put(g, kind, 2 + 2 * owned, 2); // keep one, so the next round prices the next unit
    }
  });

  it('pays sellRefund of the last unit, what buying it back would cost', () => {
    const g = rich();
    put(g, 'rack', 1, 1);
    put(g, 'rack', 3, 1);
    const m = derive(g).mods;
    expect(refundOf(g, 'rack')).toBe(Math.round(unitPrice('rack', 1, m) * BALANCE.sellRefund));
  });

  it('a server bought and sold loses money, and so does a rack sold full of servers', () => {
    const g = rich();
    const rack = put(g, 'rack', 1, 1);
    const before = g.world.cash;
    eventsOf(g, { t: 'server.add', rack, kind: 'blade' });
    eventsOf(g, { t: 'server.sell', rack, slot: 0 });
    expect(g.world.cash).toBeLessThan(before);
    const full = g.world.cash;
    const other = put(g, 'rack', 3, 1);
    eventsOf(g, { t: 'server.fill', scope: { rack: other }, kind: 'blade', count: 'max' });
    eventsOf(g, { t: 'sell', id: other });
    expect(g.world.cash).toBeLessThan(full);
    expect(ownedOf(g, 'blade')).toBe(0);
  });
});

describe('milestones (DESIGN §31.3)', () => {
  it('count the thresholds reached, repeating past the last where a kind has `every`', () => {
    const blade = BALANCE.milestones.kinds.blade;
    const last = blade.at[blade.at.length - 1] ?? 0;
    expect(milestonesReached('tower', 0)).toBe(0);
    expect(milestonesReached('tower', BALANCE.milestones.kinds.tower.at[0])).toBe(1);
    expect(milestonesReached('blade', last)).toBe(blade.at.length);
    expect(milestonesReached('blade', last + blade.every - 1)).toBe(blade.at.length);
    expect(milestonesReached('blade', last + 3 * blade.every)).toBe(blade.at.length + 3);
    expect(nextMilestone('blade', 0)).toBe(blade.at[0]);
    expect(nextMilestone('blade', last)).toBe(last + blade.every);
    expect(prevMilestone('blade', last + blade.every + 1)).toBe(last + blade.every);
    const tower = BALANCE.milestones.kinds.tower.at;
    expect(nextMilestone('tower', tower[tower.length - 1] ?? 0)).toBeNull();
  });

  it('double a kind compute for each threshold, never its power or heat', () => {
    const first = BALANCE.milestones.kinds.basic.at[0];
    const servers: ServerKind[] = new Array<ServerKind>(first).fill('basic');
    const holders = [0, 1, 2].map((i) => ({ x: 1 + 2 * i, y: 1, servers: servers.slice(4 * i, 4 * i + 4) }));
    const g = gameWith({ holders });
    const m = derive(g).mods;
    expect(m.kindMult.basic).toBe(BALANCE.milestones.mult);
    expect(m.kindMult.pro).toBe(1);
    const plain = { ...m, kindMult: kindMultOf({}) };
    expect(serverStats('basic', m).compute).toBe(serverStats('basic', plain).compute * BALANCE.milestones.mult);
    expect(serverStats('basic', m).watts).toBe(serverStats('basic', plain).watts);
    expect(serverStats('basic', m).heat).toBe(serverStats('basic', plain).heat);
  });

  it('report the threshold reached, and lose it when the count falls below', () => {
    const first = BALANCE.milestones.kinds.basic.at[0];
    const g = rich();
    const racks = [put(g, 'rack', 1, 1), put(g, 'rack', 3, 1), put(g, 'rack', 5, 1)];
    let added = 0;
    let event: GameEvent | undefined;
    for (const rack of racks) {
      const n = Math.min(BALANCE.entities.rack.slots, first - added);
      if (n <= 0) break;
      event = eventsOf(g, { t: 'server.fill', scope: { rack }, kind: 'basic', count: n }).find((e) => e.t === 'milestone');
      added += n;
    }
    expect(event).toEqual({ t: 'milestone', kind: 'basic', count: first, mult: BALANCE.milestones.mult, rack: expect.any(Number) as number });
    expect(derive(g).mods.kindMult.basic).toBe(BALANCE.milestones.mult);
    // The fill went holder by holder, so the first rack's first slot holds a Rack Server.
    eventsOf(g, { t: 'server.sell', rack: racks[0] ?? 0, slot: 0 });
    expect(derive(g).mods.kindMult.basic).toBe(1);
  });
});

describe('bulk buys (DESIGN §31.3)', () => {
  it('Max fills every empty slot of the rack, charging the quoted plan to the cent', () => {
    const g = rich();
    const rack = put(g, 'rack', 1, 1);
    const plan = fillPlan(g, { rack }, 'pro', 'max');
    expect(plan.steps.length).toBe(BALANCE.entities.rack.slots);
    const cash = g.world.cash;
    eventsOf(g, { t: 'server.fill', scope: { rack }, kind: 'pro', count: 'max' });
    expect(cash - g.world.cash).toBe(plan.cost);
    expect(holderOf(g.world, rack)?.slots.every((s) => s?.kind === 'pro')).toBe(true);
  });

  it('stops at the count and at the cash', () => {
    const g = rich();
    const rack = put(g, 'rack', 1, 1);
    eventsOf(g, { t: 'server.fill', scope: { rack }, kind: 'basic', count: 1 });
    expect(ownedOf(g, 'basic')).toBe(1);
    g.world.cash = fillPlan(g, { rack }, 'basic', 2).cost;
    eventsOf(g, { t: 'server.fill', scope: { rack }, kind: 'basic', count: 10 });
    expect(ownedOf(g, 'basic')).toBe(3);
    expect(g.world.cash).toBe(0);
  });

  it('fills a cluster holder by holder, lowest id first, and all of the room, skipping holders the kind does not fit', () => {
    const g = rich();
    const a = put(g, 'rack', 1, 1);
    const b = put(g, 'rack', 3, 1);
    const lone = put(g, 'rack', 5, 4);
    const shelf = put(g, 'shelf', 1, 4);
    eventsOf(g, { t: 'link', a, b });
    eventsOf(g, { t: 'server.fill', scope: { cluster: b }, kind: 'basic', count: BALANCE.entities.rack.slots + 1 });
    expect(holderOf(g.world, a)?.slots.every((s) => s?.kind === 'basic')).toBe(true);
    expect(holderOf(g.world, b)?.slots.filter((s) => s !== null).length).toBe(1);
    expect(holderOf(g.world, b)?.slots[0]?.kind).toBe('basic');
    expect(holderOf(g.world, lone)?.slots.some((s) => s !== null)).toBe(false);
    eventsOf(g, { t: 'server.fill', scope: 'all', kind: 'basic', count: 'max' });
    expect(holderOf(g.world, lone)?.slots.every((s) => s?.kind === 'basic')).toBe(true);
    expect(holderOf(g.world, shelf)?.slots.some((s) => s !== null)).toBe(false);
  });

  it('refuses a bad count, a missing holder, a kind the holder does not take, a full scope and an empty purse', () => {
    const g = rich();
    const rack = put(g, 'rack', 1, 1);
    expect(check(g, { t: 'server.fill', scope: { rack }, kind: 'basic', count: 0 })).toEqual({ code: 'badCount' });
    expect(check(g, { t: 'server.fill', scope: { rack }, kind: 'basic', count: 1.5 })).toEqual({ code: 'badCount' });
    expect(check(g, { t: 'server.fill', scope: { rack: 999 }, kind: 'basic', count: 1 })).toEqual({ code: 'noRack' });
    expect(check(g, { t: 'server.fill', scope: { rack }, kind: 'tower', count: 1 })).toEqual({ code: 'wrongHolder', kind: 'tower', holder: 'shelf' });
    eventsOf(g, { t: 'server.fill', scope: { rack }, kind: 'basic', count: 'max' });
    expect(check(g, { t: 'server.fill', scope: { rack }, kind: 'basic', count: 1 })).toEqual({ code: 'holderFull', holder: 'rack' });
    const other = put(g, 'rack', 3, 1);
    g.world.cash = 0;
    const holder = holderOf(g.world, other);
    if (!holder) throw new Error('no rack');
    expect(check(g, { t: 'server.fill', scope: { rack: other }, kind: 'basic', count: 1 })).toEqual({ code: 'noCash', need: serverPriceIn(g, 'basic', holder) });
  });

  it('Upgrade all swaps the oldest first, the refund paid before the price, as far as the cash goes', () => {
    const g = rich();
    const rack = put(g, 'rack', 1, 1);
    eventsOf(g, { t: 'server.fill', scope: { rack }, kind: 'basic', count: 'max' });
    const ids = (holderOf(g.world, rack)?.slots ?? []).map((s) => s?.id ?? 0);
    const two = swapPlan(g, { rack }, 'basic', 'pro');
    expect(two.total).toBe(BALANCE.entities.rack.slots);
    // Cash for exactly the first two swaps, net of their refunds.
    g.world.cash = (two.steps[0]?.net ?? 0) + (two.steps[1]?.net ?? 0);
    eventsOf(g, { t: 'server.swap', scope: { rack }, from: 'basic', to: 'pro' });
    const slots = holderOf(g.world, rack)?.slots ?? [];
    const oldest = [...ids].sort((x, y) => x - y).slice(0, 2);
    for (const [i, s] of slots.entries()) expect(s?.kind).toBe(oldest.includes(ids[i] ?? -1) ? 'pro' : 'basic');
    expect(g.world.cash).toBe(0);
    expect(ownedOf(g, 'pro')).toBe(2);
    expect(ownedOf(g, 'basic')).toBe(BALANCE.entities.rack.slots - 2);
  });

  it('refuses a swap to a kind the holder does not take, to the same kind, or with nothing to swap', () => {
    const g = rich();
    const rack = put(g, 'rack', 1, 1);
    expect(check(g, { t: 'server.swap', scope: { rack }, from: 'basic', to: 'pro' })).toEqual({ code: 'nothingToSwap', kind: 'basic' });
    eventsOf(g, { t: 'server.fill', scope: { rack }, kind: 'basic', count: 1 });
    expect(check(g, { t: 'server.swap', scope: { rack }, from: 'basic', to: 'tower' })).toEqual({ code: 'wrongHolder', kind: 'tower', holder: 'shelf' });
    expect(check(g, { t: 'server.swap', scope: { rack }, from: 'basic', to: 'basic' })).toEqual({ code: 'sameKind' });
    g.world.cash = 0;
    expect(check(g, { t: 'server.swap', scope: { rack }, from: 'basic', to: 'blade' })?.code).toBe('noCash');
  });
});

/** Every number in `x` that is NaN or ±Infinity, by path. */
function nonFinite(x: unknown, path = 'game', out: string[] = []): string[] {
  if (typeof x === 'number') {
    if (!Number.isFinite(x)) out.push(`${path} = ${x}`);
  } else if (Array.isArray(x)) x.forEach((v, i) => nonFinite(v, `${path}[${i}]`, out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) nonFinite(v, `${path}.${k}`, out);
  return out;
}

describe('the big-number guard (DESIGN §31.2)', () => {
  it('clamps where a number is made', () => {
    expect(safe(Number.NaN)).toBe(0);
    expect(safe(Infinity)).toBe(Number.MAX_VALUE);
    expect(safe(-Infinity)).toBe(-Number.MAX_VALUE);
    expect(unitPrice('blade', 1e6, derive(rich()).mods)).toBe(Number.MAX_VALUE);
  });

  it.each(SCENARIOS.filter((sc) => sc.name === 'bot-400d' && sc.seed <= 2).map((sc) => [sc.seed, sc] as const))(
    'leaves no NaN or Infinity in the state over the bot 400 days, seed %i',
    (_seed, sc) => {
      const log = JSON.parse(readFileSync(logFile(sc), 'utf8')) as LogEntry[];
      let days = 0;
      replay({ version: 1, seed: sc.seed, location: sc.location ?? 'hometown', log }, (g) => {
        days += 1;
        expect(nonFinite(g), `day ${days}`).toEqual([]);
      });
      expect(days).toBeGreaterThan(0);
    },
    300_000,
  );
});
