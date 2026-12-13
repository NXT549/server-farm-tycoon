// V22 (DESIGN §28.2): clients are the business. Each runs where it is hosted (a cluster, by one of its holders, or a
// remote site), moves when the player says, and two kinds keep their own rules: your friend's MMO (the anchor) and
// renewals. Commands are applied as the player would; the contracts step is run by itself.
import { describe, expect, it } from 'vitest';
import { BALANCE, DEFAULT_BUILD, ERA_IDS, type EraId } from '../../content/index';
import { apply, check, derive, type Contract, type Game, type Offer } from '../../core/index';
import { touchLayout, touchMods, touchTopology } from '../../core/ops/_rev';
import { generateOffer, offerCeiling } from '../../core/ops/offers';
import { allocate, anchorCap, anchorOf, placeOf, slotsUsed } from '../../core/queries/contracts';
import { stepContracts } from '../../core/systems/contracts';
import { ctxFor, gameWith } from './helpers';

const C = BALANCE.contracts;
const A = C.anchor;
const R = C.renew;

/** Two racks with no cable, so two clusters: one basic server on the first, three on the second. */
function twoRacks(): { g: Game; small: number; big: number } {
  const g = gameWith({ cash: 100_000, holders: [{ x: 2, y: 2, servers: ['basic'] }, { x: 6, y: 2, servers: ['basic', 'basic', 'basic'] }] });
  const [small, big] = Object.values(g.world.entities)
    .filter((e) => e.kind === 'rack')
    .map((e) => e.id);
  if (small === undefined || big === undefined) throw new Error('no racks');
  return { g, small, big };
}

/** Puts an offer on the board, as the board would. */
function offer(g: Game, over: Partial<Offer> = {}): Offer {
  const o: Offer = { id: g.world.nextId++, client: 'Acme Web', type: 'web', compute: 5, payPerTick: 2, duration: 24, ...over };
  g.world.contracts.offers.push(o);
  return o;
}

function mmo(g: Game): Contract {
  const a = anchorOf(g.world);
  if (!a) throw new Error('no MMO');
  return a;
}

const client = (g: Game, id: number): Contract | undefined => g.world.contracts.active.find((c) => c.id === id);

describe('hosting', () => {
  it("starts with your friend's MMO signed, in no slot, with nowhere to run yet", () => {
    const g = gameWith();
    expect(mmo(g)).toMatchObject({ anchor: true, host: null, compute: A.start });
    expect(slotsUsed(g.world)).toBe(0);
    expect(allocate(g).stranded).toContain(mmo(g).id);
    expect(allocate(g).fraction[mmo(g).id] ?? 0).toBe(0);
    expect(check(g, { t: 'client.hostAll' })).toEqual({ code: 'nothingToHost' });
  });

  it('puts a new client where the most compute is spare, and Host all finds the waiting ones a place', () => {
    const { g, big } = twoRacks();
    const o = offer(g);
    const r = apply(g, { t: 'offer.accept', offer: o.id });
    expect(r.ok && r.events).toEqual([{ t: 'client.placed', contract: o.id, client: o.client, host: big, site: null }]);
    expect(client(g, o.id)?.host).toBe(big);
    expect(g.world.progress.exp.accepted).toBe(1);
    // The big rack still has the most spare compute after the web client: the MMO goes there too.
    expect(apply(g, { t: 'client.hostAll' }).ok).toBe(true);
    expect(mmo(g).host).toBe(big);
    expect(check(g, { t: 'client.hostAll' })).toEqual({ code: 'nothingToHost' });
    expect(allocate(g).fraction).toMatchObject({ [o.id]: 1, [mmo(g).id]: 1 });
  });

  it('moves a client and counts the move, and refuses the same host, a missing host or a missing client', () => {
    const { g, small, big } = twoRacks();
    const o = offer(g);
    expect(apply(g, { t: 'offer.accept', offer: o.id }).ok).toBe(true);
    const r = apply(g, { t: 'client.host', contract: o.id, host: small });
    expect(r.ok && r.events).toEqual([{ t: 'client.placed', contract: o.id, client: o.client, host: small, site: null }]);
    expect(client(g, o.id)?.host).toBe(small);
    expect(g.world.progress.exp.moves).toBe(1);
    expect(check(g, { t: 'client.host', contract: o.id, host: small })).toEqual({ code: 'sameHost' });
    expect(check(g, { t: 'client.host', contract: o.id, host: 99_999 })).toEqual({ code: 'noSuchHost' });
    expect(check(g, { t: 'client.host', contract: 99_999, host: big })).toEqual({ code: 'noSuchContract' });
  });

  it('runs AI training only on a cluster with a GPU rack', () => {
    const { g, small, big } = twoRacks();
    const o = offer(g, { type: 'ai', client: 'Deep Thought' });
    const r = apply(g, { t: 'offer.accept', offer: o.id });
    // Accepted, but nothing can run it yet: it waits with nowhere to run.
    expect(r.ok && r.events).toEqual([{ t: 'client.placed', contract: o.id, client: o.client, host: null, site: null }]);
    const rack = g.world.entities[small];
    if (!rack) throw new Error('no rack');
    rack.build = { ...DEFAULT_BUILD, accel: 'gpu' };
    touchLayout(g.world);
    expect(check(g, { t: 'client.host', contract: o.id, host: big })).toEqual({ code: 'hostNeedsGpu', clientType: 'ai' });
    expect(apply(g, { t: 'client.host', contract: o.id, host: small }).ok).toBe(true);
    expect(client(g, o.id)?.host).toBe(small);
  });
});

describe("your friend's MMO", () => {
  it('grows toward its cap each hour it is fully served, and pays for its size', () => {
    const { g, big } = twoRacks();
    expect(apply(g, { t: 'client.host', contract: mmo(g).id, host: big }).ok).toBe(true);
    expect(allocate(g).fraction[mmo(g).id]).toBe(1);
    const before = mmo(g).compute;
    const cap = anchorCap(g.world, derive(g).mods);
    expect(cap).toBeGreaterThan(before);
    stepContracts(g, ctxFor(g));
    const grown = before + (cap - before) * A.growth;
    expect(mmo(g).compute).toBeCloseTo(grown);
    expect(mmo(g).payPerTick).toBeCloseTo(grown * A.payPerCompute);
  });

  it('shrinks while it lags, never below its floor, costs reputation while unhappy, and never leaves', () => {
    const g = gameWith({ holders: [{ x: 2, y: 2 }] }); // an empty rack: hosted, but served nothing
    const id = Object.values(g.world.entities).find((e) => e.kind === 'rack')?.id ?? -1;
    expect(apply(g, { t: 'client.host', contract: mmo(g).id, host: id }).ok).toBe(true);
    const before = mmo(g).compute;
    stepContracts(g, ctxFor(g));
    expect(mmo(g).compute).toBeCloseTo(Math.max(A.min, before - before * A.churn));
    mmo(g).satisfaction = C.unhappyAt - 1;
    const rep = g.world.reputation;
    stepContracts(g, ctxFor(g));
    expect(g.world.reputation).toBeCloseTo(Math.max(0, rep - A.repLossPerHour));
    for (let i = 0; i < 500; i++) stepContracts(g, ctxFor(g));
    expect(mmo(g).compute).toBe(A.min);
    expect(mmo(g).satisfaction).toBe(0);
    expect(g.world.contracts.active).toContain(mmo(g));
  });

  it('cannot be cancelled', () => {
    const g = gameWith();
    expect(check(g, { t: 'contract.cancel', contract: mmo(g).id })).toEqual({ code: 'anchorStays' });
  });
});

describe('cheaper compute (M108, decision B21)', () => {
  const T = BALANCE.progression.eras;
  /** The first era where a unit of compute fetches less than in the first eras. */
  const cheaper = (T.findIndex((t) => t.pay < 1) + 1) as EraId;
  const payOf = (era: EraId): number => T[era - 1]?.pay ?? 0;

  it('falls era by era from the Network on, and never rises', () => {
    expect(cheaper).toBeGreaterThan(1);
    for (const era of ERA_IDS) {
      expect(payOf(era)).toBeLessThanOrEqual(1);
      if (era > 1) expect(payOf(era)).toBeLessThanOrEqual(payOf((era - 1) as EraId));
    }
  });

  it("new offers pay the era's rate for each compute, × their type's", () => {
    for (const era of ERA_IDS) {
      const g = gameWith({ era });
      const m = derive(g).mods;
      for (let i = 0; i < 20; i++) {
        const o = generateOffer(g.world, m);
        const rate = o.payPerTick / o.compute / BALANCE.clientTypes[o.type].rate;
        expect(rate).toBeGreaterThanOrEqual(C.rateMin * payOf(era) - 0.01);
        expect(rate).toBeLessThanOrEqual(C.rateMax * payOf(era) + 0.01);
      }
    }
  });

  it("your friend's MMO pays the era's rate too", () => {
    const { g, big } = twoRacks();
    g.world.era = cheaper;
    touchMods(g.world);
    expect(apply(g, { t: 'client.host', contract: mmo(g).id, host: big }).ok).toBe(true);
    stepContracts(g, ctxFor(g));
    expect(mmo(g).payPerTick).toBeCloseTo(mmo(g).compute * A.payPerCompute * payOf(cheaper));
  });

  it("a renewal is priced at today's rate", () => {
    const { g, big } = twoRacks();
    g.world.era = cheaper;
    touchMods(g.world);
    const size = 3 * BALANCE.servers.basic.compute; // the big rack's whole compute: served in full
    const best = C.rateMax * BALANCE.clientTypes.web.rate; // the first eras' best rate, signed before the move
    const o = offer(g, { compute: size, payPerTick: size * best, duration: 1 });
    expect(apply(g, { t: 'offer.accept', offer: o.id }).ok).toBe(true);
    expect(client(g, o.id)?.host).toBe(big);
    stepContracts(g, ctxFor(g));
    const renewal = g.world.contracts.offers.find((x) => x.renewal);
    if (!renewal) throw new Error('no renewal');
    expect(renewal.payPerTick).toBeCloseTo(renewal.compute * best * payOf(cheaper) * R.pay, 2);
  });
});

describe('renewals', () => {
  it('a client that ends happy offers to renew, bigger, and comes back to its old host', () => {
    const { g, small, big } = twoRacks();
    const o = offer(g, { compute: 4, duration: 1 });
    expect(apply(g, { t: 'offer.accept', offer: o.id }).ok).toBe(true);
    expect(client(g, o.id)?.host).toBe(big);
    const ctx = ctxFor(g);
    stepContracts(g, ctx);
    expect(client(g, o.id)).toBeUndefined();
    expect(g.world.contracts.completed).toBe(1);
    expect(g.world.progress.exp.contracts).toBe(1);
    const renewal = g.world.contracts.offers.find((x) => x.renewal);
    if (!renewal?.renewal) throw new Error('no renewal');
    expect(ctx.events).toContainEqual({ t: 'contract.renewal', offer: renewal.id, client: o.client });
    const compute = Math.max(C.computeStep, Math.round((o.compute * R.growth) / C.computeStep) * C.computeStep);
    expect(renewal).toMatchObject({ client: o.client, type: o.type, compute, duration: o.duration });
    expect(renewal.payPerTick).toBeCloseTo(((o.payPerTick * compute) / o.compute) * R.pay, 2);
    expect(renewal.renewal).toEqual({ host: big, until: g.world.tick + 1 + R.keepHours });
    // The small rack now has more spare compute, but a renewal goes back where it ran.
    const rack = g.world.entities[small];
    if (!rack?.slots) throw new Error('no rack');
    rack.slots = rack.slots.map((s) => s ?? { id: g.world.nextId++, kind: 'basic', status: 'online', timer: 0, wear: 0 });
    touchLayout(g.world);
    expect(apply(g, { t: 'offer.accept', offer: renewal.id }).ok).toBe(true);
    expect(client(g, renewal.id)?.host).toBe(big);
    expect(g.world.progress.exp.renewals).toBe(1);
    expect(g.world.progress.exp.contracts).toBe(2);
  });

  it('is capped (CL2): no bigger than cap × the largest offer, at no more than the best rate on the board', () => {
    const { g, big } = twoRacks();
    const step = (x: number): number => Math.round(x / C.computeStep) * C.computeStep;
    const size = 3 * BALANCE.servers.basic.compute; // the big rack's whole compute: served in full
    expect(step(R.cap * offerCeiling(g.world, derive(g).mods, 'web'))).toBeLessThan(size); // already past the cap
    const o = offer(g, { compute: size, payPerTick: size, duration: 1 }); // 1 a compute, over the best rate
    expect(apply(g, { t: 'offer.accept', offer: o.id }).ok).toBe(true);
    expect(client(g, o.id)?.host).toBe(big);
    stepContracts(g, ctxFor(g));
    const renewal = g.world.contracts.offers.find((x) => x.renewal);
    if (!renewal) throw new Error('no renewal');
    expect(renewal.compute).toBe(size); // not size × growth: it stays as big as it was
    expect(renewal.payPerTick).toBeCloseTo(size * C.rateMax * BALANCE.clientTypes.web.rate * R.pay, 2);
  });

  it('is not offered by a client that ends unhappy, and leaves the board when its time is up', () => {
    const { g } = twoRacks();
    const sad = offer(g, { duration: 1 });
    expect(apply(g, { t: 'offer.accept', offer: sad.id }).ok).toBe(true);
    const c = client(g, sad.id);
    if (!c) throw new Error('no client');
    c.satisfaction = R.at - C.satServed - 1; // still short of R.at after this hour's full service
    stepContracts(g, ctxFor(g));
    expect(g.world.contracts.offers.some((x) => x.renewal)).toBe(false);

    const happy = offer(g, { duration: 1 });
    expect(apply(g, { t: 'offer.accept', offer: happy.id }).ok).toBe(true);
    stepContracts(g, ctxFor(g));
    const until = g.world.contracts.offers.find((x) => x.renewal)?.renewal?.until ?? -1;
    g.world.tick = until - 2;
    stepContracts(g, ctxFor(g));
    expect(g.world.contracts.offers.some((x) => x.renewal)).toBe(true);
    g.world.tick = until - 1;
    stepContracts(g, ctxFor(g));
    expect(g.world.contracts.offers.some((x) => x.renewal)).toBe(false);
  });
});

describe('clusters change under their clients', () => {
  /** Two racks, a and b; `link` joins them with a cable into one cluster. */
  function racks(): { g: Game; a: number; b: number; link: () => void } {
    const g = gameWith({ holders: [{ x: 2, y: 2, servers: ['basic'] }, { x: 4, y: 2, servers: ['basic'] }] });
    const [a, b] = Object.values(g.world.entities)
      .filter((e) => e.kind === 'rack')
      .map((e) => e.id);
    if (a === undefined || b === undefined) throw new Error('no racks');
    const link = (): void => {
      const id = g.world.nextId++;
      g.world.cables[id] = { id, a, b };
      touchTopology(g.world);
    };
    return { g, a, b, link };
  }

  it('a sold rack passes its clients to another rack of its cluster, and the last one leaves them waiting', () => {
    const { g, a, b, link } = racks();
    link();
    expect(apply(g, { t: 'client.host', contract: mmo(g).id, host: a }).ok).toBe(true);
    const first = apply(g, { t: 'sell', id: a });
    expect(first.ok && first.events).toEqual([]);
    expect(mmo(g).host).toBe(b);
    const last = apply(g, { t: 'sell', id: b });
    expect(last.ok && last.events).toEqual([{ t: 'clients.unhosted', count: 1 }]);
    expect(mmo(g).host).toBeNull();
  });

  it('a cut cable splits a cluster, and each client stays with the half that holds its rack', () => {
    const { g, a, b, link } = racks();
    const o = offer(g);
    expect(apply(g, { t: 'offer.accept', offer: o.id }).ok).toBe(true);
    // Two racks of equal spare: the first takes it. Moved to b before the cable; within one cluster, a move to
    // another of its racks is no move.
    expect(client(g, o.id)?.host).toBe(a);
    expect(apply(g, { t: 'client.host', contract: o.id, host: b }).ok).toBe(true);
    expect(apply(g, { t: 'client.host', contract: mmo(g).id, host: a }).ok).toBe(true);
    link();
    expect(placeOf(g, mmo(g).host)?.key).toBe(placeOf(g, client(g, o.id)?.host ?? null)?.key);
    expect(check(g, { t: 'client.host', contract: o.id, host: a })).toEqual({ code: 'sameHost' });
    const cable = Object.values(g.world.cables)[0];
    if (!cable) throw new Error('no cable');
    expect(apply(g, { t: 'cut', cable: cable.id }).ok).toBe(true);
    expect(placeOf(g, mmo(g).host)?.key).toBe(a);
    expect(placeOf(g, client(g, o.id)?.host ?? null)?.key).toBe(b);
  });
});
