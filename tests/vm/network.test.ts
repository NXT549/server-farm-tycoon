// Rebuild step 8.8: the Network tab's view-model. Every button carries the command it sends, so the tests apply them.
import { describe, expect, it } from 'vitest';
import { BALANCE, INFRA_IDS, type EraId } from '../../content/index';
import { apply, createGame, derive, eraDef, tick, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { anchorOf } from '../../core/queries/contracts';
import { moveCost } from '../../core/queries/progressionActs';
import { openLocations, siteOpenCost } from '../../core/queries/sites';
import { formatMoney } from '../../app/text/format';
import { networkNeedsYou, networkVM } from '../../app/vm/network';

const SITES_ERA = BALANCE.tech.sites.era as EraId;

function inEra(era: EraId): Game {
  const g = createGame(5);
  g.world.era = era;
  g.world.cash = 100_000_000;
  // Arriving in the era teaches its kit; setting the era by hand doesn't.
  if (era >= SITES_ERA) g.world.progress.tech.push('sites');
  touchMods(g.world);
  return g;
}

/** Opens the first open location through its own button. */
function openFirst(g: Game): void {
  const o = networkVM(g).open[0];
  if (!o) throw new Error('nowhere to open');
  expect(apply(g, o.open.cmd).ok).toBe(true);
}

describe('the Network tab', () => {
  it('says when sites come, before the era that opens them', () => {
    const vm = networkVM(createGame(5));
    expect(vm.locked).toBe(`Remote sites open in the ${eraDef(SITES_ERA).name}.`);
    expect(vm.sites).toEqual([]);
    expect(vm.open).toEqual([]);
  });

  it('makes the first site the era move in the era before', () => {
    const g = inEra((SITES_ERA - 1) as EraId);
    const vm = networkVM(g);
    expect(vm.locked).toBeNull();
    expect(vm.open.map((o) => o.location)).toEqual(openLocations(g.world));
    const first = vm.open[0];
    expect(first?.open.cmd).toEqual({ t: 'era.advance', location: first?.location });
    expect(first?.open.label).toBe(`Open a site here · ${formatMoney(moveCost(SITES_ERA, derive(g).mods))}`);
  });

  it('opens sites directly from their era, then shows the site card', () => {
    const g = inEra(SITES_ERA);
    const first = networkVM(g).open[0];
    expect(first?.open.cmd).toEqual({ t: 'site.open', location: first?.location });
    expect(first?.open.label).toBe(`Open a site here · ${formatMoney(siteOpenCost(g.world))}`);
    openFirst(g);
    const vm = networkVM(g);
    expect(vm.sites).toHaveLength(1);
    expect(vm.open).toHaveLength(openLocations(g.world).length);
    const site = vm.sites[0];
    if (!site) throw new Error('no site');
    expect(site.health).toBe(100);
    // Your friend's MMO has nowhere to run yet, and a site can run it.
    expect(site.clients).toEqual([]);
    expect(site.hostHere.map((b) => b.label)).toEqual([`Host ${anchorOf(g.world)?.client} here`]);
    expect(vm.lead).toMatch(/^Your remote site widens your reach: bigger offers/);
  });

  it('adds a module and services a worn site through their buttons', () => {
    const g = inEra(SITES_ERA);
    openFirst(g);
    const s = g.world.sites[0];
    if (!s) throw new Error('no site');
    const before = s.modules;
    const site = networkVM(g).sites[0];
    if (!site) throw new Error('no site card');
    expect(apply(g, site.expand.cmd).ok).toBe(true);
    expect(s.modules).toBe(before + 1);
    s.health = 0.3;
    const worn = networkVM(g).sites[0];
    expect(worn).toMatchObject({ health: 30, tone: 'neg', barCls: 'bad' });
    expect(networkNeedsYou(g)).toBe(true);
    if (!worn) throw new Error('no site card');
    expect(apply(g, worn.service.cmd).ok).toBe(true);
    expect(s.health).toBe(1);
  });

  it('hosts a client at a site through Host here, then lists it', () => {
    const g = inEra(SITES_ERA);
    openFirst(g);
    const mmo = anchorOf(g.world);
    if (!mmo) throw new Error('no MMO');
    const host = networkVM(g).sites[0]?.hostHere[0];
    if (!host) throw new Error('no Host here button');
    expect(apply(g, host.cmd).ok).toBe(true);
    const site = networkVM(g).sites[0];
    expect(site?.clients.map((c) => c.client)).toEqual([mmo.client]);
    expect(site?.hostHere).toEqual([]);
  });
});

describe('projects on the globe (M96)', () => {
  it('lists every project with its state, and the Build button is the command the core takes', () => {
    const g = inEra(SITES_ERA);
    g.world.cash = 10_000_000;
    openFirst(g);
    const vm = networkVM(g).projects;
    expect(vm.map((p) => p.id)).toEqual(INFRA_IDS);
    const first = vm[0];
    if (!first?.build) throw new Error('no Build button');
    expect(first.state).toBe('open');
    expect(vm.find((p) => p.id === 'orbit')?.state).toBe('locked');
    // With the project, more reach than without: a site is open.
    expect(first.table[0]?.with).not.toBe(first.table[0]?.without);
    expect(apply(g, first.build.cmd).ok).toBe(true);
    const building = networkVM(g).projects[0];
    expect(building?.state).toBe('building');
    expect(building?.build).toBeNull();
    expect(networkVM(g).projects[1]?.build?.off).toBe(true);
    for (let i = 0; i < BALANCE.infra[first.id].days * BALANCE.time.ticksPerDay; i++) tick(g);
    const built = networkVM(g).projects[0];
    expect(built?.state).toBe('built');
    expect(built?.pct).toBe(100);
  });
});
