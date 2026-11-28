// v1.0 Live Ops (DESIGN §24): hype and marketing (M46), the calendar, holidays and live events (M47),
// rivals and the Game Awards (M48).
import { describe, expect, it } from 'vitest';
import { linkNodes, marketProject, marketProjectError, releaseProject, setClusterTask, startContent, startEvent, startEventError, startGame, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { reviewQuote } from '../src/entities';
import { deserialize, SAVE_VERSION, serialize } from '../src/save';
import { dayOfSeason, holidayAt, holidayEnd, holidayStart, nextHoliday, seasonOf, SEASON_TICKS, YEAR_TICKS, yearOf } from '../src/sim/calendar';
import { mods } from '../src/sim/modifiers';
import { awardResult, competitionMult, campaignCost, eventCost, expectedBar, hourlyPerPlayer, hypeAfter, hypeBoost, launchPlayers, launchRush, overhypePenalty, targetAudience } from '../src/sim/studio';
import { runTicks, tick } from '../src/sim/tick';
import type { GameState, LiveGame, RivalGame, Tier } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const ST = BALANCE.studio;
const MK = ST.marketing;
const EV = ST.event;
const DAY = BALANCE.time.ticksPerDay;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

/** A quiet studio: two linked racks of basic servers, events and DDoS pushed far away. */
function studio(tier: Tier = 1): GameState {
  const s = stateWith({
    tier,
    cash: 200_000,
    racks: [
      { x: 1, y: 1, servers: ['basic', 'basic', 'basic', 'basic'] },
      { x: 3, y: 1, servers: ['basic', 'basic', 'basic', 'basic'] },
    ],
    entities: [{ kind: 'pdu', x: 5, y: 1 }, { kind: 'pdu', x: 6, y: 1 }, { kind: 'fanWall', x: 2, y: 1 }, { kind: 'fanWall', x: 2, y: 2 }],
  });
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  const [a, b] = s.entities.filter((e) => e.kind === 'rack').map((e) => e.id) as [number, number];
  return ok(linkNodes(s, a, b));
}

const firstRack = (s: GameState) => s.entities.find((e) => e.kind === 'rack')?.id ?? -1;
const projectId = (s: GameState) => s.studio.projects[0]?.id ?? -1;

/** A small puzzle game in development on the linked cluster. */
function developing(s: GameState = studio()): GameState {
  const t = ok(startGame(s, { genre: 'puzzle', size: 'small', model: 'premium' }));
  return ok(setClusterTask(t, firstRack(t), { kind: 'dev', id: projectId(t) }));
}

/** Develops until the project reaches `share` of its work. */
function developTo(s: GameState, share: number): GameState {
  let t = s;
  for (let i = 0; i < 1000 && (t.studio.projects[0]?.work ?? 0) < share * (t.studio.projects[0]?.need ?? 1); i++) t = tick(t).state;
  return t;
}

/** Sets the project's hype right before release (no time to fade). */
function withHype(s: GameState, hype: number): GameState {
  const t = structuredClone(s);
  const p = t.studio.projects[0];
  if (p) p.hype = hype;
  return t;
}

function release(s: GameState): { state: GameState; game: LiveGame; notice: string | undefined } {
  const r = releaseProject(s, projectId(s));
  if (!r.ok) throw new Error(r.reason);
  const game = r.state.studio.games[0];
  if (!game) throw new Error('no game');
  return { state: r.state, game, notice: r.notice };
}

describe('marketing campaigns (DESIGN §24.1)', () => {
  it('cost a share of the budget, add hype and run once each', () => {
    const s = developing(studio(3));
    const p = projectId(s);
    const t = ok(marketProject(deepFreeze(s), p, 'teaser'));
    expect(s.cash - t.cash).toBe(campaignCost('small', 'teaser'));
    expect(campaignCost('small', 'teaser')).toBe(Math.round(ST.sizes.small.cost * MK.campaigns.teaser.costFrac));
    expect(t.studio.projects[0]?.hype).toBeCloseTo(MK.campaigns.teaser.hype);
    expect(marketProjectError(t, p, 'teaser')).toMatch(/Already/);
    expect(t.rng).toEqual(s.rng); // the main stream is untouched
    const u = ok(marketProject(ok(marketProject(t, p, 'trailer')), p, 'showcase'));
    expect(u.studio.projects[0]?.campaigns).toEqual(['teaser', 'trailer', 'showcase']);
  });

  it('gains shrink as hype nears 100', () => {
    expect(hypeAfter(0, 'showcase')).toBe(MK.campaigns.showcase.hype);
    expect(hypeAfter(50, 'showcase')).toBeCloseTo(50 + MK.campaigns.showcase.hype / 2);
    expect(hypeAfter(100, 'showcase')).toBe(100);
  });

  it('open by tier; DLC and updates can’t be marketed', () => {
    const s = developing(studio(1));
    expect(marketProjectError(s, projectId(s), 'teaser')).toBeNull();
    expect(marketProjectError(s, projectId(s), 'trailer')).toMatch(/Era 2/);
    expect(marketProjectError(s, projectId(s), 'showcase')).toMatch(/Era 3/);
    const live = release(developTo(s, 1)).state;
    const g = live.studio.games[0];
    const withDlc = ok(startContent(live, g?.id ?? -1, 'dlc'));
    const dlc = withDlc.studio.projects.find((x) => x.kind === 'dlc');
    expect(dlc?.hype).toBe(0);
    expect(marketProjectError(withDlc, dlc?.id ?? -1, 'teaser')).toMatch(/Only new games/);
  });

  it('needs the cash', () => {
    const s = developing();
    s.cash = campaignCost('small', 'teaser') - 1;
    expect(marketProjectError(s, projectId(s), 'teaser')).toMatch(/Not enough cash/);
  });
});

describe('hype (DESIGN §24.1)', () => {
  it('fades every tick while the game is in development', () => {
    const s = withHype(developing(), 50);
    const t = tick(s).state;
    expect(t.studio.projects[0]?.hype).toBeCloseTo(50 * (1 - MK.decay));
  });

  it('swells the launch crowd and the launch rush', () => {
    const s = release(developTo(developing(), 1.5)).state;
    const g = s.studio.games[0] as LiveGame;
    expect(launchPlayers(s, { ...g, hype: 50 }) / launchPlayers(s, { ...g, hype: 0 })).toBeCloseTo(hypeBoost(50));
    const rushing = { genre: g.genre, launchTicks: ST.live.launchTicks, hype: 50 };
    expect(launchRush(rushing)).toBeCloseTo(ST.genres[g.genre].launchSpike * hypeBoost(50));
    expect(launchRush({ ...rushing, launchTicks: 0 })).toBe(1);
  });

  it('a game that delivers wins fans; the launch crowd is bigger', () => {
    const ready = developTo(developing(), 1.5); // fully polished: quality well above the bar
    const plain = release(ready);
    const hyped = release(withHype(ready, MK.fansFrom));
    expect(hyped.game.quality).toBe(plain.game.quality); // the same review roll
    expect(hyped.game.quality).toBeGreaterThanOrEqual(expectedBar(MK.fansFrom));
    expect(hyped.game.overhyped).toBe(false);
    expect(hyped.game.hype).toBe(MK.fansFrom);
    expect(hyped.state.studio.fans - plain.state.studio.fans).toBeCloseTo(MK.fansPerHype * MK.fansFrom);
    expect(hyped.game.players).toBeGreaterThan(plain.game.players);
  });

  it('a game that falls short is overhyped: its launch rating drops by the shortfall', () => {
    const rushed = developTo(developing(), ST.quality.rushFrom); // rushed: well below a loud hype's bar
    const plain = release(rushed);
    const loud = release(withHype(rushed, 100));
    const penalty = overhypePenalty(loud.game.quality, 100);
    expect(penalty).toBeGreaterThanOrEqual(1);
    expect(loud.game.overhyped).toBe(true);
    expect(loud.game.sentiment).toBeCloseTo(Math.max(0, loud.game.quality - penalty));
    expect(plain.game.sentiment).toBe(plain.game.quality);
    expect(loud.state.studio.fans).toBe(plain.state.studio.fans);
  });

  it('the shortfall penalty is zero with no hype and grows with it', () => {
    expect(overhypePenalty(20, 0)).toBe(0);
    expect(overhypePenalty(100, 100)).toBe(0);
    expect(overhypePenalty(50, 100)).toBeCloseTo(MK.overhype * (expectedBar(100) - 50));
    expect(overhypePenalty(50, 100)).toBeGreaterThan(overhypePenalty(50, 60));
  });

  it('the release tells the player: launch notice, plus a warning when overhyped or the fans won', () => {
    const loud = release(withHype(developTo(developing(), ST.quality.rushFrom), 100));
    const r = releaseProject(withHype(developTo(developing(), ST.quality.rushFrom), 100), projectId(developing()));
    expect(r.ok && r.warning).toMatch(/overhyped/);
    expect(loud.notice).toMatch(/is out/);
    const delivered = release(withHype(developTo(developing(), 1.5), MK.fansFrom));
    expect(delivered.notice).toMatch(/is out.*lived up to the hype/);
  });

  it('a sequel starts with some hype', () => {
    // v2.0: a second game (a sequel too) waits for the Data Hall (DESIGN §25.3).
    const live = { ...release(developTo(developing(), 1)).state, tier: 3 as const };
    const g = live.studio.games[0];
    const t = ok(startGame(live, { genre: 'puzzle', size: 'small', model: 'premium', sequelOf: g?.id ?? -1 }));
    expect(t.studio.projects.find((p) => p.sequelOf === g?.id)?.hype).toBe(MK.sequelHype);
  });
});

describe('review quotes (M49)', () => {
  it('follow the quality band, picked by the game id (no RNG)', () => {
    expect(reviewQuote(95, 1)).toBe(reviewQuote(95, 1));
    expect(reviewQuote(95, 1)).not.toBe(reviewQuote(30, 1));
    expect(reviewQuote(95, 1)).toMatch(/^"[^"]+" (.+)$/);
    const out = release(developTo(developing(), 1.5));
    expect(out.notice).toContain(reviewQuote(out.game.quality, out.game.id));
  });
});

describe('saves (SV12)', () => {
  it('round-trips hype and campaigns', () => {
    const s = ok(marketProject(developing(), projectId(developing()), 'teaser'));
    const r = deserialize(serialize(s));
    expect(r.ok && r.state).toEqual(s);
  });

  it('a v10 save loads with no hype on its projects and games', () => {
    const live = { ...release(developTo(developing(), 1)).state, tier: 3 as const };
    const s = ok(startGame(live, { genre: 'puzzle', size: 'small', model: 'f2p' }));
    const old = JSON.parse(serialize(s)) as { saveVersion: number; studio: { projects: Record<string, unknown>[]; games: Record<string, unknown>[] } };
    old.saveVersion = 10;
    for (const p of old.studio.projects) {
      delete p.hype;
      delete p.campaigns;
    }
    for (const g of old.studio.games) {
      delete g.hype;
      delete g.overhyped;
    }
    const r = deserialize(JSON.stringify(old));
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.saveVersion).toBe(SAVE_VERSION);
    expect(r.state.studio.projects[0]?.hype).toBe(0);
    expect(r.state.studio.projects[0]?.campaigns).toEqual([]);
    expect(r.state.studio.games[0]?.hype).toBe(0);
    expect(r.state.studio.games[0]?.overhyped).toBe(false);
  });
});

// ---- M47: the calendar, holidays and live events (DESIGN §24.2) ----

/** A released small puzzle game, fully served, at `tier` (events open at Tier 2). */
function liveAt(tier: Tier): { state: GameState; game: LiveGame } {
  const r = release(developTo(developing(studio(tier)), 1.5));
  return { state: r.state, game: r.game };
}

const gameOf = (s: GameState) => s.studio.games[0] as LiveGame;

describe('the calendar (DESIGN §24.2)', () => {
  it('years of four seasons, days within a season', () => {
    expect(YEAR_TICKS).toBe(4 * BALANCE.calendar.seasonDays * DAY);
    expect(yearOf(0)).toBe(1);
    expect(yearOf(YEAR_TICKS)).toBe(2);
    expect(seasonOf(0)).toBe('spring');
    expect(seasonOf(SEASON_TICKS)).toBe('summer');
    expect(seasonOf(YEAR_TICKS - 1)).toBe('winter');
    expect(dayOfSeason(SEASON_TICKS + 3 * DAY + 5)).toBe(3);
  });

  it('holidays run from their start for their length, every year', () => {
    const start = holidayStart('summerSale', 1);
    expect(seasonOf(start)).toBe('summer');
    expect(holidayAt(start - 1)).toBeNull();
    expect(holidayAt(start)).toBe('summerSale');
    expect(holidayAt(holidayEnd('summerSale', 1) - 1)).toBe('summerSale');
    expect(holidayAt(holidayEnd('summerSale', 1))).toBeNull();
    expect(holidayAt(holidayStart('winterHolidays', 2))).toBe('winterHolidays');
    expect(holidayStart('winterHolidays', 2) - holidayStart('winterHolidays', 1)).toBe(YEAR_TICKS);
  });

  it('the next holiday rolls over into next year', () => {
    expect(nextHoliday(0)).toEqual({ id: 'summerSale', startsAt: holidayStart('summerSale', 1) });
    expect(nextHoliday(holidayStart('summerSale', 1))).toEqual({ id: 'winterHolidays', startsAt: holidayStart('winterHolidays', 1) });
    expect(nextHoliday(holidayStart('winterHolidays', 1))).toEqual({ id: 'summerSale', startsAt: holidayStart('summerSale', 2) });
  });
});

describe('holidays (DESIGN §24.2)', () => {
  it('every live game’s audience is × the holiday multiplier', () => {
    const { state, game } = liveAt(1);
    const outside = { ...state, tick: holidayStart('summerSale', 1) - 1 };
    const during = { ...state, tick: holidayStart('summerSale', 1) };
    expect(targetAudience(during, game) / targetAudience(outside, game)).toBeCloseTo(ST.holiday.mult);
  });

  it('warns warnDays ahead, then announces the start', () => {
    const { state } = liveAt(1);
    const warnAt = holidayStart('winterHolidays', 1) - BALANCE.calendar.warnDays * DAY - 1;
    const warned = tick({ ...state, tick: warnAt }).events.filter((e) => e.type === 'toast' && /Winter Holidays in/.test(e.text));
    expect(warned).toHaveLength(1);
    const begun = tick({ ...state, tick: holidayStart('winterHolidays', 1) - 1 }).events.filter((e) => e.type === 'toast' && /Winter Holidays begin/.test(e.text));
    expect(begun).toHaveLength(1);
    expect(tick({ ...state, tick: warnAt + 1 }).events.some((e) => e.type === 'toast' && /Winter Holidays/.test(e.text))).toBe(false);
  });
});

describe('live events (DESIGN §24.2)', () => {
  it('open at their tier, cost a share of the budget and need the cash', () => {
    const t1 = liveAt(1);
    expect(startEventError(t1.state, t1.game.id)).toMatch(/Era 2/);
    const { state, game } = liveAt(2);
    const t = ok(startEvent(deepFreeze(state), game.id));
    expect(state.cash - t.cash).toBe(eventCost(game));
    expect(eventCost(game)).toBe(Math.round(ST.sizes.small.cost * EV.costFrac));
    expect(gameOf(t).eventTicks).toBe(EV.days * DAY);
    expect(gameOf(t).events).toBe(1);
    expect(t.exp.events).toBe(state.exp.events + 1); // teaches the Live-ops Director (RT1)
    const poor = { ...state, cash: eventCost(game) - 1 };
    expect(startEventError(poor, game.id)).toMatch(/Not enough cash/);
  });

  it('raise the audience and the spend, and hold freshness', () => {
    const live = liveAt(2);
    const state = structuredClone(live.state);
    gameOf(state).model = 'f2p'; // no copy sales, so revenue is all hourly spend
    const game = gameOf(state);
    const on = ok(startEvent(state, game.id));
    expect(targetAudience(on, gameOf(on)) / targetAudience(state, game)).toBeCloseTo(EV.mult);
    const a = tick(state).state;
    const b = tick(on).state;
    // Same players at the start of the tick, so the income ratio is the spend multiplier.
    expect(gameOf(b).lastRevenue / gameOf(a).lastRevenue).toBeCloseTo(EV.payMult);
    expect(gameOf(b).freshness).toBe(gameOf(on).freshness);
    expect(gameOf(a).freshness).toBeLessThan(gameOf(state).freshness);
    expect(hourlyPerPlayer(game, mods(state))).toBeGreaterThan(0);
  });

  it('grow fans faster on a well-rated game', () => {
    const { state, game } = liveAt(2);
    const on = ok(startEvent(state, game.id));
    const base = { ...state, studio: { ...state.studio, fans: 0 } };
    const evt = { ...on, studio: { ...on.studio, fans: 0 } };
    const gainOff = tick(base).state.studio.fans;
    const gainOn = tick(evt).state.studio.fans;
    expect(gameOf(state).sentiment).toBeGreaterThan(50);
    expect(gainOn / gainOff).toBeCloseTo(EV.fanMult, 1);
  });

  it('end after their days with a toast; the next waits for the cooldown', () => {
    const { state, game } = liveAt(2);
    const on = ok(startEvent(state, game.id));
    expect(startEventError(on, game.id)).toMatch(/already running/);
    const r = runTicks(on, EV.days * DAY);
    expect(gameOf(r.state).eventTicks).toBe(0);
    expect(r.events.some((e) => e.type === 'toast' && /event is over/.test(e.text))).toBe(true);
    expect(startEventError({ ...r.state, cash: 1e6 }, game.id)).toMatch(/next event can start in/);
    const later = { ...r.state, cash: 1e6, tick: on.tick + EV.cooldownDays * DAY };
    expect(startEventError(later, game.id)).toBeNull();
  });

  it('a v11 save from before live events loads with none run', () => {
    const { state } = liveAt(2);
    const old = JSON.parse(serialize(state)) as { studio: { games: Record<string, unknown>[] } };
    for (const g of old.studio.games) {
      delete g.eventTicks;
      delete g.eventReadyAt;
      delete g.events;
    }
    const r = deserialize(JSON.stringify(old));
    if (!r.ok) throw new Error(r.reason);
    expect(gameOf(r.state)).toMatchObject({ eventTicks: 0, eventReadyAt: 0, events: 0 });
  });
});

// ---- M48: rivals and the Game Awards (DESIGN §24.3) ----

const RV = ST.rivals;
const AW = ST.awards;

/** Ticks until the first rival announcement, from a state with none scheduled. */
function firstAnnouncement(s: GameState): { state: GameState; events: ReturnType<typeof tick>['events'] } {
  let t = tick(s).state; // schedules nextAt
  const events: ReturnType<typeof tick>['events'] = [];
  for (let i = 0; i < (RV.gapMax + 1) * DAY && t.studio.rivals.games.length === 0; i++) {
    const r = tick(t);
    t = r.state;
    events.push(...r.events);
  }
  return { state: t, events };
}

function rival(over: Partial<RivalGame> = {}): RivalGame {
  return { studio: 0, title: 'Rival Game', genre: 'puzzle', quality: 80, launchesAt: 0, hotUntil: 1e9, ...over };
}

describe('rival studios (DESIGN §24.3)', () => {
  it('start at their tier and announce a game gapMin–gapMax days later, on the studio stream', () => {
    const t1 = tick(studio(1)).state;
    expect(t1.studio.rivals.nextAt).toBe(0);
    const s = studio(RV.fromTier);
    const scheduled = tick(s).state;
    const gap = (scheduled.studio.rivals.nextAt - (s.tick + 1)) / DAY;
    expect(gap).toBeGreaterThanOrEqual(RV.gapMin);
    expect(gap).toBeLessThanOrEqual(RV.gapMax);
    expect(scheduled.rng).toEqual(tick(studio(1)).state.rng); // the main stream doesn't see rivals
    const { state, events } = firstAnnouncement(s);
    const r = state.studio.rivals.games[0] as RivalGame;
    expect(r.quality).toBeGreaterThanOrEqual(RV.qualityMin);
    expect(r.quality).toBeLessThanOrEqual(RV.qualityMax);
    expect(r.launchesAt - state.tick).toBe(RV.announceDays * DAY);
    expect(r.hotUntil - r.launchesAt).toBe(RV.hotDays * DAY);
    expect(events.some((e) => e.type === 'toast' && /announce/.test(e.text))).toBe(true);
    expect(firstAnnouncement(s).state.studio.rivals).toEqual(state.studio.rivals); // deterministic
  });

  it('a hot rival game takes players from your games in its genre only', () => {
    const { state, game } = liveAt(1);
    const hot = structuredClone(state);
    hot.studio.rivals.games = [rival({ genre: game.genre, quality: 80, launchesAt: hot.tick, hotUntil: hot.tick + DAY })];
    expect(competitionMult(hot, game.genre)).toBeCloseTo(1 - RV.steal * 0.8);
    expect(competitionMult(hot, 'shooter')).toBe(1);
    expect(targetAudience(hot, game) / targetAudience(state, game)).toBeCloseTo(1 - RV.steal * 0.8);
    const announced = structuredClone(hot);
    announced.studio.rivals.games = [rival({ genre: game.genre, launchesAt: hot.tick + 1 })];
    expect(competitionMult(announced, game.genre)).toBe(1);
  });

  it('a launch counts toward the rivals’ best of the year; cooled-down games are forgotten', () => {
    const s = studio(RV.fromTier);
    s.studio.rivals.nextAt = 1e9;
    s.studio.rivals.games = [rival({ quality: 77, launchesAt: s.tick + 1, hotUntil: s.tick + 2 })];
    const out = tick(s).state;
    expect(out.studio.year.rivalBest).toEqual({ studio: 0, title: 'Rival Game', quality: 77 });
    expect(tick(out).state.studio.rivals.games).toHaveLength(0);
  });
});

describe('the Game Awards (DESIGN §24.3)', () => {
  it('results: won, nominated, lost, no entry', () => {
    expect(awardResult(null, { quality: 50 })).toBe('none');
    expect(awardResult({ quality: 80 }, null)).toBe('won');
    expect(awardResult({ quality: 80 }, { quality: 80 })).toBe('won');
    expect(awardResult({ quality: 80 - AW.nomineeGap }, { quality: 80 })).toBe('nominated');
    expect(awardResult({ quality: 79 - AW.nomineeGap }, { quality: 80 })).toBe('lost');
  });

  it('a release sets your best of the year', () => {
    const { state, game } = liveAt(1);
    expect(state.studio.year.best).toEqual({ title: game.title, quality: game.quality });
  });

  it('Game of the Year at the year’s end: fans, reputation and a prize; then a fresh year', () => {
    const s = studio(3);
    s.tick = YEAR_TICKS - 1;
    s.studio.rivals.nextAt = 1e9;
    s.studio.fans = 1000;
    s.studio.year = { best: { title: 'Mine', quality: 90 }, rivalBest: { studio: 1, title: 'Theirs', quality: 85 } };
    const r = tick(s);
    const t = r.state;
    expect(t.studio.awards).toEqual([{ year: 1, result: 'won', title: 'Mine', quality: 90, rivalTitle: 'Theirs', rivalStudio: 1, rivalQuality: 85 }]);
    expect(t.studio.fans).toBeGreaterThan(1000 * (1 + AW.fansShare) + AW.fansFlat - 50); // fans also move with the tick
    expect(t.reputation).toBeCloseTo(Math.min(100, s.reputation + AW.rep));
    expect(t.lifetimeEarnings - s.lifetimeEarnings).toBeGreaterThanOrEqual(AW.prizePerTier * 3);
    expect(t.studio.year).toEqual({ best: null, rivalBest: null });
    expect(r.events.some((e) => e.type === 'toast' && /Game of the Year 1/.test(e.text))).toBe(true);
  });

  it('a nomination brings some fans; no release means no entry', () => {
    const s = studio(3);
    s.tick = YEAR_TICKS - 1;
    s.studio.rivals.nextAt = 1e9;
    s.studio.year = { best: { title: 'Mine', quality: 82 }, rivalBest: { studio: 2, title: 'Theirs', quality: 85 } };
    const nominated = tick(s).state;
    expect(nominated.studio.awards[0]?.result).toBe('nominated');
    expect(nominated.studio.fans).toBeCloseTo(AW.nomineeFansFlat, 0);
    expect(nominated.reputation).toBe(s.reputation);
    s.studio.year = { best: null, rivalBest: { studio: 2, title: 'Theirs', quality: 85 } };
    const none = tick(s).state;
    expect(none.studio.awards[0]?.result).toBe('none');
    expect(none.studio.fans).toBe(0);
  });

  it('no awards before the rivals arrive: the year just starts afresh', () => {
    const s = studio((RV.fromTier - 1) as Tier);
    s.tick = YEAR_TICKS - 1;
    s.studio.year = { best: { title: 'Mine', quality: 60 }, rivalBest: null };
    const t = tick(s).state;
    expect(t.studio.awards).toEqual([]);
    expect(t.studio.year).toEqual({ best: null, rivalBest: null });
    expect(t.studio.fans).toBe(0);
  });

  it('a v11 save from before rivals loads with none', () => {
    const old = JSON.parse(serialize(studio(2))) as { studio: Record<string, unknown> };
    delete old.studio.rivals;
    delete old.studio.year;
    delete old.studio.awards;
    const r = deserialize(JSON.stringify(old));
    if (!r.ok) throw new Error(r.reason);
    expect(r.state.studio.rivals).toEqual({ nextAt: 0, games: [] });
    expect(r.state.studio.year).toEqual({ best: null, rivalBest: null });
    expect(r.state.studio.awards).toEqual([]);
  });
});
