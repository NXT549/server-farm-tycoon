// Rebuild step 8.6: the Side gigs / Clients tab's view-model. Every button carries the command it sends, so the tests
// apply them.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { apply, createGame, derive, type Game, type Offer } from '../../core/index';
import { cancelPenalty } from '../../core/commands/contracts';
import { touchMods } from '../../core/ops/_rev';
import { formatMoney } from '../../app/text/format';
import { reasonText } from '../../app/text/en';
import { gigsVM, hours } from '../../app/vm/gigs';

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

describe('the board', () => {
  it('is "Side gigs" with odd jobs while small, and says when new offers come', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    const vm = gigsVM(g, null);
    expect(vm.name).toBe('Side gigs');
    expect(vm.intro).toMatch(/^Odd jobs/);
    expect(vm.active).toEqual([]);
    expect(vm.offers).toEqual([]);
    expect(vm.slots).toBe(derive(g).mods.slots);
    expect(vm.refreshIn).toBe(g.world.contracts.refreshAt - g.world.tick);
  });

  it('is "Clients" once the company is past the Garage', () => {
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
    expect(vm.pay).toBe(`${formatMoney(pay, 2)}/h`);
    expect(vm.duration).toBe(hours(DAY));
    expect(vm.total).toBe(formatMoney(pay * o.duration));
    expect(vm.bonus).toBe(formatMoney(C.completeBonusTicks * pay));
    expect(vm.take).toMatchObject({ label: 'Take the job', off: false, style: 'primary', cmd: { t: 'offer.accept', offer: o.id } });
    take(g, o);
    expect(g.world.contracts.offers).toEqual([]);
    const k = only(gigsVM(g, null).active);
    expect(k.id).toBe(o.id);
    expect(k.happiness).toBe(C.startSatisfaction);
    expect(k.barCls).toBe('');
  });

  it('says whether it fits the spare compute', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    offer(g, { compute: 0 });
    offer(g, { compute: 1_000_000 });
    const [fits, big] = gigsVM(g, null).offers;
    expect(fits?.fits).toBe(true);
    expect(big?.fits).toBe(false);
  });

  it('is refused, with the reason as its tooltip, when every slot is taken', () => {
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
});

describe('an active contract', () => {
  it('is served when it needs nothing, and not fully served when it needs more than there is', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    take(g, offer(g, { compute: 0 }));
    take(g, offer(g, { compute: 1_000_000 }));
    const [easy, hard] = gigsVM(g, null).active;
    expect(easy?.status).toEqual({ text: '● served', tone: 'pos' });
    expect(hard?.status.tone).not.toBe('pos');
  });

  it('marks a Traffic Spike on its need', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    take(g, offer(g, { compute: 10 }));
    const c = only(g.world.contracts.active);
    c.spikeTicks = 1;
    const need = only(gigsVM(g, null).active).tiles.find((t) => t.label === 'Needs');
    expect(need?.value).toBe(`${Math.ceil(10 * BALANCE.events.spike.mult)} (spike)`);
  });

  it('colours its happiness bar warn, then bad, as the client sours', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    take(g, offer(g));
    const c = only(g.world.contracts.active);
    c.satisfaction = C.unhappyAt;
    expect(only(gigsVM(g, null).active).barCls).toBe('warn');
    c.satisfaction = 0;
    expect(only(gigsVM(g, null).active)).toMatchObject({ barCls: 'bad', happiness: 0 });
  });

  it('cancels in two steps: arming shows the penalty, the command takes it', () => {
    const g = createGame(5);
    g.world.contracts.offers = [];
    take(g, offer(g));
    const c = only(g.world.contracts.active);
    const penalty = cancelPenalty(g, c);
    const idle = only(gigsVM(g, null).active).cancel;
    expect(idle.armed).toBe(false);
    const armed = only(gigsVM(g, idle.key).active).cancel;
    expect(armed.armed).toBe(true);
    expect(armed.sure).toBe(`Cancel: −${formatMoney(penalty, 2)}, −${C.repManualCancel} rep`);
    const cash = g.world.cash;
    expect(apply(g, armed.cmd).ok).toBe(true);
    expect(g.world.contracts.active).toEqual([]);
    expect(g.world.cash).toBeCloseTo(cash - penalty);
  });
});

describe('hours', () => {
  it('counts hours under a day and days from a day up', () => {
    expect(hours(DAY - 1)).toBe(`${DAY - 1}h`);
    expect(hours(DAY)).toBe('1.0 days');
    expect(hours(DAY + DAY / 2)).toBe('1.5 days');
  });
});
