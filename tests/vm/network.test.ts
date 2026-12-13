// Rebuild step 8.8: the Network tab's view-model. Every button carries the command it sends, so the tests apply them.
import { describe, expect, it } from 'vitest';
import { BALANCE, INFRA_IDS, LOCATION_IDS, type EraId, type InfraId } from '../../content/index';
import { apply, createGame, derive, eraDef, tick, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { anchorOf } from '../../core/queries/contracts';
import { moveCost } from '../../core/queries/progressionActs';
import { openLocations, siteOpenCost } from '../../core/queries/sites';
import { formatMoney } from '../../app/text/format';
import { mapLine, mapOverlay, networkNeedsYou, networkVM, type MapMarkVM, type MapVM } from '../../app/vm/network';
import { CABLE, EDGE_AT, EQUATOR_Y, WORLD_AT, WORLD_H, WORLD_W } from '../../app/icons/world';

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

describe('the world map (V23 M113, decision UI8)', () => {
  const marksOf = (g: Game): Map<InfraId, MapMarkVM> => new Map(networkVM(g).map.marks.map((m) => [m.id, m]));
  const daysOf = (id: InfraId): number => BALANCE.infra[id].days * BALANCE.time.ticksPerDay;

  it('puts HQ, every site and every location still open on the map, each once', () => {
    const g = inEra(SITES_ERA);
    openFirst(g);
    const map = networkVM(g).map;
    const [hx, hy] = WORLD_AT[g.world.location];
    expect(map.pins[0]).toMatchObject({ key: 'hq', kind: 'hq', location: g.world.location, x: hx, y: hy });
    const site = g.world.sites[0];
    if (!site) throw new Error('no site');
    expect(map.pins.find((p) => p.kind === 'site')).toMatchObject({ key: `site:${site.id}`, location: site.location, note: '100%', tone: '' });
    expect(map.pins.filter((p) => p.kind === 'open').map((p) => p.location)).toEqual(openLocations(g.world));
    expect(map.pins.map((p) => p.location).sort()).toEqual([...LOCATION_IDS].sort());
    expect(map.hint).toMatch(/^Lines run from your HQ to each site/);
  });

  it('before any site, shows HQ and hollow markers for the rest, and says to click one', () => {
    const map = networkVM(inEra(SITES_ERA)).map;
    expect(map.pins.map((p) => p.kind)).toEqual(['hq', ...openLocations(inEra(SITES_ERA).world).map(() => 'open')]);
    expect(map.links).toEqual([]);
    expect(map.hint).toBe('Click a hollow marker to see what a site there would cost.');
  });

  it('runs a line from HQ to each site, in the colour of its health', () => {
    const g = inEra(SITES_ERA);
    for (let i = 0; i < LOCATION_IDS.length - 1; i++) openFirst(g);
    const want = [[1, 'w', ''], [0.6, 'y', 'warn-text'], [0.3, 'r', 'neg']] as const;
    g.world.sites.forEach((s, i) => (s.health = want[i]?.[0] ?? 1));
    const map = networkVM(g).map;
    expect(map.links).toHaveLength(want.length);
    map.links.forEach((link, i) => {
      const site = g.world.sites[i];
      if (!site) throw new Error('no site');
      expect(link.site).toBe(site.id);
      expect(link.tone).toBe(want[i]?.[2]);
      const first = link.dots[0];
      const last = link.dots[link.dots.length - 1];
      expect(first && [first.x, first.y]).toEqual(WORLD_AT[g.world.location]);
      expect(last && [last.x, last.y]).toEqual(WORLD_AT[site.location]);
      expect(new Set(link.dots.map((d) => d.c))).toEqual(new Set([want[i]?.[1]]));
      expect(map.pins.find((p) => p.key === `site:${site.id}`)?.tone).toBe(want[i]?.[2]);
    });
  });

  it('takes the short way round: a line across the date line leaves one edge and comes in at the other', () => {
    const line = mapLine([10, 30], [WORLD_W - 10, 30]);
    expect(line).toHaveLength(21);
    expect(line[0]).toEqual([10, 30]);
    expect(line[line.length - 1]).toEqual([WORLD_W - 10, 30]);
    expect(line).toContainEqual([0, 30]);
    expect(line).toContainEqual([WORLD_W - 1, 30]);
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1] ?? [0, 0];
      const [bx, by] = line[i] ?? [0, 0];
      expect(Math.min(Math.abs(bx - ax), WORLD_W - Math.abs(bx - ax))).toBeLessThanOrEqual(1);
      expect(Math.abs(by - ay)).toBeLessThanOrEqual(1);
    }
    // A short line goes straight: one pixel a column.
    const short = mapLine([10, 30], [14, 32]);
    expect(short.map(([x]) => x)).toEqual([10, 11, 12, 13, 14]);
    expect(short[short.length - 1]).toEqual([14, 32]);
  });

  it('draws each project as far as it is built', () => {
    const g = inEra(SITES_ERA);
    openFirst(g);
    expect([...marksOf(g).values()].every((m) => m.dots.length === 0)).toBe(true);
    // Half the cable is laid, in order.
    g.world.infra.building = { id: 'undersea', ticksLeft: daysOf('undersea') / 2 };
    const half = marksOf(g).get('undersea');
    if (!half) throw new Error('no cable');
    expect(half).toMatchObject({ state: 'building', pct: 50 });
    expect(half.dots.map((d) => [d.x, d.y])).toEqual(CABLE.slice(0, Math.floor(CABLE.length / 2)).map((p) => [...p]));
    expect(half.dots.every((d) => d.c === 'c')).toBe(true);
    // Everything built: the whole cable, a box in every city, the bird over the equator above HQ and its beam.
    g.world.infra.building = null;
    g.world.infra.built = [...INFRA_IDS];
    const all = marksOf(g);
    expect(all.get('undersea')?.dots).toHaveLength(CABLE.length);
    expect(all.get('edge')?.dots).toHaveLength(EDGE_AT.length * 4);
    const [hx] = WORLD_AT[g.world.location];
    const sat = all.get('satellite')?.dots ?? [];
    expect(sat).toContainEqual({ x: hx, y: EQUATOR_Y, c: 'w' });
    expect(sat.filter((d) => d.c === 'y').length).toBeGreaterThan(0);
    const birds = (id: InfraId): number => (marksOf(g).get(id)?.dots ?? []).filter((d) => d.c === 'w').length;
    expect(birds('orbit')).toBe(12);
    // Half a constellation is half its birds, on the whole of its tracks.
    g.world.infra.built = ['undersea', 'edge', 'satellite'];
    g.world.infra.building = { id: 'orbit', ticksLeft: daysOf('orbit') / 2 };
    expect(birds('orbit')).toBe(6);
  });

  it('draws the links over the projects in its overlay, and nothing elsewhere', () => {
    const map: MapVM = {
      pins: [],
      links: [{ site: 1, tone: '', dots: [{ x: 3, y: 4, c: 'w' }] }],
      marks: [{ id: 'undersea', label: 'Undersea Cable', state: 'built', pct: 100, dots: [{ x: 3, y: 4, c: 'c' }, { x: 5, y: 4, c: 'c' }] }],
      hint: '',
    };
    const rows = mapOverlay(map);
    expect(rows).toHaveLength(WORLD_H);
    expect(rows.every((r) => r.length === WORLD_W)).toBe(true);
    expect(rows[4]?.slice(0, 7)).toBe('...w.c.');
    expect(rows.join('').replace(/\./g, '')).toBe('wc');
  });

  it('keeps its pins when Network is locked, with no lines and no projects', () => {
    const vm = networkVM(createGame(5));
    expect(vm.map.pins.map((p) => p.kind)).toEqual(['hq', 'open', 'open', 'open']);
    expect(vm.map.links).toEqual([]);
    expect(vm.map.marks).toEqual([]);
  });
});
