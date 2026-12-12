// Tune-ups (M95, DESIGN §27.8.3, decision B18): a service (the same check, the same price, wear to 0, a fix per
// server) that also gives the holder base + score × extra more compute for its hours; the score is clamped to
// 0–1; 'all' quick-tunes every worn holder while cash lasts; the Maintenance Crew and Self-healing still only
// service. Numbers come from BALANCE.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { apply, check, derive, tick, type Game } from '../../core/index';
import { tuneBonus } from '../../core/commands/servers';
import { rackCompute } from '../../core/queries/contracts';
import { serviceRackCost } from '../../core/queries/servers';
import { gameWith } from './helpers';

const T = BALANCE.tune;
const WORN = BALANCE.wear.failFrom;

/** A rack of two basic servers and a shelf of a tower, all worn, with cash to spare. */
function worn(cash = 100_000): { g: Game; rack: number; shelf: number } {
  const g = gameWith({ era: 2, cash, holders: [{ x: 1, y: 1, servers: ['basic', 'basic'] }, { kind: 'shelf', x: 3, y: 1, servers: ['tower'] }] });
  const [rack, shelf] = Object.values(g.world.entities).map((e) => e.id);
  for (const e of Object.values(g.world.entities)) for (const s of e.slots ?? []) if (s) s.wear = WORN;
  if (rack === undefined || shelf === undefined) throw new Error('no holders');
  return { g, rack, shelf };
}

describe('a tune-up', () => {
  it('is a service: the same check, the same price, wear back to 0 and one service done by hand', () => {
    const { g, rack } = worn();
    const cost = serviceRackCost(g, rack);
    const cash = g.world.cash;
    const services = g.world.progress.exp.services;
    expect(check(g, { t: 'rack.tune', rack, score: 0 })).toEqual(check(g, { t: 'rack.service', rack }));
    expect(apply(g, { t: 'rack.tune', rack, score: 0 }).ok).toBe(true);
    expect(g.world.cash).toBeCloseTo(cash - cost);
    expect(g.world.entities[rack]?.slots?.every((s) => !s || s.wear === 0)).toBe(true);
    expect(g.world.progress.exp.services).toBe(services + 1);
    expect(check(g, { t: 'rack.tune', rack, score: 0 })).toEqual({ code: 'nothingToService' });
  });

  it('gives the holder base + score × extra more compute, the score clamped to 0–1', () => {
    expect(tuneBonus(0)).toBeCloseTo(T.base);
    expect(tuneBonus(1)).toBeCloseTo(T.base + T.extra);
    expect(tuneBonus(0.5)).toBeCloseTo(T.base + T.extra / 2);
    expect(tuneBonus(-3)).toBeCloseTo(T.base);
    expect(tuneBonus(7)).toBeCloseTo(T.base + T.extra);
    expect(tuneBonus(Number.NaN)).toBeCloseTo(T.base);
    const { g, rack } = worn();
    const e = g.world.entities[rack];
    if (!e) throw new Error('no rack');
    const before = rackCompute(e, derive(g).mods);
    const events = apply(g, { t: 'rack.tune', rack, score: 0.5 });
    expect(events).toEqual({ ok: true, events: [{ t: 'rack.tuned', racks: 1, bonus: tuneBonus(0.5), ticks: T.ticks }] });
    expect(rackCompute(e, derive(g).mods)).toBeCloseTo(before * (1 + tuneBonus(0.5)));
  });

  it('lasts its hours, then goes; a tune-up again replaces the one running', () => {
    const { g, rack } = worn();
    apply(g, { t: 'rack.tune', rack, score: 1 });
    const e = g.world.entities[rack];
    for (let i = 0; i < T.ticks - 1; i++) tick(g);
    expect(e?.tuned?.ticks).toBe(1);
    tick(g);
    expect(e?.tuned).toBeUndefined();
    for (const s of e?.slots ?? []) if (s) s.wear = WORN;
    apply(g, { t: 'rack.tune', rack, score: 1 });
    tick(g);
    for (const s of e?.slots ?? []) if (s) s.wear = WORN;
    apply(g, { t: 'rack.tune', rack, score: 0 });
    expect(e?.tuned).toEqual({ ticks: T.ticks, bonus: tuneBonus(0) });
  });

  it("'all' quick-tunes every worn holder, most worn first, while cash lasts", () => {
    const { g, rack, shelf } = worn();
    const events = apply(g, { t: 'rack.tune', rack: 'all', score: 0 });
    expect(events).toEqual({ ok: true, events: [{ t: 'rack.tuned', racks: 2, bonus: tuneBonus(0), ticks: T.ticks }] });
    expect(g.world.entities[rack]?.tuned?.bonus).toBeCloseTo(T.base);
    expect(g.world.entities[shelf]?.tuned?.bonus).toBeCloseTo(T.base);
    expect(check(g, { t: 'rack.tune', rack: 'all', score: 0 })).toEqual({ code: 'noWornRacks' });
    const poor = worn(0).g;
    expect(check(poor, { t: 'rack.tune', rack: 'all', score: 0 })?.code).toBe('noCash');
  });

  it('a plain service (the Maintenance Crew, Self-healing) gives no bonus', () => {
    const { g, rack } = worn();
    expect(apply(g, { t: 'rack.service', rack }).ok).toBe(true);
    expect(g.world.entities[rack]?.tuned).toBeUndefined();
  });
});
