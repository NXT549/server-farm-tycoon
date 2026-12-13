// Rebuild step 8.6; V22 (M104, DESIGN §28.2, §28.6): the Clients program's view-model. Every company starts with
// your friend's MMO signed and waiting for a host; every button carries the command it sends, so the tests apply them.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { apply, createGame, derive, type Contract, type Game, type Offer } from '../../core/index';
import { cancelPenalty } from '../../core/commands/contracts';
import { allocate, anchorOf, spareOf } from '../../core/queries/contracts';
import { touchMods } from '../../core/ops/_rev';
import { formatMoney, formatNumber } from '../../app/text/format';
import { reasonText } from '../../app/text/en';
import { gigsVM, hours, type ContractVM } from '../../app/vm/gigs';
import { gameWith } from '../core/helpers';

const C = BALANCE.contracts;
const DAY = BALANCE.time.ticksPerDay;

/** Puts an offer on the board and returns it. */
function offer(g: Game, over: Partial<Offer> = {}): Offer {
  const o: Offer = { id: g.world.nextId++, client: 'Corner Bakery', type: 'web', compute: 1, payPerTick: 2, duration: DAY, ...over };
  g.world.contracts.offers.push(o);
  return o;
}

/** Takes an offer through its own button, so it becomes a contract. */
function take(g: Game, o: Offer): void {
  const vm = gigsVM(g, null).offers.find((x) => x.id === o.id);
  if (!vm) throw new Error('offer not shown');
  expect(apply(g, vm.take.cmd).ok).toBe(true);
}

function only<T>(xs: T[]): T {
  expect(xs).toHaveLength(1);
  const x = xs[0];
  if (x === undefined) throw new Error('empty');
  return x;
}

/** The row of contract `id`. */
function row(g: Game, id: number, confirm: string | null = null): ContractVM {
  const k = gigsVM(g, confirm).active.find((x) => x.id === id);
  if (!k) throw new Error(`no row for ${id}`);
  return k;
}

function contract(g: Game, id: number): Contract {
  const c = g.world.contracts.active.find((x) => x.id === id);
  if (!c) throw new Error(`no contract ${id}`);
  return c;
}

function theAnchor(g: Game): Contract {
  const a = anchorOf(g.world);
  if (!a) throw new Error('no anchor');
  return a;
}

/** Two shelves of towers, not cabled: two clusters, the first the lowest id. */
function twoShelves(): { g: Game; first: number; second: number } {
  const g = gameWith({ holders: [{ kind: 'shelf', x: 0, y: 0, servers: ['tower', 'tower', 'tower'] }, { kind: 'shelf', x: 3, y: 0, servers: ['tower'] }] });
  g.world.contracts.offers = [];
  const [first, second] = derive(g).holders.map((h) => h.id);
  if (first === undefined || second === undefined) throw new Error('no shelves');
  return { g, first, second };
}

describe('the board', () => {
  it('is "Clients" from the start: your friend’s MMO, waiting for a host, and side gigs while small', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    const vm = gigsVM(g, null);
    expect(vm.name).toBe('Clients');
    expect(vm.intro).toMatch(/^Side gigs/);
    const mmo = only(vm.active);
    expect(mmo).toMatchObject({ anchor: true, client: theAnchor(g).client, cancel: null, host: { text: 'No host', tone: 'neg' } });
    expect(mmo.tiles.find((t) => t.label === 'Left')?.value).toMatch(/players$/);
    expect(vm.used).toBe(0);
    expect(vm.slots).toBe(derive(g).mods.slots);
    expect(vm.offers).toEqual([]);
    expect(vm.refreshIn).toBe(g.world.contracts.refreshAt - g.world.tick);
    // Nothing to host it on yet: the warning shows, and Host all says why it can't.
    expect(vm.unhosted?.count).toBe(1);
    expect(vm.unhosted?.hostAll.off).toBe(true);
  });

  it('reads "Hosting clients" once the company is past the Garage', () => {
    const g = createGame(5);
    g.world.debug.unlockAll = true;
    touchMods(g.world);
    const vm = gigsVM(g, null);
    expect(vm.name).toBe('Clients');
    expect(vm.intro).toMatch(/^Hosting clients/);
  });
});

describe('an offer', () => {
  it('shows its pay, need, length, total and bonus, and Take the job accepts it', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    const o = offer(g);
    const pay = o.payPerTick * derive(g).mods.payMult;
    const vm = only(gigsVM(g, null).offers);
    expect(vm.client).toBe('Corner Bakery');
    expect(vm.type.label).toBe('Web Host');
    expect(vm.renewal).toBeNull();
    expect(vm.pay).toBe(`${formatMoney(pay, 2)}/h`);
    expect(vm.duration).toBe(hours(DAY));
    expect(vm.total).toBe(formatMoney(pay * o.duration));
    expect(vm.bonus).toBe(formatMoney(C.completeBonusTicks * pay));
    expect(vm.goesTo).toBe('nowhere yet');
    expect(vm.take).toMatchObject({ label: 'Take the job', off: false, style: 'primary', cmd: { t: 'offer.accept', offer: o.id } });
    take(g, o);
    expect(g.world.contracts.offers).toEqual([]);
    const k = row(g, o.id);
    expect(k.happiness).toBe(C.startSatisfaction);
    expect(k.barCls).toBe('');
    expect(gigsVM(g, null).used).toBe(1);
  });

  it('says where it would run, and whether it fits there', () => {
    const { g, first } = twoShelves();
    offer(g, { compute: 1 });
    offer(g, { compute: 1_000_000 });
    const [fits, big] = gigsVM(g, null).offers;
    expect(fits).toMatchObject({ fits: true, goesTo: `Cluster #${first}`, where: { text: `Cluster #${first}`, tone: 'pos' } });
    expect(big?.fits).toBe(false);
    // M111: its needs print with separators, as Hosting's do.
    expect(big?.needs).toBe(formatNumber(1_000_000));
    // M111: it says how much it is short, not just "(short)".
    const spare = spareOf(allocate(g));
    const short = Math.ceil(1_000_000 - Math.max(0, spare[first] ?? 0));
    expect(big?.where).toMatchObject({ text: `Cluster #${first}: ${formatNumber(short)} short`, tone: 'warn-text' });
    expect(big?.where.title).toMatch(/Add servers there, or move a client off it\.$/);
  });

  it('is refused, with the reason as its tooltip, when every slot is taken (the MMO takes none)', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    const slots = derive(g).mods.slots;
    for (let i = 0; i < slots; i++) take(g, offer(g));
    const o = offer(g);
    const vm = only(gigsVM(g, null).offers);
    expect(vm.take.off).toBe(true);
    expect(vm.take.title).toBe(reasonText({ code: 'contractSlotsFull', used: slots, slots }, 'offer.accept'));
    expect(apply(g, vm.take.cmd).ok).toBe(false);
    expect(g.world.contracts.offers).toContain(o);
  });

  it('is refused for a Fintech client without a UPS in the room', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    offer(g, { type: 'fintech' });
    const vm = only(gigsVM(g, null).offers);
    expect(vm.take.off).toBe(true);
    expect(vm.take.title).toBe(reasonText({ code: 'offerNeedsUps', clientType: 'fintech' }, 'offer.accept'));
  });

  it('marks a renewal with when it lapses, and Renew keeps it where it ran', () => {
    const { g, second } = twoShelves();
    const o = offer(g, { renewal: { host: second, until: g.world.tick + 10 } });
    const vm = only(gigsVM(g, null).offers);
    expect(vm.renewal).toBe(hours(10));
    expect(vm.goesTo).toBe(`Cluster #${second}`);
    expect(vm.take.label).toBe('Renew');
    take(g, o);
    expect(contract(g, o.id).host).toBe(second);
  });
});

describe('an active contract', () => {
  it('is served when it needs nothing, and not fully served when it needs more than there is', () => {
    const { g } = twoShelves();
    const easy = offer(g, { compute: 0 });
    const hard = offer(g, { compute: 1_000_000 });
    take(g, easy);
    take(g, hard);
    expect(row(g, easy.id).status).toEqual({ text: '● served', tone: 'pos' });
    expect(row(g, hard.id).status.tone).not.toBe('pos');
  });

  it('marks a Traffic Spike on its need', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    const o = offer(g, { compute: 10 });
    take(g, o);
    contract(g, o.id).spikeTicks = 1;
    const need = row(g, o.id).tiles.find((t) => t.label === 'Needs');
    expect(need?.value).toBe(`${Math.ceil(10 * BALANCE.events.spike.mult)} (spike)`);
  });

  it('colours its happiness bar warn, then bad, as the client sours', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    const o = offer(g);
    take(g, o);
    const c = contract(g, o.id);
    c.satisfaction = C.unhappyAt;
    expect(row(g, o.id).barCls).toBe('warn');
    c.satisfaction = 0;
    expect(row(g, o.id)).toMatchObject({ barCls: 'bad', happiness: 0 });
  });

  it('cancels in two steps: arming shows the penalty, the command takes it; the MMO has no Cancel', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    const o = offer(g);
    take(g, o);
    const c = contract(g, o.id);
    const penalty = cancelPenalty(g, c);
    const idle = row(g, o.id).cancel;
    if (!idle) throw new Error('no cancel');
    expect(idle.armed).toBe(false);
    const armed = row(g, o.id, idle.key).cancel;
    if (!armed) throw new Error('no cancel');
    expect(armed.armed).toBe(true);
    expect(armed.sure).toBe(`Cancel: −${formatMoney(penalty, 2)}, −${C.repManualCancel} rep`);
    const cash = g.world.cash;
    expect(apply(g, armed.cmd).ok).toBe(true);
    expect(g.world.contracts.active.map((x) => x.id)).toEqual([theAnchor(g).id]);
    expect(g.world.cash).toBeCloseTo(cash - penalty);
    expect(row(g, theAnchor(g).id).cancel).toBeNull();
  });
});

describe('hosting', () => {
  it('Host all puts the unhosted where there is the most spare compute, and the warning goes', () => {
    const { g, first } = twoShelves();
    const hostAll = gigsVM(g, null).unhosted?.hostAll;
    if (!hostAll) throw new Error('no Host all');
    expect(hostAll.off).toBe(false);
    expect(apply(g, hostAll.cmd).ok).toBe(true);
    expect(theAnchor(g).host).toBe(first);
    const vm = gigsVM(g, null);
    expect(vm.unhosted).toBeNull();
    expect(row(g, theAnchor(g).id).host).toEqual({ text: `Cluster #${first}`, tone: '' });
  });

  it('Move… arms by its key and lists every other place that can run it, most spare first; a button moves it', () => {
    const { g, first, second } = twoShelves();
    expect(apply(g, { t: 'client.hostAll' }).ok).toBe(true);
    const mmo = theAnchor(g);
    const idle = row(g, mmo.id).move;
    expect(idle).toMatchObject({ key: `move:${mmo.id}`, armed: false });
    expect(row(g, mmo.id, idle.key).move.armed).toBe(true);
    const option = only(idle.options);
    expect(option.label).toMatch(new RegExp(`^Cluster #${second} · \\d+ spare$`));
    expect(option.cmd).toEqual({ t: 'client.host', contract: mmo.id, host: second });
    expect(apply(g, option.cmd).ok).toBe(true);
    expect(theAnchor(g).host).toBe(second);
    expect(only(row(g, mmo.id).move.options).cmd).toEqual({ t: 'client.host', contract: mmo.id, host: first });
  });

  it('lists only GPU clusters for AI training', () => {
    const { g } = twoShelves();
    const o = offer(g, { type: 'ai' });
    g.world.contracts.active.push({ ...o, remaining: o.duration, satisfaction: C.startSatisfaction, acceptedAtTick: 0, spikeTicks: 0, host: null });
    expect(row(g, o.id).move.options).toEqual([]);
    expect(only(gigsVM(g, null).offers).goesTo).toBe('nowhere yet');
  });
});

describe('hours', () => {
  it('counts hours under a day and days from a day up', () => {
    expect(hours(DAY - 1)).toBe(`${DAY - 1}h`);
    expect(hours(DAY)).toBe('1.0 days');
    expect(hours(DAY + DAY / 2)).toBe('1.5 days');
  });
});
