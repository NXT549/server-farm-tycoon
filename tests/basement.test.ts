// v2.0 the Basement and the MMO (DESIGN §25.3, §25.4, §25.7; decisions BS1, MM1, TE2, ST1).
import { describe, expect, it } from 'vitest';
import { addServer, advanceEra, markBriefingSeen, placeEntity, releaseProject, setClusterTask, startGame, startGameError, startNewCompany, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { mods } from '../src/sim/modifiers';
import { MOMENTS } from '../src/sim/story';
import { flagshipTitle, targetAudience } from '../src/sim/studio';
import { runTicks, tick } from '../src/sim/tick';
import { allServers, kitUpTo, type GameState, type LiveGame } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

const T = BALANCE.servers.tower;

/** A new company with one shelf of `towers` towers, events pushed away. */
function basement(towers: number, seed = 3): GameState {
  let s = startNewCompany(seed);
  s.cash = 50_000;
  s.events.nextAt = 1e9;
  s = ok(placeEntity(s, 'shelf', 2, 2));
  const shelf = s.entities[0];
  if (!shelf) throw new Error('no shelf');
  for (let i = 0; i < towers; i++) s = ok(addServer(s, shelf.id, 'tower'));
  return s;
}

describe('the Basement kit (DESIGN §25.4)', () => {
  it('a new company knows only the shelf, the tower and the box fan', () => {
    const s = startNewCompany(1);
    expect(s.tech).toEqual(kitUpTo(1));
    expect(placeEntity({ ...s, cash: 1e5 }, 'rack', 1, 1).ok).toBe(false);
    expect(placeEntity({ ...s, cash: 1e5 }, 'boxFan', 1, 1).ok).toBe(true);
  });

  it('towers go on shelves and rack servers in racks', () => {
    const s = stateWith({ tier: 2, cash: 1e5 });
    s.tech.push('shelf', 'tower');
    const withShelf = ok(placeEntity(s, 'shelf', 1, 1));
    const both = ok(placeEntity(withShelf, 'rack', 3, 1));
    const [shelf, rack] = both.entities;
    const r1 = addServer(both, shelf?.id ?? -1, 'basic');
    expect(!r1.ok && r1.reason).toMatch(/Server Rack/);
    const r2 = addServer(both, rack?.id ?? -1, 'tower');
    expect(!r2.ok && r2.reason).toMatch(/Wire Shelf/);
    expect(addServer(both, shelf?.id ?? -1, 'tower').ok).toBe(true);
  });

  it('towers wear faster than rack servers', () => {
    const s = basement(1);
    const after = runTicks(s, 10).state;
    const wear = allServers(after)[0]?.server.wear ?? 0;
    expect(wear).toBeCloseTo(10 * BALANCE.wear.perTick * (BALANCE.wear.serverMult.tower ?? 1), 6);
  });
});

describe('the fuse (DESIGN §25.4)', () => {
  it('an overload in the Basement trips everything, and nothing restarts until the fuse is back', () => {
    const over = Math.floor(BALANCE.progression.eras[0].mainsW / T.watts) + 1;
    let s = basement(0);
    s = ok(placeEntity(s, 'shelf', 4, 2));
    const holders = s.entities.filter((e) => e.slots);
    let placed = 0;
    for (const h of holders) for (let i = 0; i < BALANCE.entities.shelf.slots && placed < over; i++, placed++) s = ok(addServer(s, h.id, 'tower'));
    // The last one waited for power (N1); switch everything on, as if a box fan had just been plugged in.
    for (const p of allServers(s)) p.server.status = 'online';
    const r = tick(deepFreeze(s));
    expect(allServers(r.state).every((p) => p.server.status === 'tripped')).toBe(true);
    expect(r.state.power.fuseTicks).toBe(BALANCE.power.fuseTicks - 1); // set in power, counted down in the timers step
    expect(r.events.some((e) => e.type === 'toast' && e.text.includes('fuse blew'))).toBe(true);
    // While the fuse is out, nothing restarts (and the fuse blows again once they all come back).
    const out = runTicks(r.state, BALANCE.power.fuseTicks - 1).state;
    expect(allServers(out).every((p) => p.server.status === 'tripped')).toBe(true);
  });

  it('from the Garage, an overload trips the newest servers instead', () => {
    const s = stateWith({ tier: 2, racks: [{ x: 0, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] }, { x: 1, y: 0, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    s.events.nextAt = 1e9;
    const r = tick(s).state;
    expect(r.power.fuseTicks).toBe(0);
    expect(allServers(r).some((p) => p.server.status === 'online')).toBe(true);
  });

  it('hours near the limit teach PDUs, even with no overload', () => {
    // Towers up to the strain line, then box fans to cross it without going over the fuse (TE2).
    const mains = BALANCE.progression.eras[0].mainsW;
    const line = BALANCE.power.strainShare * mains;
    const fanW = BALANCE.entities.boxFan.watts;
    const towers = Math.floor(line / T.watts);
    const fans = Math.ceil((line - towers * T.watts) / fanW);
    expect(towers * T.watts + fans * fanW).toBeLessThanOrEqual(mains); // the balance leaves room between the line and the fuse
    let s = basement(0); // one empty shelf at (2, 2)
    for (let placed = 0, x = 4; placed < towers; x += 2) {
      if (placed > 0) s = ok(placeEntity(s, 'shelf', x, 2));
      const shelf = s.entities[s.entities.length - 1];
      if (!shelf) throw new Error('no shelf');
      for (let i = 0; i < BALANCE.entities.shelf.slots && placed < towers; i++, placed++) s = ok(addServer(s, shelf.id, 'tower'));
    }
    for (let i = 0; i < fans; i++) s = ok(placeEntity(s, 'boxFan', 2 + 2 * i, 4));
    const r = tick(deepFreeze(s)).state;
    expect(r.power.overloaded).toBe(false);
    expect(r.power.fuseTicks).toBe(0);
    expect(r.power.draw).toBeGreaterThanOrEqual(line);
    expect(r.exp.overloads).toBe(s.exp.overloads + 1);
  });

  it('the fuse comes back after its hours and the servers restart', () => {
    let s = basement(BALANCE.entities.shelf.slots);
    s.power.fuseTicks = BALANCE.power.fuseTicks;
    for (const p of allServers(s)) p.server.status = 'tripped';
    // Still out for the whole countdown...
    const out = runTicks(s, BALANCE.power.fuseTicks).state;
    expect(out.power.fuseTicks).toBe(0);
    expect(allServers(out).every((p) => p.server.status === 'tripped')).toBe(true);
    // ...then they restart (they fit under the circuit) and come back online after the restart delay.
    const back = runTicks(out, 1 + BALANCE.power.restartDelay).state;
    expect(allServers(back).every((p) => p.server.status === 'online')).toBe(true);
  });
});

describe('your MMO (DESIGN §25.3)', () => {
  it('a new company starts with its MMO in development, a name and a first player', () => {
    const s = startNewCompany(9);
    const p = s.studio.projects[0];
    expect(p?.genre).toBe('mmo');
    expect(p?.work).toBe(Math.round(BALANCE.studio.sizes.small.work * BALANCE.studio.firstGame.startWork));
    expect(s.company.flagship).toBe(p?.id);
    expect(s.company.firstPlayer.length).toBeGreaterThan(2);
    expect(flagshipTitle(s)).toBe(p?.title);
    expect(startNewCompany(9)).toEqual(s); // the seed picks the names: deterministic
  });

  it('launching it moves the flagship to the live game', () => {
    let s = basement(3);
    const p = s.studio.projects[0];
    const shelf = s.entities[0];
    s = ok(setClusterTask(s, shelf?.id ?? -1, { kind: 'dev', id: p?.id ?? -1 }));
    s = { ...s, studio: { ...s.studio, projects: s.studio.projects.map((x) => ({ ...x, work: x.need })) } };
    const live = ok(releaseProject(s, p?.id ?? -1));
    const game = live.studio.games[0];
    expect(live.company.flagship).toBe(game?.id);
    expect(flagshipTitle(live)).toBe(game?.title);
  });

  it('one game at a time until the Data Hall', () => {
    const s = { ...startNewCompany(2), cash: 1e5 };
    expect(startGameError(s, { genre: 'puzzle', size: 'small', model: 'f2p' })).toMatch(/One game at a time/);
    expect(startGameError({ ...s, tier: BALANCE.studio.secondGameEra as 3 }, { genre: 'puzzle', size: 'small', model: 'f2p' })).toBeNull();
  });

  it('expansions grow an MMO for good; MMO players fade slowly; early players forgive lag', () => {
    const s = startNewCompany(2);
    const g: LiveGame = { id: 1, title: 'X', genre: 'mmo', size: 'small', model: 'f2p', quality: 60, sentiment: 60, players: 0, peak: 0, freshness: 1, launchedAt: 0, launchTicks: 0, viralTicks: 0, revenue: 0, lastRevenue: 0, served: 1, dlcs: 0, updates: 0, hype: 0, overhyped: false, eventTicks: 0, eventReadyAt: 0, events: 0 };
    const base = targetAudience(s, g);
    expect(targetAudience(s, { ...g, dlcs: 2 })).toBeCloseTo(base * (1 + 2 * BALANCE.studio.genres.mmo.dlcAudience));
    expect(BALANCE.studio.genres.mmo.fade).toBeLessThan(BALANCE.studio.genres.puzzle.fade);
    expect(mods(s).lagHitMult).toBeCloseTo(BALANCE.progression.eras[0].lagHit);
  });
});

describe('moving on (decision TE2)', () => {
  it('the new place teaches any earlier tech you never ran into', () => {
    const s = stateWith({ tier: 2 });
    s.tech = s.tech.filter((id) => id !== 'ups' && id !== 'firewall');
    s.exp.peakPlayers = 1e6;
    s.studio.releases = 100;
    s.exp.attacks = 100;
    s.cash = 1e7;
    const next = ok(advanceEra(s));
    expect(next.tech).toContain('ups');
    expect(next.tech).toContain('firewall');
  });
});

describe('moments and briefings (DESIGN §25.7)', () => {
  it('a moment fires once, in its own era, as a moment event', () => {
    let s = basement(1);
    s.exp.hotHours = 1; // "Hot in here"
    const r = tick(s);
    expect(r.events.filter((e) => e.type === 'moment').map((e) => (e.type === 'moment' ? e.id : ''))).toEqual(['hot']);
    expect(tick(r.state).events.some((e) => e.type === 'moment' && e.id === 'hot')).toBe(false);
    // In the Garage the Basement's beats never fire.
    const garage = { ...basement(1), tier: 2 as const };
    garage.exp.hotHours = 1;
    expect(tick(garage).events.some((e) => e.type === 'moment' && e.id === 'hot')).toBe(false);
  });

  it('every moment names a real era and has text', () => {
    const s = startNewCompany(1);
    for (const m of MOMENTS) {
      expect(m.era).toBeGreaterThanOrEqual(1);
      expect(m.era).toBeLessThanOrEqual(BALANCE.progression.eras.length);
      expect(m.text(s).length).toBeGreaterThan(10);
    }
    expect(new Set(MOMENTS.map((m) => m.id)).size).toBe(MOMENTS.length);
  });

  it('a briefing read is kept across companies, once per era', () => {
    const s = startNewCompany(1);
    const seen = ok(markBriefingSeen(s, 1));
    expect(seen.flags.guidesSeen).toContain('era1');
    expect(ok(markBriefingSeen(seen, 1))).toBe(seen);
  });

  it('a second game is a normal game once the Data Hall arrives', () => {
    const s = { ...startNewCompany(5), cash: 1e5, tier: 3 as const };
    const t = ok(startGame(s, { genre: 'puzzle', size: 'small', model: 'f2p' }));
    expect(t.studio.projects).toHaveLength(2);
  });
});

describe('the fuse and what never trips (review fix)', () => {
  it('fans alone over the circuit blow the fuse once, not every hour', () => {
    const s = basement(1);
    const fans = Math.ceil(BALANCE.progression.eras[0]!.mainsW / BALANCE.entities.boxFan.watts) + 1;
    for (let i = 0; i < fans; i++) s.entities.push({ id: s.nextId++, kind: 'boxFan', x: i % s.roomCols, y: s.roomRows - 1 });
    let state = s;
    let blown = 0;
    for (let i = 0; i < 12; i++) {
      const r = tick(state);
      blown += r.events.filter((e) => e.type === 'toast' && e.text.includes('fuse blew')).length;
      state = r.state;
    }
    expect(blown).toBeLessThanOrEqual(1);
    expect(state.power.fuseTicks).toBe(0);
  });
});
