// V22 scripts (DESIGN §28.3, decision SC1): learned from their chores or research, switched on, levelled with cash,
// paid by the hour, and each one doing its chore through the player's own commands, leaving the reserve alone. The
// two steps are run by themselves, as the timers step (stepAutomation) and the stats step (stepScriptProgress) call them.
import { describe, expect, it } from 'vitest';
import { BALANCE, SCRIPT_IDS, type EraId, type ScriptId } from '../../content/index';
import { apply, check, createGame, derive, newProfile, verifyDerived, type Contract, type Entity, type Game, type GameEvent, type Offer } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { enterNextEra } from '../../core/ops/era';
import { addSite } from '../../core/ops/sites';
import {
  automationFee, automationLevel, everyOf, feeOf, handsOff, levelPrice, levelRow, reserve, scriptOn,
} from '../../core/queries/automation';
import { allocate, anchorOf } from '../../core/queries/contracts';
import { heatHeadroom } from '../../core/queries/heat';
import { repairCostOf } from '../../core/queries/prices';
import { stepAutomation, stepScriptProgress } from '../../core/systems/automation';
import { stepStory } from '../../core/systems/story';
import { ctxFor, gameWith } from './helpers';

const AU = BALANCE.automation;
const SC = BALANCE.scripts;
const DAY = BALANCE.time.ticksPerDay;
/** The era before Autonomy, where scripts may still be switched off. */
const BEFORE_AUTONOMY = (AU.alwaysOnEra - 1) as EraId;
/** How long a renewal stays on the board. */
const R_KEEP = BALANCE.contracts.renew.keepHours;

/** Learns `id` at `level`, switched on or off, due to run now. */
function learn(g: Game, id: ScriptId, level = 1, on = true): void {
  g.world.automation.scripts[id] = { level, on, nextAt: 0, jobs: 0 };
  touchMods(g.world); // a running script's rules are in the mods
}

/** The timers step's part: every running script's fee, then each one whose hour has come. */
function runScripts(g: Game): GameEvent[] {
  const ctx = ctxFor(g);
  stepAutomation(g, ctx);
  return ctx.events;
}

/** The stats step's part: learning, the day's tally and lights out. */
function progress(g: Game): GameEvent[] {
  const ctx = ctxFor(g);
  stepScriptProgress(g, ctx);
  return ctx.events;
}

/** Puts an offer on the board, as the board would. */
function offer(g: Game, over: Partial<Offer> = {}): Offer {
  const o: Offer = { id: g.world.nextId++, client: 'Acme Web', type: 'web', compute: 5, payPerTick: 2, duration: 24, ...over };
  g.world.contracts.offers.push(o);
  return o;
}

/** The game's holders, lowest id first. */
function holders(g: Game): Entity[] {
  return Object.values(g.world.entities)
    .filter((e) => e.slots)
    .sort((a, b) => a.id - b.id);
}

/** Two racks with no cable, so two clusters: one basic server (the small one), three (the big one). An empty board. */
function twoRacks(): { g: Game; small: number; big: number } {
  const g = gameWith({ cash: 100_000, holders: [{ x: 2, y: 2, servers: ['basic'] }, { x: 6, y: 2, servers: ['basic', 'basic', 'basic'] }] });
  const [small, big] = holders(g).map((e) => e.id);
  if (small === undefined || big === undefined) throw new Error('no racks');
  g.world.contracts.offers = [];
  return { g, small, big };
}

function mmo(g: Game): Contract {
  const a = anchorOf(g.world);
  if (!a) throw new Error('no MMO');
  return a;
}

const client = (g: Game, id: number): Contract | undefined => g.world.contracts.active.find((c) => c.id === id);

/** A holder's tile, as script.ran reports where a script worked (M112). */
function tileOf(g: Game, id: number | null | undefined): { x: number; y: number } {
  const e = id === null || id === undefined ? undefined : g.world.entities[id];
  if (!e) throw new Error(`no holder ${String(id)}`);
  return { x: e.x, y: e.y };
}
const board = (g: Game): number[] => g.world.contracts.offers.map((o) => o.id);

describe('learning', () => {
  it('learns a script from its chore at level 1, switched off, once its era is reached', () => {
    const g = gameWith();
    const w = g.world;
    w.progress.exp.repairs = SC.autoRepair.need - 1;
    expect(progress(g)).toEqual([]);
    w.progress.exp.repairs = SC.autoRepair.need;
    w.progress.exp.moves = SC.scheduler.need; // the Scheduler's chore, done before its era
    expect(progress(g)).toEqual([{ t: 'script.learned', script: 'autoRepair' }]);
    expect(w.automation.scripts.autoRepair).toEqual({ level: 1, on: false, nextAt: w.tick, jobs: 0 });
    expect(scriptOn(w, 'autoRepair')).toBe(false);
    expect(w.automation.scripts.scheduler.level).toBe(0);
    w.era = SC.scheduler.era;
    expect(progress(g)).toEqual([{ t: 'script.learned', script: 'scheduler' }]);
  });

  it('learns from doing and research together, like tech', () => {
    const g = gameWith();
    g.world.progress.exp.services = SC.autoService.need / 2;
    g.world.research.study.autoService = SC.autoService.hours / 2;
    expect(progress(g)).toEqual([{ t: 'script.learned', script: 'autoService' }]);
  });

  it('in Autonomy, a script runs the moment it is learned', () => {
    const g = gameWith({ era: AU.alwaysOnEra });
    g.world.progress.exp.accepted = SC.salesDesk.need;
    progress(g);
    expect(g.world.automation.scripts.salesDesk).toMatchObject({ level: 1, on: true });
  });

  it("the Runbook's first level starts a company with Auto-repair, switched on", () => {
    const profile = newProfile();
    profile.perks.autoMaint = 1;
    expect(createGame(1, profile).world.automation.scripts.autoRepair).toMatchObject({ level: 1, on: true });
    expect(createGame(1).world.automation.scripts.autoRepair.level).toBe(0);
  });
});

describe('switching and levels', () => {
  it('switches a learned script on and off; one not learned is refused', () => {
    const g = gameWith();
    expect(check(g, { t: 'script.set', script: 'autoRepair', on: true })).toEqual({ code: 'scriptNotLearned', script: 'autoRepair' });
    learn(g, 'autoRepair', 1, false);
    expect(apply(g, { t: 'script.set', script: 'autoRepair', on: true }).ok).toBe(true);
    expect(scriptOn(g.world, 'autoRepair')).toBe(true);
    expect(apply(g, { t: 'script.set', script: 'autoRepair', on: false }).ok).toBe(true);
    expect(scriptOn(g.world, 'autoRepair')).toBe(false);
  });

  it('from Autonomy every learned script runs for good', () => {
    const g = gameWith({ era: BEFORE_AUTONOMY, cash: 1_000_000 });
    learn(g, 'autoRepair', 1, false);
    learn(g, 'scheduler', 2, false);
    expect(enterNextEra(g)).toBe(AU.alwaysOnEra);
    expect(g.world.automation.scripts.autoRepair.on).toBe(true);
    expect(g.world.automation.scripts.scheduler.on).toBe(true);
    expect(g.world.automation.scripts.salesDesk.on).toBe(false); // not learned
    expect(check(g, { t: 'script.set', script: 'autoRepair', on: false })).toEqual({ code: 'scriptsStayOn' });
    g.world.automation.scripts.autoRepair.on = false;
    expect(scriptOn(g.world, 'autoRepair')).toBe(true);
  });

  it('sells levels up to the last, each priceGrowth times the one before, and counts them for the Orchestrator', () => {
    const g = gameWith({ cash: 1_000_000 });
    const w = g.world;
    learn(g, 'autoRepair');
    for (let level = 1; level < AU.maxLevel; level++) {
      const price = Math.round(SC.autoRepair.priceBase * AU.priceGrowth ** (level - 1));
      expect(levelPrice(g, 'autoRepair')).toBe(price);
      const cash = w.cash;
      const r = apply(g, { t: 'script.level', script: 'autoRepair' });
      expect(r.ok && r.events).toEqual([{ t: 'script.levelled', script: 'autoRepair', level: level + 1 }]);
      expect(w.cash).toBe(cash - price);
    }
    expect(w.automation.scripts.autoRepair.level).toBe(AU.maxLevel);
    expect(w.progress.exp.scriptLevels).toBe(AU.maxLevel - 1);
    expect(levelPrice(g, 'autoRepair')).toBeNull();
    expect(check(g, { t: 'script.level', script: 'autoRepair' })).toEqual({ code: 'scriptMaxLevel', script: 'autoRepair' });
  });

  it('refuses a level for a script not learned, and one the cash does not cover', () => {
    const g = gameWith({ cash: SC.salesDesk.priceBase - 1 });
    expect(check(g, { t: 'script.level', script: 'salesDesk' })).toEqual({ code: 'scriptNotLearned', script: 'salesDesk' });
    learn(g, 'salesDesk');
    expect(check(g, { t: 'script.level', script: 'salesDesk' })).toEqual({ code: 'noCash', need: SC.salesDesk.priceBase });
  });
});

describe('fees and the reserve', () => {
  it("charges each running script its level's fee by the hour; one switched off is free", () => {
    const g = gameWith({ cash: 1_000 });
    learn(g, 'autoRepair', 2, false);
    runScripts(g);
    expect(g.world.cash).toBe(1_000);
    learn(g, 'autoRepair', 2);
    expect(feeOf(g, 'autoRepair')).toBeCloseTo(SC.autoRepair.fee[1], 9);
    runScripts(g);
    expect(g.world.cash).toBeCloseTo(1_000 - SC.autoRepair.fee[1], 9);
  });

  it('the Orchestrator cuts every other fee and runs every script each hour', () => {
    const g = gameWith();
    learn(g, 'autoRepair');
    expect(everyOf(g.world, 'autoRepair')).toBe(SC.autoRepair.every[0]);
    learn(g, 'orchestrator', 2);
    expect(everyOf(g.world, 'autoRepair')).toBe(1);
    expect(automationFee(g)).toBeCloseTo(SC.autoRepair.fee[0] * (1 - SC.orchestrator.cut[1]) + SC.orchestrator.fee[1], 9);
  });

  it('leaves the reserve alone: a repair it could pay for only out of the reserve waits', () => {
    const g = gameWith({ holders: [{ x: 2, y: 2, servers: [['basic', 'failed']] }] });
    const w = g.world;
    learn(g, 'autoRepair');
    const cost = repairCostOf('basic', derive(g).mods);
    const fee = automationFee(g);
    w.cash = reserve(g) + cost + fee - 0.01;
    expect(runScripts(g)).toEqual([]);
    expect(w.progress.exp.repairs).toBe(0);
    w.automation.scripts.autoRepair.nextAt = w.tick;
    w.cash = reserve(g) + cost + fee + 0.01;
    expect(runScripts(g)).toEqual([{ t: 'script.ran', script: 'autoRepair', jobs: 1, at: [{ x: 2, y: 2 }] }]);
    expect(w.progress.exp.repairs).toBe(1);
  });
});

describe('the chores', () => {
  it('Auto-repair repairs failed servers, lowest id first, as many as its level does a run, then waits its hours', () => {
    const g = gameWith({ cash: 100_000, holders: [{ x: 2, y: 2, servers: [['basic', 'failed'], 'basic', ['basic', 'failed']] }] });
    const w = g.world;
    const [rack] = holders(g);
    if (!rack?.slots) throw new Error('no rack');
    learn(g, 'autoRepair');
    expect(runScripts(g)).toEqual([{ t: 'script.ran', script: 'autoRepair', jobs: 1, at: [{ x: 2, y: 2 }] }]);
    expect(rack.slots.map((s) => s?.status ?? null)).toEqual(['repairing', 'online', 'failed', null]);
    expect(w.automation.scripts.autoRepair).toMatchObject({ nextAt: w.tick + SC.autoRepair.every[0], jobs: 1 });
    expect(w.automation.day.byScript.autoRepair).toBe(1);
    expect(runScripts(g)).toEqual([]); // its hour has not come
    w.tick = w.automation.scripts.autoRepair.nextAt;
    expect(runScripts(g)).toEqual([{ t: 'script.ran', script: 'autoRepair', jobs: 1, at: [{ x: 2, y: 2 }] }]);
    expect(rack.slots[2]?.status).toBe('repairing');
    expect(w.automation.scripts.autoRepair.jobs).toBe(2);
  });

  it('at the last level Auto-repair repairs every failed server in one run', () => {
    const g = gameWith({ cash: 100_000, holders: [{ x: 2, y: 2, servers: [['basic', 'failed'], ['basic', 'failed'], ['basic', 'failed']] }] });
    learn(g, 'autoRepair', AU.maxLevel);
    expect(runScripts(g)).toEqual([{ t: 'script.ran', script: 'autoRepair', jobs: 3, at: [{ x: 2, y: 2 }] }]);
  });

  it('script.ran says where the script worked: each holder once, in the order it worked (M112)', () => {
    const g = gameWith({
      cash: 100_000,
      holders: [
        { x: 2, y: 2, servers: [['basic', 'failed'], ['basic', 'failed']] },
        { x: 6, y: 3, servers: [['basic', 'failed']] },
      ],
    });
    learn(g, 'autoRepair', AU.maxLevel);
    const [first, second] = holders(g);
    expect(runScripts(g)).toEqual([{ t: 'script.ran', script: 'autoRepair', jobs: 3, at: [tileOf(g, first?.id), tileOf(g, second?.id)] }]);
    expect(tileOf(g, second?.id)).toEqual({ x: 6, y: 3 });
  });

  it("Auto-service gives a Quick tune to a holder worn past its level's line, earlier as it levels", () => {
    const g = gameWith({ cash: 100_000, holders: [{ x: 2, y: 2, servers: ['basic'] }, { x: 6, y: 2, servers: ['basic'] }] });
    const [less, more] = holders(g);
    const lessServer = less?.slots?.[0];
    const moreServer = more?.slots?.[0];
    if (!less || !more || !lessServer || !moreServer) throw new Error('no servers');
    lessServer.wear = levelRow(SC.autoService.serviceAt, 3);
    moreServer.wear = levelRow(SC.autoService.serviceAt, 1);
    learn(g, 'autoService');
    const events = runScripts(g);
    expect(events).toContainEqual({ t: 'rack.tuned', racks: 1, bonus: BALANCE.tune.base, ticks: BALANCE.tune.ticks });
    expect(events).toContainEqual({ t: 'script.ran', script: 'autoService', jobs: 1, at: [{ x: 6, y: 2 }] });
    expect(moreServer.wear).toBe(0);
    expect(more.tuned).toEqual({ ticks: BALANCE.tune.ticks, bonus: BALANCE.tune.base });
    expect(lessServer.wear).toBe(levelRow(SC.autoService.serviceAt, 3)); // short of the level 1 line
    learn(g, 'autoService', 3);
    runScripts(g);
    expect(lessServer.wear).toBe(0);
    expect(g.world.progress.exp.services).toBe(2);
  });

  it('the Sales Desk takes the best-paying offer with room at its busiest hour, and leaves renewals alone', () => {
    const { g, small, big } = twoRacks();
    const w = g.world;
    const poor = offer(g, { compute: 5, payPerTick: 2 });
    const huge = offer(g, { compute: 40, payPerTick: 40 }); // pays best, but no place holds 40
    const good = offer(g, { compute: 4, payPerTick: 3 });
    const renewal = offer(g, { compute: 2, payPerTick: 4, renewal: { host: small, until: w.tick + R_KEEP } });
    learn(g, 'salesDesk');
    expect(runScripts(g)).toContainEqual({ t: 'script.ran', script: 'salesDesk', jobs: 1, at: [{ x: 6, y: 2 }] });
    expect(client(g, good.id)?.host).toBe(big);
    expect(board(g)).toEqual([poor.id, huge.id, renewal.id]);
    w.tick = w.automation.scripts.salesDesk.nextAt;
    runScripts(g);
    expect(client(g, poor.id)).toBeDefined();
    expect(board(g)).toEqual([huge.id, renewal.id]);
  });

  it('from pickyFrom the Sales Desk passes on an offer paying well under the board', () => {
    const { g } = twoRacks();
    const poor = offer(g, { compute: 5, payPerTick: 2 });
    const good = offer(g, { compute: 4, payPerTick: 3 });
    const fair = offer(g, { compute: 4, payPerTick: 2.8 });
    learn(g, 'salesDesk', SC.salesDesk.pickyFrom);
    const events = runScripts(g);
    expect(client(g, good.id)).toBeDefined();
    expect(client(g, fair.id)).toBeDefined();
    // Where each went, best pay first, each place once (M112).
    const at = [...new Set([client(g, good.id)?.host, client(g, fair.id)?.host])].map((id) => tileOf(g, id));
    expect(events).toContainEqual({ t: 'script.ran', script: 'salesDesk', jobs: 2, at });
    expect(board(g)).toEqual([poor.id]);
  });

  it('the Account Manager accepts a renewal with room where the client ran, and not one too big for it', () => {
    const { g, small } = twoRacks();
    const w = g.world;
    const tooBig = offer(g, { compute: 15, renewal: { host: small, until: w.tick + R_KEEP } });
    const fits = offer(g, { compute: 5, renewal: { host: small, until: w.tick + R_KEEP } });
    learn(g, 'accountManager');
    expect(runScripts(g)).toContainEqual({ t: 'script.ran', script: 'accountManager', jobs: 1, at: [{ x: 2, y: 2 }] });
    expect(client(g, fits.id)?.host).toBe(small);
    expect(board(g)).toEqual([tooBig.id]);
    expect(w.progress.exp.renewals).toBe(1);
  });

  it('the Scheduler gives a client with nowhere to run the place with the most room', () => {
    const { g, big } = twoRacks();
    learn(g, 'scheduler');
    expect(runScripts(g)).toContainEqual({ t: 'script.ran', script: 'scheduler', jobs: 1, at: [{ x: 6, y: 2 }] });
    expect(mmo(g).host).toBe(big);
    expect(g.world.progress.exp.moves).toBe(1);
  });

  it('the Scheduler moves the newest client off a cluster that is short, to one with room for all of it', () => {
    const { g, small, big } = twoRacks();
    g.world.contracts.active = []; // without the MMO
    const older = offer(g, { compute: 6 });
    const newer = offer(g, { compute: 6 });
    for (const o of [older, newer]) {
      expect(apply(g, { t: 'offer.accept', offer: o.id }).ok).toBe(true);
      expect(apply(g, { t: 'client.host', contract: o.id, host: small }).ok).toBe(true);
    }
    expect(allocate(g).fraction[newer.id]).toBeLessThan(1);
    learn(g, 'scheduler');
    runScripts(g);
    expect(client(g, older.id)?.host).toBe(small);
    expect(client(g, newer.id)?.host).toBe(big);
    expect(allocate(g).fraction[newer.id]).toBe(1);
    expect(verifyDerived(g)).toEqual([]);
  });

  it('the Provisioner fills an empty slot of a cluster near capacity, and leaves one with room', () => {
    const g = gameWith({ era: SC.provisioner.era, cash: 100_000, holders: [{ x: 2, y: 2, servers: ['basic'] }] });
    const w = g.world;
    w.contracts.offers = [];
    w.progress.tech.push('basic'); // learned on the way to the Data Hall: the server it buys
    const [rack] = holders(g);
    if (!rack?.slots) throw new Error('no rack');
    const full = BALANCE.servers.basic.compute * SC.provisioner.nearShare;
    const first = offer(g, { compute: full - 1 });
    expect(apply(g, { t: 'offer.accept', offer: first.id }).ok).toBe(true);
    learn(g, 'provisioner');
    expect(runScripts(g)).toEqual([]);
    const second = offer(g, { compute: 1 });
    expect(apply(g, { t: 'offer.accept', offer: second.id }).ok).toBe(true);
    w.automation.scripts.provisioner.nextAt = w.tick;
    expect(runScripts(g)).toContainEqual({ t: 'script.ran', script: 'provisioner', jobs: 1, at: [{ x: 2, y: 2 }] });
    expect(rack.slots.filter((s) => s !== null)).toHaveLength(2);
    expect(w.progress.exp.serversAdded).toBe(1);
    expect(verifyDerived(g)).toEqual([]);
  });

  it('from coolFrom the Provisioner adds a server only where the rack can take its heat once it settles (B21)', () => {
    const basic = BALANCE.servers.basic;
    /** A full rack of two Rack Servers, with or without a CRAC beside it, and a Provisioner at coolFrom. */
    const busy = (cooled: boolean): { g: Game; rack: Entity } => {
      const g = gameWith({ era: SC.provisioner.era, cash: 100_000, holders: [{ x: 2, y: 2, servers: ['basic', 'basic'] }], entities: cooled ? [{ kind: 'crac', x: 3, y: 2 }] : [] });
      g.world.contracts.offers = [];
      g.world.progress.tech.push('basic');
      const [rack] = holders(g);
      if (!rack) throw new Error('no rack');
      const o = offer(g, { compute: 2 * basic.compute });
      expect(apply(g, { t: 'offer.accept', offer: o.id }).ok).toBe(true);
      learn(g, 'provisioner', SC.provisioner.coolFrom);
      return { g, rack };
    };
    const hot = busy(false);
    expect(heatHeadroom(hot.g, hot.rack)).toBeLessThan(basic.heat);
    expect(runScripts(hot.g)).toEqual([]);
    expect(hot.rack.slots?.filter((s) => s !== null)).toHaveLength(2);
    const cool = busy(true);
    expect(heatHeadroom(cool.g, cool.rack)).toBeGreaterThanOrEqual(basic.heat);
    expect(runScripts(cool.g)).toContainEqual({ t: 'script.ran', script: 'provisioner', jobs: 1, at: [{ x: 2, y: 2 }] });
    expect(cool.rack.slots?.filter((s) => s !== null)).toHaveLength(3);
  });

  it('below bestFrom the Provisioner buys more of what a rack already runs, not the cheapest (B21)', () => {
    const g = gameWith({ era: SC.provisioner.era, cash: 100_000, holders: [{ x: 2, y: 2, servers: ['pro'] }], entities: [{ kind: 'crac', x: 3, y: 2 }] });
    const w = g.world;
    w.contracts.offers = [];
    w.progress.tech.push('basic', 'pro');
    const [rack] = holders(g);
    if (!rack?.slots) throw new Error('no rack');
    const o = offer(g, { compute: BALANCE.servers.pro.compute });
    expect(apply(g, { t: 'offer.accept', offer: o.id }).ok).toBe(true);
    learn(g, 'provisioner');
    expect(SC.provisioner.bestFrom).toBeGreaterThan(1);
    expect(runScripts(g)).toContainEqual({ t: 'script.ran', script: 'provisioner', jobs: 1, at: [{ x: 2, y: 2 }] });
    expect(rack.slots.filter((s) => s !== null).map((s) => s?.kind)).toEqual(['pro', 'pro']);
  });

  it('Site Ops services a worn remote site', () => {
    const g = gameWith({ era: SC.siteOps.era, cash: 100_000 });
    const site = addSite(g, 'nordic');
    site.health = SC.siteOps.serviceAt / 2;
    learn(g, 'siteOps');
    expect(runScripts(g)).toContainEqual({ t: 'script.ran', script: 'siteOps', jobs: 1, at: [] });
    expect(site.health).toBe(1);
    expect(g.world.progress.exp.siteServices).toBe(1);
  });

  it('Site Ops hosts a client short at HQ on a site with room for its busiest hour', () => {
    const g = gameWith({ era: SC.siteOps.era, cash: 100_000 });
    const site = addSite(g, 'nordic');
    learn(g, 'siteOps');
    runScripts(g);
    expect(mmo(g).host).toBe(site.id);
  });
});

describe('the automation level, Hands-off and lights out', () => {
  it('the automation level adds up the levels of every learned script', () => {
    const g = gameWith();
    expect(automationLevel(g.world)).toBe(0);
    learn(g, 'autoRepair', 2);
    learn(g, 'salesDesk', 1, false);
    expect(automationLevel(g.world)).toBe(3);
  });

  it("at the day's last hour, Hands-off becomes the share of the day's chores the scripts did", () => {
    const g = gameWith({ cash: 100_000, holders: [{ x: 2, y: 2, servers: [['basic', 'failed'], ['basic', 'failed']] }] });
    const w = g.world;
    const [rack] = holders(g);
    if (!rack) throw new Error('no rack');
    expect(handsOff(w)).toBeNull();
    learn(g, 'autoRepair');
    runScripts(g); // the first, by the script
    expect(apply(g, { t: 'server.repair', rack: rack.id, slot: 1 }).ok).toBe(true); // the second, by hand
    progress(g);
    expect(w.automation.last).toBeNull(); // the day is not over
    w.tick = DAY - 1;
    progress(g);
    expect(w.automation.last).toEqual({ chores: 2, byScripts: 1 });
    expect(handsOff(w)).toBe(0.5);
    expect(w.automation.day.byScript.autoRepair).toBe(0);
    expect(w.automation.day.start.repairs).toBe(2);
  });

  it('in Autonomy, every script at its last level puts the lights out, once', () => {
    const g = gameWith({ era: BEFORE_AUTONOMY });
    const w = g.world;
    for (const id of SCRIPT_IDS) learn(g, id, AU.maxLevel);
    expect(progress(g)).toEqual([]);
    w.era = AU.alwaysOnEra;
    expect(progress(g)).toEqual([{ t: 'lights.out', won: false, firstPlayer: w.company.firstPlayer, mmo: mmo(g).client, places: 1 }]);
    expect(w.automation.lightsOutAt).toBe(w.tick);
    expect(progress(g)).toEqual([]);
  });
});

describe("a running script's rules", () => {
  it('Auto-repair makes repairs cheaper from cheaperFrom and quicker from fasterFrom, only while it runs', () => {
    const g = gameWith();
    const { repairCostMult, repairTicks } = derive(g).mods;
    learn(g, 'autoRepair', SC.autoRepair.cheaperFrom - 1);
    expect(derive(g).mods.repairCostMult).toBeCloseTo(repairCostMult, 9);
    learn(g, 'autoRepair', SC.autoRepair.cheaperFrom);
    expect(derive(g).mods.repairCostMult).toBeCloseTo(repairCostMult * (1 - SC.autoRepair.cheaper), 9);
    expect(derive(g).mods.repairTicks).toBe(repairTicks);
    learn(g, 'autoRepair', SC.autoRepair.fasterFrom);
    expect(derive(g).mods.repairTicks).toBe(Math.max(1, Math.ceil(BALANCE.repair.ticks * SC.autoRepair.faster)));
    learn(g, 'autoRepair', SC.autoRepair.fasterFrom, false);
    expect(derive(g).mods).toMatchObject({ repairCostMult, repairTicks });
  });

  it('a running Sales Desk and Account Manager get better pay, by level', () => {
    const g = gameWith();
    expect(derive(g).mods).toMatchObject({ offerPayMult: 1, renewPayMult: 1 });
    learn(g, 'salesDesk', AU.maxLevel);
    learn(g, 'accountManager', AU.maxLevel);
    expect(derive(g).mods.offerPayMult).toBeCloseTo(1 + levelRow(SC.salesDesk.negotiate, AU.maxLevel), 9);
    expect(derive(g).mods.renewPayMult).toBeCloseTo(1 + levelRow(SC.accountManager.negotiate, AU.maxLevel), 9);
    learn(g, 'salesDesk', AU.maxLevel, false);
    expect(derive(g).mods.offerPayMult).toBe(1);
  });
});

describe('the first script moment (V22, DESIGN §28.5.2)', () => {
  /** Runs the events step until it tells nothing new; the moments told. */
  function tell(g: Game): string[] {
    const told: string[] = [];
    for (;;) {
      const ctx = ctxFor(g);
      stepStory(g, ctx);
      const ids = ctx.events.flatMap((e) => (e.t === 'moment' ? [e.id] : []));
      if (!ids.length) return told;
      told.push(...ids);
    }
  }

  it('is told once, in the Basement or the Garage, when a script first does a chore', () => {
    for (const era of [1, 2] as EraId[]) {
      const g = gameWith({ era });
      learn(g, 'autoRepair');
      expect(tell(g)).not.toContain('firstScript'); // learned, but it has done nothing yet
      g.world.automation.scripts.autoRepair.jobs = 1;
      expect(tell(g)).toContain('firstScript');
      expect(tell(g)).toEqual([]);
      expect(g.world.story.moments.filter((m) => m === 'firstScript')).toHaveLength(1);
    }
  });

  it('is not told from the Data Hall on', () => {
    const g = gameWith({ era: 3 });
    learn(g, 'autoRepair');
    g.world.automation.scripts.autoRepair.jobs = 1;
    expect(tell(g)).not.toContain('firstScript');
  });
});
