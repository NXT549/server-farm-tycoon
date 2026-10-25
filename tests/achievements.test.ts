// M24: profile achievements (DESIGN §16.3, §16.4); v0.9 studio achievements (DESIGN §23.4).
import { describe, expect, it } from 'vitest';
import { foundCompany, linkNodes, releaseProject, sellCompany, setClusterTask, startGame, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { ACHIEVEMENTS, type AchievementId } from '../src/sim/achievements';
import { runTicks, tick } from '../src/sim/tick';
import { AUTOPILOT_IDS, type GameState, type LiveGame, type PastGame } from '../src/state';
import { stateWith } from './helpers';

const A = BALANCE.achievements;

function quiet(s: GameState): GameState {
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  return s;
}

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** A live game that meets none of the studio thresholds unless overridden. */
function liveGame(id: number, over: Partial<LiveGame> = {}): LiveGame {
  return {
    id,
    title: `Game ${id}`,
    genre: 'puzzle',
    size: 'small',
    model: 'f2p',
    quality: 0,
    sentiment: 0,
    players: 0,
    peak: 0,
    freshness: 1,
    launchedAt: 0,
    launchTicks: 0,
    viralTicks: 0,
    revenue: 0,
    lastRevenue: 0,
    served: 1,
    dlcs: 0,
    updates: 0,
    hype: 0,
    overhyped: false,
    eventTicks: 0,
    eventReadyAt: 0,
    events: 0,
    ...over,
  };
}

function pastGame(id: number): PastGame {
  return { id, title: `Old ${id}`, genre: 'puzzle', quality: 0, peak: 0, revenue: 0 };
}

function withGames(...games: LiveGame[]): GameState {
  const s = stateWith();
  s.studio.games = games;
  return s;
}

/** A state that meets exactly one achievement's condition. */
const MEETS: Record<AchievementId, () => GameState> = {
  firstContract: () => Object.assign(stateWith(), { contractsCompleted: 1 }),
  farAway: () => ({ ...stateWith({ tier: 4 }), sites: [{} as GameState['sites'][number]] }),
  handsOff: () => ({ ...stateWith({ tier: 5 }), tech: [...AUTOPILOT_IDS] }),
  colocation: () => stateWith({ tier: 3 }),
  hyperscaler: () => stateWith({ tier: 6 }),
  millionaire: () => stateWith({ lifetime: BALANCE.economy.winLifetime }),
  packed: () => {
    const s = stateWith({ racks: [{ x: 1, y: 1 }] });
    s.entities[0]!.slots = Array.from({ length: A.packedSlots }, (_, i) => ({ id: 1000 + i, kind: 'basic' as const, status: 'online' as const, timer: 0, wear: 0 }));
    return s;
  },
  cuttingEdge: () => stateWith({ racks: [{ x: 1, y: 1, servers: ['blade'] }] }),
  shieldsUp: () => {
    const s = stateWith();
    s.ddos.repelled = 1;
    return s;
  },
  fortress: () => {
    const s = stateWith();
    s.ddos.repelled = A.fortress;
    return s;
  },
  firstRelease: () => withGames(liveGame(1)),
  fiveStars: () => withGames(liveGame(1, { sentiment: A.fiveStars })),
  goingViral: () => withGames(liveGame(1, { players: A.viralPlayers })),
  franchise: () => withGames(liveGame(2, { sequelOf: 1 })),
  householdName: () => Object.assign(stateWith(), { reputation: A.householdRep }),
  secondAct: () => {
    const s = stateWith();
    s.meta.runs = 2;
    return s;
  },
  fullFloor: () => Object.assign(stateWith(), { roomCols: A.fullFloorCols }),
  portfolio: () => withGames(...Array.from({ length: A.portfolioGames }, (_, i) => liveGame(i + 1))),
  fanFavourite: () => {
    const s = stateWith();
    s.studio.fans = A.fanFavourite;
    return s;
  },
  wellOiled: () => {
    const s = stateWith();
    s.meta.serviced = A.wellOiled;
    return s;
  },
  silentRunning: () => stateWith({ tier: A.silentTier }),
  globetrotter: () => {
    const s = stateWith();
    s.meta.locations = ['hometown', 'nordic', 'desert', 'metro'];
    return s;
  },
  goodCredit: () => {
    const s = stateWith();
    s.bank.repaid = 1;
    return s;
  },
  offTheGrid: () => {
    const s = stateWith();
    s.power.draw = A.offGridW;
    s.energy.gridW = 0;
    return s;
  },
  hypeTrain: () => withGames(liveGame(1, { hype: A.hypeTrain })),
  gameOfTheYear: () => {
    const s = stateWith();
    s.studio.awards = [{ year: 1, result: 'won', title: 'Mine', quality: 90 }];
    return s;
  },
};

function byId(id: AchievementId) {
  const a = ACHIEVEMENTS.find((x) => x.id === id);
  if (!a) throw new Error(`no achievement ${id}`);
  return a;
}

describe('achievement conditions', () => {
  for (const a of ACHIEVEMENTS) {
    it(`${a.id}: met only by its own condition`, () => {
      expect(a.done(MEETS[a.id]())).toBe(true);
      expect(a.done(stateWith())).toBe(false);
    });
  }

  it('there are 26 and the ids are unique', () => {
    expect(ACHIEVEMENTS).toHaveLength(26);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(26);
  });

  it('v1.0: Hype Train needs the hype delivered; a nomination is not Game of the Year', () => {
    expect(byId('hypeTrain').done(withGames(liveGame(1, { hype: A.hypeTrain, overhyped: true })))).toBe(false);
    expect(byId('hypeTrain').done(withGames(liveGame(1, { hype: A.hypeTrain - 1 })))).toBe(false);
    const s = stateWith();
    s.studio.awards = [{ year: 1, result: 'nominated', title: 'Mine', quality: 80 }];
    expect(byId('gameOfTheYear').done(s)).toBe(false);
  });

  it('the retired rack-job achievements are gone', () => {
    const ids: string[] = ACHIEVEMENTS.map((a) => a.id);
    for (const old of ['modelCitizen', 'fiveNines', 'busted', 'diversified']) expect(ids).not.toContain(old);
  });
});

describe('studio achievements (DESIGN §23.4)', () => {
  it('Ship It counts retired games too', () => {
    const s = stateWith();
    s.studio.past = [pastGame(1)];
    expect(byId('firstRelease').done(s)).toBe(true);
  });

  it('the thresholds are inclusive and one below does not count', () => {
    expect(byId('fiveStars').done(withGames(liveGame(1, { sentiment: A.fiveStars - 1 })))).toBe(false);
    expect(byId('goingViral').done(withGames(liveGame(1, { players: A.viralPlayers - 1 })))).toBe(false);
    expect(byId('portfolio').done(withGames(...Array.from({ length: A.portfolioGames - 1 }, (_, i) => liveGame(i + 1))))).toBe(false);
    const fans = stateWith();
    fans.studio.fans = A.fanFavourite - 1;
    expect(byId('fanFavourite').done(fans)).toBe(false);
  });

  it('Going Viral and Five Stars need one game to reach the bar, not the studio as a whole', () => {
    const half = Math.ceil(A.viralPlayers / 2);
    expect(byId('goingViral').done(withGames(liveGame(1, { players: half }), liveGame(2, { players: half })))).toBe(false);
    expect(byId('fiveStars').done(withGames(liveGame(1, { sentiment: A.fiveStars - 1 }), liveGame(2, { sentiment: A.fiveStars - 1 })))).toBe(false);
  });

  it('retired games do not count for Portfolio or Franchise', () => {
    const s = stateWith();
    s.studio.past = Array.from({ length: A.portfolioGames }, (_, i) => pastGame(i + 1));
    expect(byId('portfolio').done(s)).toBe(false);
    expect(byId('franchise').done(s)).toBe(false);
  });

  it('releasing a real game unlocks Ship It on the next tick', () => {
    let s = quiet(
      stateWith({
        cash: 200_000,
        racks: [
          { x: 1, y: 1, servers: ['basic', 'basic', 'basic', 'basic'] },
          { x: 3, y: 1, servers: ['basic', 'basic', 'basic', 'basic'] },
        ],
        entities: [{ kind: 'pdu', x: 5, y: 1 }, { kind: 'pdu', x: 6, y: 1 }, { kind: 'fanWall', x: 2, y: 1 }, { kind: 'fanWall', x: 2, y: 2 }],
      }),
    );
    const [a, b] = s.entities.filter((e) => e.kind === 'rack').map((e) => e.id) as [number, number];
    s = ok(linkNodes(s, a, b));
    s = ok(startGame(s, { genre: 'puzzle', size: 'small', model: 'f2p' }));
    s = ok(setClusterTask(s, a, { kind: 'dev', id: s.studio.projects[0]?.id ?? -1 }));
    for (let i = 0; i < 400 && (s.studio.projects[0]?.work ?? 0) < (s.studio.projects[0]?.need ?? 1); i++) s = tick(s).state;
    expect(s.meta.achievements).not.toContain('firstRelease');
    s = ok(releaseProject(s, s.studio.projects[0]?.id ?? -1));
    const next = tick(s);
    expect(next.state.meta.achievements).toContain('firstRelease');
    expect(next.events.some((e) => e.type === 'toast' && /Achievement: Ship It/.test(e.text))).toBe(true);
  });
});

describe('unlocking', () => {
  it('unlocks in the stats step with a toast, only once', () => {
    const s = quiet(stateWith({ tier: 3 }));
    const first = tick(s);
    expect(first.state.meta.achievements).toContain('colocation');
    expect(first.events.some((e) => e.type === 'toast' && /Achievement: Moving Out/.test(e.text))).toBe(true);
    const again = runTicks(first.state, 5);
    expect(again.state.meta.achievements.filter((x) => x === 'colocation')).toHaveLength(1);
    expect(again.events.some((e) => e.type === 'toast' && /Achievement/.test(e.text))).toBe(false);
  });

  it('is kept when the company is sold and the next one founded', () => {
    let s = quiet(stateWith({ tier: 4, lifetime: 100_000 }));
    s = tick(s).state;
    expect(s.meta.achievements).toContain('colocation');
    const sold = sellCompany(s);
    if (!sold.ok) throw new Error(sold.reason);
    const next = foundCompany(sold.state);
    if (!next.ok) throw new Error(next.reason);
    expect(next.state.meta.achievements).toContain('colocation');
    // The new company's first tick unlocks Second Act.
    expect(tick(quiet(next.state)).state.meta.achievements).toContain('secondAct');
  });

  it('an older v4 save without the list loads with none', () => {
    const raw = JSON.parse(serialize(stateWith())) as { meta: Record<string, unknown> };
    delete raw.meta.achievements;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok && r.state.meta.achievements).toEqual([]);
  });

  it('retired achievements leave the profile on load and the rest are kept (decision SV11)', () => {
    const raw = JSON.parse(serialize(stateWith())) as { meta: Record<string, unknown> };
    raw.meta.achievements = ['colocation', 'modelCitizen', 'fiveNines', 'busted', 'diversified', 'goingViral'];
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok && r.state.meta.achievements).toEqual(['colocation', 'goingViral']);
  });
});
