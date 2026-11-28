// v2.0 autopilots, Autonomy and the Course (DESIGN §25.6; decision AU1).
import { describe, expect, it } from 'vitest';
import { advanceEra, repairCost, setAutopilot, setCourse, setCourseError, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { autopilotOn, automationFee } from '../src/sim/automation';
import { mods } from '../src/sim/modifiers';
import { targetAudience } from '../src/sim/studio';
import { onlineCompute } from '../src/sim/contracts';
import { tick } from '../src/sim/tick';
import { AUTOPILOT_IDS, type Course, type GameState, type LiveGame } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const AU = BALANCE.automation;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
}

const game = (id: number, over: Partial<LiveGame> = {}): LiveGame => ({ id, title: `G${id}`, genre: 'mmo', size: 'small', model: 'f2p', quality: 60, sentiment: 60, players: 500, peak: 500, freshness: 1, launchedAt: 0, launchTicks: 0, viralTicks: 0, revenue: 0, lastRevenue: 50, served: 1, dlcs: 0, updates: 0, hype: 0, overhyped: false, eventTicks: 0, eventReadyAt: 0, events: 0, ...over });

/** A Global-era company with every autopilot learned (off), quiet. */
function global(): GameState {
  const s = stateWith({ tier: 5, cash: 1e6, racks: [{ x: 1, y: 1, servers: ['basic', ['basic', 'failed'], 'basic'] }, { x: 3, y: 1, servers: ['basic'] }] });
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  s.story.nextCallAt = 1e9;
  s.tech.push(...AUTOPILOT_IDS);
  return s;
}

describe('autopilots (DESIGN §25.6)', () => {
  it('are learned by doing their job, and switched on by the player', () => {
    const s = stateWith({ tier: 5 });
    s.events.nextAt = 1e9;
    expect(setAutopilot(s, 'autoOps', true).ok).toBe(false);
    s.exp.fixes = BALANCE.tech.autoOps.need;
    const learned = tick(s).state;
    expect(learned.tech).toContain('autoOps');
    expect(autopilotOn(learned, 'autoOps')).toBe(false);
    const on = ok(setAutopilot(learned, 'autoOps', true));
    expect(autopilotOn(on, 'autoOps')).toBe(true);
    expect(automationFee(on)).toBe(AU.feePerTick);
  });

  it('Self-healing repairs a failed server by itself, and charges its fee', () => {
    const s = ok(setAutopilot(global(), 'autoOps', true));
    const r = tick(deepFreeze(s)).state;
    const statuses = r.entities.flatMap((e) => (e.slots ?? []).filter((x) => x !== null).map((x) => x?.status));
    expect(statuses).not.toContain('failed');
    expect(r.exp.fixes).toBeGreaterThan(s.exp.fixes);
    const off = tick(global()).state;
    expect(off.entities.flatMap((e) => (e.slots ?? []).map((x) => x?.status))).toContain('failed');
  });

  it('the Release Pipeline starts content for a fading game and puts an idle cluster on it', () => {
    let s = global();
    s.studio.games.push(game(900, { freshness: 0.3 }));
    s = ok(setAutopilot(s, 'autoStudio', true));
    const r = tick(s).state;
    const p = r.studio.projects.find((x) => x.gameId === 900);
    expect(p?.kind).toBe('dlc');
    expect(r.entities.some((e) => e.task?.kind === 'dev' && e.task.id === p?.id)).toBe(true);
  });

  it('the Live-ops Director runs an event on a healthy game during a holiday or when it fades', () => {
    let s = global();
    s.studio.games.push(game(900, { freshness: 0.4 }));
    const rack = s.entities[0];
    if (rack) rack.task = { kind: 'live', id: 900 };
    s = ok(setAutopilot(s, 'autoLiveOps', true));
    const r = tick(s).state;
    expect(r.studio.games[0]?.events).toBe(1);
  });

  it('Auto-scaling points a site at the game most short of servers', () => {
    let s = global();
    s.studio.games.push(game(900, { players: 50_000 }));
    s.sites.push({ id: 700, location: 'nordic', modules: 1, health: 1, host: null, wattsPerCompute: 20, openedAt: 0 });
    s = ok(setAutopilot(s, 'autoScale', true));
    expect(tick(s).state.sites[0]?.host).toBe(900);
  });
});

describe('Autonomy and the Course (DESIGN §25.6)', () => {
  /** A Global company ready to hand over the keys. */
  function ready(): GameState {
    let s = global();
    for (const id of AUTOPILOT_IDS.slice(0, 3)) s = ok(setAutopilot(s, id, true));
    s.studio.releases = 1000;
    s.exp.peakPlayers = 1e7;
    return s;
  }

  it('handing over the keys turns every learned autopilot on for good', () => {
    const next = ok(advanceEra(ready()));
    expect(next.tier).toBe(6);
    for (const id of AUTOPILOT_IDS) expect(next.company.autopilots[id]).toBe(true);
    expect(setAutopilot(next, 'autoOps', false).ok).toBe(false);
    expect(next.tech).toContain('directives');
  });

  it('the Course needs Autonomy, then changes no more than every few days', () => {
    expect(setCourseError(ready(), 'grow')).toMatch(/comes with/);
    const s = ok(advanceEra(ready()));
    const grow = ok(setCourse(s, 'grow'));
    expect(grow.company.course).toBe('grow');
    expect(setCourseError(grow, 'craft')).toMatch(/still turning/);
    const later = { ...grow, tick: grow.tick + BALANCE.course.cooldownDays * BALANCE.time.ticksPerDay };
    expect(setCourse(later, 'craft').ok).toBe(true);
  });

  it('each course reshapes the company through its modifiers', () => {
    const s = ok(advanceEra(ready()));
    s.studio.games.push(game(901));
    const g = s.studio.games[0];
    if (!g) throw new Error('game');
    const base = targetAudience(s, g);
    const grow = ok(setCourse(s, 'grow'));
    expect(targetAudience(grow, g)).toBeCloseTo(base * BALANCE.course.grow.audience);
    expect(mods(grow).electricityMult).toBeCloseTo(mods(s).electricityMult * BALANCE.course.grow.electricity);
    expect(mods(ok(setCourse(s, 'craft'))).qualityBonus).toBe(BALANCE.course.craft.quality);
    expect(mods(ok(setCourse(s, 'community'))).fanGainMult).toBe(BALANCE.course.community.fans);
    expect(mods(ok(setCourse(s, 'harvest'))).gamePayMult).toBeCloseTo(mods(s).gamePayMult * BALANCE.course.harvest.pay);
    // Before Autonomy a course does nothing (a save can't carry one in early).
    const early = { ...global(), company: { ...global().company, course: 'grow' as const } };
    expect(mods(early).audienceMult).toBe(1);
  });

  it('in play: Craft builds slower, Community wins its rating back faster, Harvest fades faster', () => {
    // One rack hosts a game (fully served), one builds an expansion; nothing random gets in the way.
    const s = stateWith({ tier: 6, cash: 1e6, racks: [{ x: 1, y: 1, servers: ['basic', 'basic'] }, { x: 4, y: 1, servers: ['basic', 'basic'] }] });
    s.events.nextAt = 1e9;
    s.ddos.nextAt = 1e9;
    s.studio.games.push(game(901, { players: 10, peak: 10, quality: 80, sentiment: 50 }));
    s.studio.projects.push({ id: 902, kind: 'dlc', gameId: 901, title: 'G901: More', genre: 'mmo', size: 'small', model: 'f2p', work: 0, need: 1e6, startedAt: 0, hype: 0, campaigns: [] });
    const [live, dev] = s.entities;
    if (live) live.task = { kind: 'live', id: 901 };
    if (dev) dev.task = { kind: 'dev', id: 902 };
    const hour = (course: Course | null) => {
      const t = tick(course ? ok(setCourse(s, course)) : s).state;
      const g = t.studio.games[0];
      if (!g) throw new Error('game');
      return { work: t.studio.projects[0]?.work ?? 0, rating: g.sentiment - 50, faded: 1 - g.freshness };
    };
    const base = hour(null);
    expect(base.work).toBeGreaterThan(0);
    expect(base.rating).toBeGreaterThan(0); // served, so the rating climbs toward the quality
    expect(base.faded).toBeGreaterThan(0);
    expect(hour('craft').work).toBeCloseTo(base.work * BALANCE.course.craft.dev);
    expect(hour('community').rating).toBeCloseTo(base.rating * BALANCE.course.community.recover);
    expect(hour('harvest').faded).toBeCloseTo(base.faded * BALANCE.course.harvest.fade);
  });
});

describe('autopilots keep their reserve and their manners (review fixes, AU1)', () => {
  /** Cash the autopilots leave alone after this tick (automation.ts reserve()). */
  const reserveOf = (s: GameState) => Math.max(AU.reserveFloor, AU.reserveHours * (s.energy.lastBill + automationFee(s)));

  it('Self-healing never spends into the reserve, even with many servers down', () => {
    const failed: ['basic', 'failed'] = ['basic', 'failed'];
    let s = stateWith({ tier: 5, racks: [0, 1, 2].map((i) => ({ x: 1 + 2 * i, y: 1, servers: [failed, failed, failed, failed] })) });
    s.events.nextAt = 1e9;
    s.ddos.nextAt = 1e9;
    s.story.nextCallAt = 1e9;
    s.tech.push('autoOps');
    s = ok(setAutopilot(s, 'autoOps', true));
    s.cash = AU.reserveFloor + 2 * repairCost(s, 'basic');
    const r = tick(s).state;
    expect(r.cash).toBeGreaterThanOrEqual(reserveOf(r));
    const stillDown = r.entities.flatMap((e) => e.slots ?? []).filter((x) => x?.status === 'failed').length;
    expect(stillDown).toBeGreaterThan(0);
  });

  it('the Release Pipeline only buys content the spare cash can carry', () => {
    let s = global();
    s.studio.games.push(game(900, { freshness: 0.3 }));
    s = ok(setAutopilot(s, 'autoStudio', true));
    s.cash = AU.reserveFloor + BALANCE.studio.sizes.small.cost * BALANCE.studio.dlc.costFrac; // covers the DLC, not the margin
    expect(tick(s).state.studio.projects.some((p) => p.gameId === 900)).toBe(false);
  });

  it('the Release Pipeline never takes a cluster the contracts need', () => {
    let s = global();
    s.studio.games.push(game(900, { freshness: 0.3 }));
    s = ok(setAutopilot(s, 'autoStudio', true));
    // A client who needs every bit of compute the contract racks have.
    s.contracts.push({ id: 990, client: 'Big Client', type: 'web', compute: onlineCompute(s, mods(s)), payPerTick: 10, duration: 100, remaining: 100, satisfaction: 1, acceptedAtTick: 0, spikeTicks: 0 });
    const r = tick(s).state;
    expect(r.studio.projects.some((p) => p.gameId === 900)).toBe(true); // the DLC still starts
    expect(r.entities.some((e) => e.task?.kind === 'dev')).toBe(false); // but waits for a free cluster
  });

  it("an autopilot's release is announced like the player's", () => {
    let s = global();
    s = ok(setAutopilot(s, 'autoStudio', true));
    const need = BALANCE.studio.sizes.small.work;
    s.studio.projects.push({ id: 980, kind: 'game', title: 'Autoshipped', genre: 'puzzle', size: 'small', model: 'f2p', work: need * AU.releaseAt, need, startedAt: 0, hype: 0, campaigns: [] });
    const r = tick(s);
    expect(r.state.studio.games.some((g) => g.title === 'Autoshipped')).toBe(true);
    expect(r.events.some((e) => e.type === 'toast' && e.text.includes('Autoshipped is out'))).toBe(true);
  });
});
