// Projects on the globe (M96, DESIGN §27.8.4, decision B19): one at a time, each once per company, from its era;
// paid on starting, built over its days in timers (infra.done), then site reach is multiplied for good (and Edge
// Caches every game's audience). Numbers come from BALANCE.
import { describe, expect, it } from 'vitest';
import { BALANCE, INFRA_IDS, type InfraId } from '../../content/index';
import { apply, check, tick, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { reachMult } from '../../core/queries/sites';
import { gameWith } from './helpers';

const DAY = BALANCE.time.ticksPerDay;
const SI = BALANCE.sites;

function inEra(era: 4 | 5 | 6, cash = 10_000_000, sites = 2): Game {
  const g = gameWith({ era, cash });
  for (let i = 0; i < sites; i++) g.world.sites.push({ id: g.world.nextId++, location: 'nordic', modules: 1, health: 1, host: null, wattsPerCompute: 1, openedAt: 0 });
  touchMods(g.world);
  return g;
}

function build(g: Game, id: InfraId): void {
  expect(apply(g, { t: 'infra.build', id }).ok).toBe(true);
  for (let i = 0; i < BALANCE.infra[id].days * DAY; i++) tick(g);
}

describe('projects on the globe', () => {
  it('opens each from its era, in the order the content lists them', () => {
    expect(INFRA_IDS).toEqual(['undersea', 'edge', 'satellite', 'orbit']);
    const g = inEra(4);
    expect(check(g, { t: 'infra.build', id: 'undersea' })).toBeNull();
    expect(check(g, { t: 'infra.build', id: 'satellite' })).toEqual({ code: 'projectLocked', era: BALANCE.infra.satellite.era });
    expect(check(g, { t: 'infra.build', id: 'nope' as InfraId })).toEqual({ code: 'noSuchProject' });
    expect(check(inEra(4, 0), { t: 'infra.build', id: 'undersea' })).toEqual({ code: 'noCash', need: BALANCE.infra.undersea.price });
  });

  it('is paid on starting, one at a time, built after its days, and reported', () => {
    const g = inEra(4);
    const cash = g.world.cash;
    expect(apply(g, { t: 'infra.build', id: 'undersea' })).toEqual({ ok: true, events: [{ t: 'infra.started', id: 'undersea', days: BALANCE.infra.undersea.days }] });
    expect(g.world.cash).toBe(cash - BALANCE.infra.undersea.price);
    expect(check(g, { t: 'infra.build', id: 'edge' })).toEqual({ code: 'projectBusy', id: 'undersea', left: BALANCE.infra.undersea.days * DAY });
    const hours = BALANCE.infra.undersea.days * DAY;
    for (let i = 0; i < hours - 1; i++) expect(tick(g).some((e) => e.t === 'infra.done')).toBe(false);
    expect(g.world.infra.built).toEqual([]);
    expect(tick(g)).toContainEqual({ t: 'infra.done', id: 'undersea' });
    expect(g.world.infra).toEqual({ built: ['undersea'], building: null });
    expect(check(g, { t: 'infra.build', id: 'undersea' })).toEqual({ code: 'projectBuilt' });
  });

  it('multiplies what the sites add, and Edge Caches every game’s audience', () => {
    const g = inEra(6);
    const base = 1 + SI.reachPerSite * g.world.sites.length;
    expect(reachMult(g.world)).toBeCloseTo(base);
    build(g, 'undersea');
    expect(reachMult(g.world)).toBeCloseTo(1 + SI.reachPerSite * g.world.sites.length * BALANCE.infra.undersea.siteReach);
    build(g, 'edge');
    const siteReach = BALANCE.infra.undersea.siteReach;
    expect(reachMult(g.world)).toBeCloseTo((1 + SI.reachPerSite * g.world.sites.length * siteReach) * BALANCE.infra.edge.audience);
    build(g, 'satellite');
    build(g, 'orbit');
    const all = INFRA_IDS.reduce((a, id) => a * BALANCE.infra[id].siteReach, 1);
    expect(reachMult(g.world)).toBeCloseTo((1 + SI.reachPerSite * g.world.sites.length * all) * BALANCE.infra.edge.audience);
    // The Without / With table asks for a build that hasn't happened.
    expect(reachMult(inEra(6).world, ['orbit'])).toBeCloseTo(1 + SI.reachPerSite * 2 * BALANCE.infra.orbit.siteReach);
  });

  it('adds nothing with no sites but Edge Caches', () => {
    const g = inEra(4, 10_000_000, 0);
    build(g, 'undersea');
    expect(reachMult(g.world)).toBeCloseTo(1);
    build(g, 'edge');
    expect(reachMult(g.world)).toBeCloseTo(BALANCE.infra.edge.audience);
  });
});
