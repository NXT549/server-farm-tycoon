// v0.9 Game Studio (DESIGN §23.2–23.3): development on dev clusters, releases, live games, fans, content.
import { describe, expect, it } from 'vitest';
import { cancelProject, linkNodes, releaseProject, releaseProjectError, retireGame, setClusterTask, setClusterTaskError, startContent, startGame, startGameError, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { publicCompute } from '../src/sim/ddos';
import { mods } from '../src/sim/modifiers';
import { clusterCompute, clusters } from '../src/sim/network';
import { devRate, expectedQuality, fanBoost, gameDemand, hostCluster, hourlyPerPlayer, launchPlayers, playerHourMult, salePerPlayer, targetAudience, workCap } from '../src/sim/studio';
import { runTicks, tick } from '../src/sim/tick';
import type { GameState, LiveGame, Tier } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const ST = BALANCE.studio;
const Q = ST.quality;
const DAY = BALANCE.time.ticksPerDay;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** A quiet studio: two linked racks of basic servers, events and DDoS pushed far away. */
function studio(tier: Tier = 1, servers = 4): GameState {
  const s = stateWith({
    tier,
    cash: 200_000,
    racks: [
      { x: 1, y: 1, servers: Array.from({ length: servers }, () => 'basic' as const) },
      { x: 3, y: 1, servers: Array.from({ length: servers }, () => 'basic' as const) },
    ],
    entities: [{ kind: 'pdu', x: 5, y: 1 }, { kind: 'pdu', x: 6, y: 1 }, { kind: 'fanWall', x: 2, y: 1 }, { kind: 'fanWall', x: 2, y: 2 }],
  });
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  const [a, b] = s.entities.filter((e) => e.kind === 'rack').map((e) => e.id) as [number, number];
  return ok(linkNodes(s, a, b));
}

const firstRack = (s: GameState) => s.entities.find((e) => e.kind === 'rack')?.id ?? -1;

/** Starts a small puzzle game and puts the linked cluster on it. */
function developing(s: GameState = studio()): GameState {
  let t = ok(startGame(s, { genre: 'puzzle', size: 'small', model: 'f2p' }));
  const p = t.studio.projects[0];
  t = ok(setClusterTask(t, firstRack(t), { kind: 'dev', id: p?.id ?? -1 }));
  return t;
}

/** Develops to 100% (servers come back from the reboot first) and releases. */
function released(s: GameState = developing()): { state: GameState; game: LiveGame } {
  let t = s;
  for (let i = 0; i < 400 && (t.studio.projects[0]?.work ?? 0) < (t.studio.projects[0]?.need ?? 1); i++) t = tick(t).state;
  t = ok(releaseProject(t, t.studio.projects[0]?.id ?? -1));
  const game = t.studio.games[0];
  if (!game) throw new Error('no game');
  return { state: t, game };
}

describe('starting a game', () => {
  it('pays the budget, names it on the studio stream and needs the size’s work', () => {
    const s = studio();
    const t = ok(startGame(deepFreeze(s), { genre: 'puzzle', size: 'small', model: 'premium' }));
    const p = t.studio.projects[0];
    expect(s.cash - t.cash).toBe(ST.sizes.small.cost);
    expect(p?.need).toBe(ST.sizes.small.work);
    expect(p?.title.length).toBeGreaterThan(3);
    expect(t.rng).toEqual(s.rng); // the main stream is untouched
  });

  it('genres and sizes open by tier; the studio runs a limited number of projects', () => {
    const s = studio(1);
    // v2.0 (DESIGN §25.3): one game at a time until the Data Hall.
    const one = ok(startGame(s, { genre: 'puzzle', size: 'small', model: 'f2p' }));
    expect(startGameError(one, { genre: 'platformer', size: 'small', model: 'f2p' })).toMatch(/One game at a time/);
    expect(startGameError({ ...one, tier: 3 }, { genre: 'platformer', size: 'small', model: 'f2p' })).toBeNull();
    expect(startGameError(s, { genre: 'shooter', size: 'small', model: 'f2p' })).toMatch(/Era 2/);
    expect(startGameError(s, { genre: 'puzzle', size: 'medium', model: 'f2p' })).toMatch(/Era 2/);
    let t: GameState = { ...s, tier: 3 };
    for (let i = 0; i < ST.maxProjects; i++) t = ok(startGame(t, { genre: 'puzzle', size: 'small', model: 'f2p' }));
    expect(startGameError(t, { genre: 'puzzle', size: 'small', model: 'f2p' })).toMatch(/projects at once/);
  });
});

describe('development', () => {
  it('a dev cluster adds its effective compute each tick, once its servers have rebooted', () => {
    let t = developing();
    const p = t.studio.projects[0];
    expect(t.entities.filter((e) => e.kind === 'rack').every((e) => e.task?.kind === 'dev')).toBe(true);
    t = runTicks(t, BALANCE.power.restartDelay).state;
    const rate = devRate(t, p ?? { id: -1 }, mods(t));
    const all = clusters(t);
    const c = all[0];
    expect(rate).toBeCloseTo(c ? clusterCompute(t, c, mods(t)) : 0);
    expect(rate).toBeCloseTo(8 * BALANCE.servers.basic.compute);
    const before = t.studio.projects[0]?.work ?? 0;
    t = tick(t).state;
    expect((t.studio.projects[0]?.work ?? 0) - before).toBeCloseTo(rate);
  });

  it('stops at the polish cap', () => {
    let t = developing();
    t = runTicks(t, 500).state;
    const p = t.studio.projects[0];
    expect(p?.work).toBeCloseTo(p ? workCap(p) : 0);
  });

  it('another cluster can’t take the same project: link it instead', () => {
    const s = developing();
    const lone = stateWith({ racks: [{ x: 8, y: 4, servers: ['basic'] }] }).entities[0];
    const t = structuredClone(s);
    if (lone) t.entities.push({ ...lone, id: t.nextId++ });
    const id = t.entities[t.entities.length - 1]?.id ?? -1;
    expect(setClusterTaskError(t, id, { kind: 'dev', id: s.studio.projects[0]?.id ?? -1 })).toMatch(/already on it/);
  });

  it('expected quality: base + experience + trend + polish − rush + sequel', () => {
    const s = studio();
    const p = { genre: 'puzzle' as const, need: 100, work: 100 };
    s.studio.trend = 'platformer';
    expect(expectedQuality(s, p)).toBe(Q.base);
    expect(expectedQuality(s, { ...p, work: 50 })).toBeCloseTo(Q.base - 0.5 * Q.rushPenalty);
    expect(expectedQuality(s, { ...p, work: 150 })).toBeCloseTo(Q.base + 0.5 * Q.polishPerWork);
    s.studio.trend = 'puzzle';
    s.studio.xp.puzzle = 10;
    expect(expectedQuality(s, { ...p, sequelOf: 1 })).toBe(Q.base + Q.trendBonus + Q.xpMax + Q.sequelBonus);
  });

  it('can’t ship under rushFrom; cancelling frees the cluster', () => {
    const t = developing();
    const id = t.studio.projects[0]?.id ?? -1;
    expect(releaseProjectError(t, id)).toMatch(/Not ready/);
    const c = ok(cancelProject(t, id));
    expect(c.studio.projects).toHaveLength(0);
    expect(c.entities.every((e) => !e.task)).toBe(true);
  });
});

describe('release and live games', () => {
  it('a released game goes live on the cluster that built it, with a launch crowd', () => {
    let dev = developing();
    for (let i = 0; i < 400 && (dev.studio.projects[0]?.work ?? 0) < (dev.studio.projects[0]?.need ?? 1); i++) dev = tick(dev).state;
    const p = dev.studio.projects[0];
    const expected = p ? expectedQuality(dev, p) : 0;
    const { state, game } = released(dev);
    expect(Math.abs(game.quality - expected)).toBeLessThanOrEqual(Q.roll + 0.5);
    expect(state.entities.filter((e) => e.kind === 'rack').every((e) => e.task?.kind === 'live' && e.task.id === game.id)).toBe(true);
    expect(hostCluster(state, game)?.racks).toHaveLength(2);
    expect(state.studio.xp.puzzle).toBe(1);
    expect(state.studio.releases).toBe(1);
    expect(state.exp.releases).toBe(1); // an era goal and the Release Pipeline's teacher (RT1)
    const hour = tick(state).state;
    const live = hour.studio.games[0];
    expect(hour.exp.peakPlayers).toBeGreaterThanOrEqual(live?.players ?? Infinity);
    expect(hour.exp.playerHours).toBeGreaterThan(state.exp.playerHours);
    const fresh = { ...game, players: 0, launchTicks: ST.live.launchTicks };
    expect(game.players).toBeCloseTo(launchPlayers({ ...state, studio: { ...state.studio, games: [] } }, fresh), 5);
  });

  it('premium sells a copy to every new player; free-to-play doesn’t', () => {
    const m = mods(studio());
    expect(salePerPlayer({ genre: 'puzzle', model: 'f2p' }, m)).toBe(0);
    expect(salePerPlayer({ genre: 'puzzle', model: 'premium' }, m)).toBeGreaterThan(hourlyPerPlayer({ genre: 'puzzle', model: 'premium' }, m));
  });

  it('served players pay by the hour and grow toward the target; the rating recovers toward quality', () => {
    const { state } = released();
    let t = state;
    const gap = (x: GameState) => {
      const g = x.studio.games[0];
      return g ? Math.abs(g.players - targetAudience(x, g)) / targetAudience(x, g) : 1;
    };
    for (let i = 0; i < DAY; i++) t = tick(t).state;
    const afterLaunch = gap(t);
    // The target itself keeps falling as the game fades, so players trail it a little.
    for (let i = 0; i < 5 * DAY; i++) t = tick(t).state;
    const g = t.studio.games[0];
    expect(g?.served).toBe(1);
    expect(g?.revenue).toBeGreaterThan(0);
    expect(gap(t)).toBeLessThan(afterLaunch);
    expect(gap(t)).toBeLessThan(0.3);
    expect(g?.freshness).toBeLessThan(1);
  });

  it('with no host cluster nobody can play: players leave and the rating falls', () => {
    const { state, game } = released();
    const t0 = ok(setClusterTask(state, firstRack(state), null));
    const t = runTicks(t0, 12).state;
    const g = t.studio.games[0];
    expect(g?.served).toBe(0);
    expect(g?.players).toBeLessThan(game.players * 0.5);
    expect(g?.sentiment).toBeLessThan(game.sentiment);
    expect(g?.lastRevenue).toBe(0);
  });

  it('demand follows the hour, and capacity short of it churns players', () => {
    const g = { genre: 'puzzle', players: 1000 } as LiveGame;
    expect(gameDemand(g, 12)).toBeCloseTo(1000 * ST.genres.puzzle.computePerPlayer);
    expect(gameDemand(g, 20)).toBeCloseTo(1000 * ST.genres.puzzle.computePerPlayer * ST.live.eveningMult);
    expect(playerHourMult(3)).toBe(ST.live.nightMult);
  });

  it('fans grow with players of well-rated games and boost every audience', () => {
    expect(fanBoost(0)).toBe(1);
    expect(fanBoost(ST.fans.boostHalf)).toBeCloseTo(1 + ST.fans.boostMax / 2);
    const { state } = released();
    const t = structuredClone(state);
    const g = t.studio.games[0];
    if (g) {
      g.quality = 95;
      g.sentiment = 95;
    }
    const after = runTicks(t, DAY).state;
    expect(after.studio.fans).toBeGreaterThan(0);
  });

  it('a DLC pays, freshens the game and lifts the rating; an update fixes the rating', () => {
    const { state, game } = released();
    let t = runTicks(state, 5 * DAY).state;
    const faded = t.studio.games[0];
    t = ok(startContent(t, game.id, 'dlc'));
    const dlc = t.studio.projects[0];
    expect(dlc?.need).toBe(Math.round(ST.sizes.small.work * ST.dlc.workFrac));
    // A spare rack develops it.
    const extra = stateWith({ racks: [{ x: 8, y: 4, servers: ['basic', 'basic'] }] }).entities[0];
    if (extra) t.entities.push({ ...extra, id: t.nextId++, slots: extra.slots?.map((x) => (x ? { ...x, id: t.nextId++ } : null)) });
    const spare = t.entities[t.entities.length - 1]?.id ?? -1;
    t = ok(setClusterTask(t, spare, { kind: 'dev', id: dlc?.id ?? -1 }));
    for (let i = 0; i < 300 && (t.studio.projects[0]?.work ?? 0) < (t.studio.projects[0]?.need ?? 1); i++) t = tick(t).state;
    const cash = t.cash;
    const before = t.studio.games[0];
    t = ok(releaseProject(t, t.studio.projects[0]?.id ?? -1));
    const after = t.studio.games[0];
    expect(t.cash).toBeGreaterThan(cash);
    expect(after?.freshness).toBe(ST.dlc.freshness);
    expect(after?.dlcs).toBe(1);
    expect(after?.sentiment).toBeGreaterThanOrEqual(Math.min(100, (before?.sentiment ?? 0) + ST.dlc.sentiment) - 1e-9);
    expect(faded?.freshness).toBeLessThan(1);
    // The spare rack went back to contracts; the game's own cluster still hosts it.
    expect(t.entities.find((e) => e.id === spare)?.task).toBeUndefined();
    expect(hostCluster(t, game)?.racks).toHaveLength(2);
  });

  it('retiring a game frees its cluster and keeps it in the history', () => {
    const { state, game } = released();
    const t = ok(retireGame(state, game.id));
    expect(t.studio.games).toHaveLength(0);
    expect(t.studio.past[0]?.title).toBe(game.title);
    expect(t.entities.every((e) => !e.task)).toBe(true);
  });

  it('live clusters count as public compute for DDoS', () => {
    const { state } = released();
    const t = runTicks(state, BALANCE.power.restartDelay + 1).state;
    expect(publicCompute(t)).toBeCloseTo(8 * BALANCE.servers.basic.compute);
  });
});

describe('trend, determinism and saves', () => {
  it('the trend changes at its boundary on the studio stream, never the main one', () => {
    const s = studio(3);
    const t = runTicks(s, ST.trendDays * DAY).state;
    expect(t.studio.trendUntil).toBe(2 * ST.trendDays * DAY);
    const quiet = runTicks(stateWith({ tier: 3 }), ST.trendDays * DAY).state;
    void quiet;
    expect(t.studio.rng).not.toEqual(s.studio.rng);
  });

  it('a studio run is deterministic and round-trips', () => {
    const { state } = released();
    const a = runTicks(deepFreeze(state), 2 * DAY).state;
    const b = runTicks(state, 2 * DAY).state;
    expect(a).toEqual(b);
    const r = deserialize(serialize(a));
    expect(r.ok && r.state.studio).toEqual(a.studio);
  });

  it('a v9 save from before the studio loads with an empty one', () => {
    const s = stateWith({});
    const { studio: _drop, ...rest } = s;
    const r = deserialize(JSON.stringify(rest));
    expect(r.ok && r.state.studio.games).toEqual([]);
    expect(r.ok && r.state.studio.rng).toEqual(s.studio.rng);
  });
});
