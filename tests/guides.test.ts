// M37 feature guides (DESIGN §21.2): triggers, which guide shows next, flags and saves. The overlay
// and guide text are checked in the browser.
import { describe, expect, it } from 'vitest';
import { abandonCompany, foundCompany, markGuideSeen, releaseProject, resetGuides, sellCompany, setGuidesOff, startGame, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { chapterById } from '../src/handbook';
import { deserialize, serialize } from '../src/save';
import { createInitialState, type GameState } from '../src/state';
import { holidayStart } from '../src/sim/calendar';
import { GUIDE_CHAPTER, GUIDE_IDS, GUIDE_TRIGGERS, nextGuide, type GuideId } from '../src/tutorial';
import { deepFreeze, stateWith } from './helpers';

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** A state past the first-run tutorial, so guides are allowed. */
function playing(spec: Parameters<typeof stateWith>[0] = {}): GameState {
  const s = stateWith(spec);
  s.flags.tutorialStep = null;
  return s;
}

const fires = (id: GuideId, s: GameState) => GUIDE_TRIGGERS[id](s);

describe('guide triggers', () => {
  it('a fresh company triggers none', () => {
    const s = playing();
    for (const id of GUIDE_IDS) expect(fires(id, s), id).toBe(false);
  });

  it('problems: DDoS, failures, heat, power, wear, events', () => {
    const s = playing({ racks: [{ x: 2, y: 2, servers: ['basic', ['basic', 'failed']] }] });
    expect(fires('failure', s)).toBe(true);
    s.ddos.incoming = { startsAt: s.tick + 3, strength: 50 };
    expect(fires('ddos', s)).toBe(true);
    s.temps[2 * s.roomCols + 2] = BALANCE.heat.warn + 1;
    expect(fires('heat', s)).toBe(true);
    s.power.draw = s.power.capacity * BALANCE.guides.powerShare;
    expect(fires('power', s)).toBe(true);
    const worn = s.entities[0]?.slots?.[0];
    if (worn) worn.wear = BALANCE.wear.failFrom;
    expect(fires('wear', s)).toBe(true);
    s.events.active = [{ kind: 'heatwave', ticksLeft: 5 } as GameState['events']['active'][number]];
    expect(fires('events', s)).toBe(true);
  });

  it('growth: tiers, the studio, upgrades, the bank, clients, builds, stats, selling', () => {
    const s = playing({ tier: 2, cash: 1e6, racks: [{ x: 2, y: 2, servers: ['basic'] }] });
    for (const id of ['tierUp', 'studio', 'upgrades', 'builds'] as const) expect(fires(id, s), id).toBe(true);
    expect(fires('stats', s)).toBe(false);
    expect(fires('sell', s)).toBe(false);
    expect(fires('bank', { ...s, contractsCompleted: 1 })).toBe(true);
    expect(fires('stats', { ...s, tier: 3 })).toBe(true);
    expect(fires('sell', { ...s, tier: BALANCE.rebirth.minTier as 4 })).toBe(true);
    expect(fires('upgrades', { ...s, cash: 0 })).toBe(false);
    const offer = s.offers[0];
    if (!offer) throw new Error('no offer');
    expect(fires('clients', { ...s, offers: [{ ...offer, type: 'fintech' }] })).toBe(true);
  });

  it('the studio guide waits for servers and goes once the first game is started', () => {
    expect(fires('studio', playing({ cash: 1e6, racks: [{ x: 2, y: 2, servers: [] }] }))).toBe(false);
    const s = playing({ cash: 1e6, racks: [{ x: 2, y: 2, servers: ['basic'] }] });
    expect(fires('studio', s)).toBe(true);
    expect(fires('studio', ok(startGame(s, { genre: 'puzzle', size: 'small', model: 'f2p' })))).toBe(false);
  });

  it('studio guides: release when a project is done, lag when players are underserved, fading when a game goes stale', () => {
    const s = ok(startGame(playing({ cash: 1e6, racks: [{ x: 2, y: 2, servers: ['basic'] }] }), { genre: 'puzzle', size: 'small', model: 'f2p' }));
    const p = s.studio.projects[0];
    if (!p) throw new Error('no project');
    expect(fires('release', s)).toBe(false);
    p.work = p.need - 1;
    expect(fires('release', s)).toBe(false);
    p.work = p.need;
    expect(fires('release', s)).toBe(true);

    // Released: the game is fresh and fully served, so neither live-game guide fires yet.
    const live = ok(releaseProject(s, p.id));
    const g = live.studio.games[0];
    if (!g) throw new Error('no game');
    expect(fires('release', live)).toBe(false);
    expect(fires('lag', live)).toBe(false);
    expect(fires('fading', live)).toBe(false);

    // Lag: demand not fully served once the launch has begun (not on the release tick itself).
    g.served = 0.5;
    expect(fires('lag', live)).toBe(false);
    g.launchTicks = 1; // still launch day: a shortfall then is the launch rush, not a capacity problem
    expect(fires('lag', live)).toBe(false);
    g.launchTicks = 0;
    expect(fires('lag', live)).toBe(true);
    g.served = 1;
    expect(fires('lag', live)).toBe(false);

    // Fading: freshness below the guide's threshold.
    g.freshness = BALANCE.studio.guideFadingAt;
    expect(fires('fading', live)).toBe(false);
    g.freshness = BALANCE.studio.guideFadingAt - 0.01;
    expect(fires('fading', live)).toBe(true);
  });

  it('v1.0 live-ops guides: hype near release, holidays, live events, rivals, awards (DESIGN §24)', () => {
    const s = playing({ tier: 2, cash: 1e6, racks: [{ x: 2, y: 2, servers: ['basic'] }] });
    s.studio.projects = [{ id: 90, kind: 'game', title: 'P', genre: 'puzzle', size: 'small', model: 'f2p', work: 0, need: 100, startedAt: 0, hype: 0, campaigns: [] }];
    expect(fires('hype', s)).toBe(false);
    s.studio.projects[0]!.work = BALANCE.studio.guideHypeAt * 100;
    expect(fires('hype', s)).toBe(true);
    s.studio.projects[0]!.campaigns = ['teaser'];
    expect(fires('hype', s)).toBe(false);
    expect(fires('holiday', s)).toBe(false); // no live game yet
    expect(fires('liveEvent', s)).toBe(false);
    const game = { id: 91, title: 'G', genre: 'puzzle' as const, size: 'small' as const, model: 'f2p' as const, quality: 60, sentiment: 60, players: 100, peak: 100, freshness: 1, launchedAt: 0, launchTicks: 0, viralTicks: 0, revenue: 0, lastRevenue: 0, served: 1, dlcs: 0, updates: 0, hype: 0, overhyped: false, eventTicks: 0, eventReadyAt: 0, events: 0 };
    s.studio.games = [game];
    expect(fires('liveEvent', s)).toBe(true);
    expect(fires('liveEvent', { ...s, tier: 1 })).toBe(false);
    expect(fires('holiday', s)).toBe(false); // day 1: the first holiday is weeks away
    expect(fires('holiday', { ...s, tick: holidayStart('summerSale', 1) - BALANCE.calendar.warnDays * BALANCE.time.ticksPerDay })).toBe(true);
    expect(fires('rival', s)).toBe(false);
    s.studio.rivals.games = [{ studio: 0, title: 'R', genre: 'puzzle', quality: 70, launchesAt: 10, hotUntil: 20 }];
    expect(fires('rival', s)).toBe(true);
    expect(fires('awards', s)).toBe(false);
    s.studio.awards = [{ year: 1, result: 'lost' }];
    expect(fires('awards', s)).toBe(true);
  });

  it('the retired rack-job guides are gone', () => {
    for (const id of ['jobs', 'job_mining', 'job_shield', 'job_hosting', 'job_botfarm', 'job_science', 'job_training', 'job_trading']) {
      expect(GUIDE_IDS as readonly string[], id).not.toContain(id);
    }
  });

  it('every guide opens a real Handbook chapter', () => {
    for (const id of GUIDE_IDS) expect(chapterById(GUIDE_CHAPTER[id]), id).toBeDefined();
  });
});

describe('which guide shows next', () => {
  const crisis = () => {
    const s = playing({ tier: 2, cash: 1e6, racks: [{ x: 2, y: 2, servers: [['basic', 'failed']] }] });
    s.ddos.incoming = { startsAt: s.tick + 3, strength: 50 };
    return s;
  };

  it('urgent problems first, then the rest in order; seen guides are skipped', () => {
    const s = crisis();
    expect(nextGuide(s)).toBe('ddos');
    s.flags.guidesSeen = ['ddos'];
    expect(nextGuide(s)).toBe('failure');
    s.flags.guidesSeen = ['ddos', 'failure'];
    expect(nextGuide(s)).toBe('tierUp');
    s.flags.guidesSeen = ['ddos', 'failure', 'tierUp'];
    expect(nextGuide(s)).toBe('studio');
  });

  it('none during the first-run tutorial, with guides off, or after bankruptcy', () => {
    expect(nextGuide({ ...crisis(), flags: { ...crisis().flags, tutorialStep: 3 } })).toBeNull();
    expect(nextGuide({ ...crisis(), flags: { ...crisis().flags, guidesOff: true } })).toBeNull();
    expect(nextGuide({ ...crisis(), flags: { ...crisis().flags, gameOver: true } })).toBeNull();
  });

  it('the skill-tree guide only between companies, and nothing else then', () => {
    const s = crisis();
    s.flags.betweenRuns = true;
    expect(nextGuide(s)).toBe('skillTree');
    s.flags.guidesSeen = ['skillTree'];
    expect(nextGuide(s)).toBeNull();
  });
});

describe('guide flags', () => {
  it('marking seen is idempotent and pure; off and reset', () => {
    const s = deepFreeze(createInitialState(1));
    const seen = ok(markGuideSeen(s, 'heat'));
    expect(seen.flags.guidesSeen).toEqual(['heat']);
    expect(ok(markGuideSeen(seen, 'heat'))).toBe(seen);
    const off = ok(setGuidesOff(seen, true));
    expect(off.flags.guidesOff).toBe(true);
    const reset = ok(resetGuides(off));
    expect(reset.flags).toMatchObject({ guidesSeen: [], guidesOff: false });
  });

  it('new companies keep the profile’s guides', () => {
    const s = stateWith({ seed: 21, tier: BALANCE.rebirth.minTier as 4, lifetime: 100_000 });
    s.reputation = 60;
    s.contractsCompleted = 30;
    s.flags.guidesSeen = ['heat', 'tierUp'];
    s.flags.guidesOff = true;
    expect(ok(foundCompany(ok(sellCompany(s)))).flags).toMatchObject({ guidesSeen: ['heat', 'tierUp'], guidesOff: true });
    expect(abandonCompany(s, 3).flags).toMatchObject({ guidesSeen: ['heat', 'tierUp'], guidesOff: true });
  });

  it('older saves get guides on, none seen yet', () => {
    const raw = JSON.parse(serialize(createInitialState(4))) as { flags: Record<string, unknown> };
    delete raw.flags.guidesSeen;
    delete raw.flags.guidesOff;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok && r.state.flags).toMatchObject({ guidesSeen: [], guidesOff: false });
  });
});
