// v2.0 remote sites and Founder's Calls (DESIGN §25.5, §25.7; decisions SI1, FC1).
import { describe, expect, it } from 'vitest';
import { advanceEra, answerCall, expandSite, openSite, openSiteError, serviceSite, setSiteHost, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { gameCapacity, targetAudience } from '../src/sim/studio';
import { mods } from '../src/sim/modifiers';
import { hqBlueprint, moduleCost, reachMult, siteCompute, siteCostPerHour, siteOpenCost, sitePue, siteWearMult } from '../src/sim/sites';
import { CALLS, callAnswered } from '../src/sim/story';
import { runTicks, tick } from '../src/sim/tick';
import type { GameState, LiveGame } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const SI = BALANCE.sites;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

const game = (id: number): LiveGame => ({ id, title: `G${id}`, genre: 'mmo', size: 'small', model: 'f2p', quality: 60, sentiment: 60, players: 500, peak: 500, freshness: 1, launchedAt: 0, launchTicks: 0, viralTicks: 0, revenue: 0, lastRevenue: 50, served: 1, dlcs: 0, updates: 0, hype: 0, overhyped: false, eventTicks: 0, eventReadyAt: 0, events: 0 });

/** A Network-era company with cash, a live game, and nothing scheduled. */
function network(): GameState {
  const s = stateWith({ tier: 4, cash: 1e6, racks: [{ x: 1, y: 1, servers: ['basic', 'basic'] }] });
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  s.studio.games.push(game(900));
  return s;
}

describe('remote sites (DESIGN §25.5)', () => {
  it('open in another climate, copy HQ’s blueprint, and cost more each time', () => {
    const s = network();
    expect(openSiteError(s, s.location)).toMatch(/HQ is already there/);
    const one = ok(openSite(deepFreeze(s), 'nordic'));
    const site = one.sites[0];
    expect(site).toMatchObject({ location: 'nordic', modules: 1, health: 1, host: null });
    expect(site?.wattsPerCompute).toBeCloseTo(hqBlueprint(s));
    expect(s.cash - one.cash).toBe(SI.openCost);
    expect(openSiteError(one, 'nordic')).toMatch(/already have a site/);
    expect(siteOpenCost(one)).toBe(Math.round(SI.openCost * SI.openGrowth));
  });

  it('a cold climate runs cheaper and wears slower than a hot one', () => {
    expect(sitePue('nordic')).toBeLessThan(sitePue('desert'));
    expect(siteWearMult('nordic')).toBeLessThan(siteWearMult('desert'));
    const s = ok(openSite(ok(openSite(network(), 'nordic')), 'desert'));
    const [nordic, desert] = s.sites;
    if (!nordic || !desert) throw new Error('sites');
    const per = (x: typeof nordic) => siteCostPerHour(s, x) / BALANCE.locations[x.location].electricityMult;
    expect(per(nordic)).toBeLessThan(per(desert));
  });

  it('hosting a game adds its compute; every site widens every audience', () => {
    const s = network();
    const g = s.studio.games[0];
    if (!g) throw new Error('game');
    const before = gameCapacity(s, g, mods(s));
    const audience = targetAudience(s, g);
    const t = ok(openSite(s, 'nordic'));
    const id = t.sites[0]?.id ?? -1;
    const hosted = ok(setSiteHost(t, id, g.id));
    expect(gameCapacity(hosted, g, mods(hosted))).toBeCloseTo(before + SI.computePerModule);
    expect(targetAudience(hosted, g)).toBeCloseTo(audience * (1 + SI.reachPerSite));
    expect(reachMult(hosted)).toBeCloseTo(1 + SI.reachPerSite);
    const bigger = ok(expandSite(hosted, id));
    expect(bigger.sites[0]?.modules).toBe(2);
    expect(hosted.cash - bigger.cash).toBe(moduleCost({ modules: 1 }));
  });

  it("a DDoS on HQ cuts HQ's servers, never a site's (SI1)", () => {
    const s = network();
    const g = s.studio.games[0];
    const rack = s.entities[0];
    if (!g || !rack) throw new Error('setup');
    rack.task = { kind: 'live', id: g.id };
    const t = ok(openSite(s, 'nordic'));
    const hosted = ok(setSiteHost(t, t.sites[0]?.id ?? -1, g.id));
    const calm = gameCapacity(hosted, g, mods(hosted));
    expect(calm).toBeGreaterThan(SI.computePerModule); // HQ's rack and the site both serve it
    // An attack far beyond any defence leaks everything public at HQ.
    const hit: GameState = { ...hosted, ddos: { ...hosted.ddos, active: { strength: 1e9, ticksLeft: 5, leaked: true, worst: 0 } } };
    expect(gameCapacity(hit, g, mods(hit))).toBeCloseTo(SI.computePerModule);
  });

  it('sites wear, lose capacity down to a floor, cost power every hour, and a service restores them', () => {
    const s = ok(openSite(network(), 'desert'));
    const later = runTicks(s, 200).state;
    const site = later.sites[0];
    if (!site) throw new Error('site');
    expect(site.health).toBeLessThan(1);
    expect(siteCompute(site)).toBeLessThan(SI.computePerModule);
    expect(siteCompute({ modules: 1, health: 0 })).toBeCloseTo(SI.computePerModule * SI.healthFloor);
    const fixed = ok(serviceSite(later, site.id));
    expect(fixed.sites[0]?.health).toBe(1);
    expect(fixed.exp.fixes).toBe(later.exp.fixes + 1);
    // Power: one tick with a site costs its hourly bill on top.
    const quiet = network();
    const withSite = ok(openSite(quiet, 'nordic'));
    const a = tick(quiet).state.cash - quiet.cash;
    const b = tick(withSite).state.cash - withSite.cash;
    expect(a - b).toBeCloseTo(siteCostPerHour(withSite, withSite.sites[0]!), 6); // the site exists: non-null is safe
  });

  it('the Network era’s act opens the second site where you pick', () => {
    const s = stateWith({ tier: 3, cash: 1e6 });
    s.studio.games.push(game(1), game(2));
    s.exp.peakPlayers = 1e6;
    s.reputation = 100;
    expect(advanceEra(s).ok).toBe(false);
    const next = ok(advanceEra(s, 'metro'));
    expect(next.tier).toBe(4);
    expect(next.sites.map((x) => x.location)).toEqual(['metro']);
  });

  it("sites' power joins the hour's bill, so budgets built on it (the autopilots' reserve) count it", () => {
    const withSite = ok(openSite(network(), 'nordic'));
    const site = withSite.sites[0];
    if (!site) throw new Error('no site');
    const billed = tick(withSite).state.energy.lastBill;
    const hqOnly = tick({ ...withSite, sites: [] }).state.energy.lastBill;
    expect(billed).toBeCloseTo(hqOnly + siteCostPerHour(withSite, site, mods(withSite)), 6);
  });

  it('a game that is gone frees its site; sites round-trip through a save', () => {
    let s = ok(openSite(network(), 'nordic'));
    s = ok(setSiteHost(s, s.sites[0]?.id ?? -1, 900));
    s.studio.games = [];
    expect(tick(s).state.sites[0]?.host).toBeNull();
    const r = deserialize(serialize(s));
    expect(r.ok && r.state.sites).toEqual(s.sites);
  });
});

describe("Founder's Calls (DESIGN §25.7)", () => {
  /** A Garage company whose first call is due now. */
  function due(): GameState {
    const s = stateWith({ tier: 2, cash: 1e5 });
    s.events.nextAt = 1e9;
    s.ddos.nextAt = 1e9;
    s.studio.games.push(game(900));
    s.company.flagship = 900;
    s.story.nextCallAt = s.tick + 1;
    return s;
  }

  it('arrive on their schedule, from the Garage, on the story stream only', () => {
    const s = due();
    const r = tick(deepFreeze(s));
    expect(r.state.story.call).not.toBeNull();
    expect(r.events.some((e) => e.type === 'toast' && e.text.startsWith('📜'))).toBe(true);
    expect(r.state.rng).toEqual(tick(s).state.rng); // the main stream doesn't care
    const basement = { ...due(), tier: 1 as const };
    expect(tick(basement).state.story.call).toBeNull();
  });

  it('an answer applies its option, is remembered, and schedules the next call', () => {
    const s = tick(due()).state;
    const id = s.story.call?.id ?? '';
    const answered = ok(answerCall(s, 0));
    expect(answered.story.call).toBeNull();
    expect(callAnswered(answered, id)).toBe(0);
    expect(answered.story.nextCallAt).toBeGreaterThan(answered.tick);
    expect(answerCall(answered, 0).ok).toBe(false);
  });

  it('an unanswered call takes its default when time runs out', () => {
    let s = tick(due()).state;
    const id = s.story.call?.id ?? '';
    const def = CALLS.find((c) => c.id === id);
    s = runTicks(s, BALANCE.story.callDays * BALANCE.time.ticksPerDay).state;
    expect(s.story.call?.id === id).toBe(false);
    expect(callAnswered(s, id)).toBe(def?.fallback);
  });

  it('every call has two answers that say what they do, and a real era', () => {
    const s = due();
    for (const c of CALLS) {
      expect(c.options).toHaveLength(2);
      for (const o of c.options) expect(o.summary(s).length).toBeGreaterThan(3);
      expect(c.era).toBeGreaterThanOrEqual(BALANCE.story.callFromEra);
      expect(c.text(s).length).toBeGreaterThan(10);
    }
    expect(new Set(CALLS.map((c) => c.id)).size).toBe(CALLS.length);
  });

  it("'Let it go' really switches your MMO off: it leaves the studio and frees its servers and sites", () => {
    const s = stateWith({ tier: 6, cash: 0, racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    s.studio.games.push(game(900));
    s.company.flagship = 900;
    const rack = s.entities[0];
    if (rack) rack.task = { kind: 'live', id: 900 };
    s.sites.push({ id: 950, location: 'nordic', modules: 1, health: 1, host: 900, wattsPerCompute: SI.defaultWattsPerCompute, openedAt: 0 });
    s.story.call = { id: 'sunset', until: s.tick + 10 };
    const off = ok(answerCall(s, 1));
    expect(off.studio.games.some((g) => g.id === 900)).toBe(false);
    expect(off.studio.past.map((g) => g.id)).toContain(900);
    expect(off.entities[0]?.task).toBeUndefined();
    expect(off.sites[0]?.host).toBeNull();
    expect(off.cash).toBe(BALANCE.story.sunsetCost);
    const kept = ok(answerCall(s, 0));
    expect(kept.studio.games.some((g) => g.id === 900)).toBe(true);
  });

  it('selling your MMO also drops its DLC in progress, so no project is left without a game', () => {
    const s = stateWith({ tier: 3, cash: 0, racks: [{ x: 1, y: 1, servers: ['basic'] }, { x: 3, y: 1, servers: ['basic'] }] });
    s.studio.games.push(game(900));
    s.company.flagship = 900;
    const [live, dev] = s.entities;
    if (live) live.task = { kind: 'live', id: 900 };
    s.studio.projects.push({ id: 901, kind: 'dlc', gameId: 900, title: 'G900: More', genre: 'mmo', size: 'small', model: 'f2p', work: 10, need: 100, startedAt: 0, hype: 0, campaigns: [] });
    if (dev) dev.task = { kind: 'dev', id: 901 };
    s.story.call = { id: 'publisher', until: s.tick + 10 };
    const sold = ok(answerCall(s, 0));
    expect(sold.studio.projects).toHaveLength(0);
    expect(sold.entities[1]?.task).toBeUndefined();
  });

  it('selling your MMO to a publisher takes it out of your studio and its servers go back to gigs', () => {
    const s = stateWith({ tier: 3, cash: 0, racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    s.studio.games.push(game(900));
    s.company.flagship = 900;
    const rack = s.entities[0];
    if (rack) rack.task = { kind: 'live', id: 900 };
    s.story.call = { id: 'publisher', until: s.tick + 10 };
    const sold = ok(answerCall(s, 0));
    expect(sold.studio.games).toHaveLength(0);
    expect(sold.studio.past.map((g) => g.id)).toContain(900);
    expect(sold.entities[0]?.task).toBeUndefined();
    expect(sold.cash).toBeGreaterThanOrEqual(BALANCE.story.offerMin);
  });

  it('never asks you to open-source an MMO you sold or switched off (regression)', () => {
    const openSource = CALLS.find((c) => c.id === 'openSource');
    if (!openSource) throw new Error('openSource call missing');
    const s = stateWith({ tier: 5, cash: 1e6 });
    s.studio.games.push(game(900));
    s.company.flagship = 900;
    expect(openSource.when(s)).toBe(true);
    // Sold to the publisher: the game leaves the studio, but company.flagship keeps its id.
    s.story.call = { id: 'publisher', until: s.tick + 10 };
    const sold = ok(answerCall(s, 0));
    expect(sold.company.flagship).toBe(900);
    expect(openSource.when(sold)).toBe(false);
    // Switched off at the sunset call.
    const off = ok(answerCall({ ...s, story: { ...s.story, call: { id: 'sunset', until: s.tick + 10 } } }, 1));
    expect(openSource.when(off)).toBe(false);
  });
});
