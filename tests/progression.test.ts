// v2.0 eras and tech from doing (DESIGN §25.1–25.2, decisions V15, RT1). Replaces the v0.2 tier and
// licence tests (M9); the modifier layer, offer scale, room cap and v1 migration tests carry over.
import { describe, expect, it } from 'vitest';
import { addServer, advanceEra, buyUpgrade, debugUnlockAll, expandRoom, placeEntity, repairServer, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { CLIENT_LABEL, GENRE_LABEL, SIZE_LABEL } from '../src/entities';
import { deserialize, serialize, SAVE_VERSION } from '../src/save';
import { generateOffer } from '../src/sim/contracts';
import { MAX_TIER, mods, tierDef } from '../src/sim/modifiers';
import { advanceEraError, siteEra, availability, lockText, nextBreakthroughs, techProgress, tierGoals, tierUpText, v03UnlockLines } from '../src/sim/progression';
import { runTicks, tick } from '../src/sim/tick';
import { AUTOPILOT_IDS, allServers, createInitialState, GENRE_IDS, kitUpTo, SIZE_IDS, TECH_IDS, type ClientType, type Contract, type GameState, type LocationId, type Tier } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const ERAS = BALANCE.progression.eras;
type Goals = Partial<Record<'peakPlayers' | 'releases' | 'attacks' | 'liveGames' | 'rep' | 'sites' | 'autopilots', number>>;
/** The Network era's act opens a site: it needs a location (DESIGN §25.5). */
const where = (tier: Tier): LocationId | undefined => (siteEra(tier) ? 'nordic' : undefined);

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

/** A quiet state in era `from` that meets every goal of `tier` and holds exactly its move price. */
function meeting(tier: Tier, from: Tier = (tier - 1) as Tier): GameState {
  const goals = tierDef(tier).goals as Goals;
  const s = stateWith({ tier: from });
  s.events.nextAt = 1e9;
  s.exp.peakPlayers = goals.peakPlayers ?? 0;
  s.studio.releases = goals.releases ?? 0;
  s.exp.attacks = goals.attacks ?? 0;
  s.reputation = goals.rep ?? 0;
  AUTOPILOT_IDS.slice(0, goals.autopilots ?? 0).forEach((id) => {
    s.tech.push(id);
    s.company.autopilots[id] = true;
  });
  const spots: LocationId[] = ['nordic', 'desert', 'metro'];
  for (let i = 0; i < (goals.sites ?? 0); i++) s.sites.push({ id: 800 + i, location: spots[i] ?? 'metro', modules: 1, health: 1, host: null, wattsPerCompute: 20, openedAt: 0 });
  for (let i = 0; i < (goals.liveGames ?? 0); i++) {
    s.studio.games.push({ id: 900 + i, title: `G${i}`, genre: 'puzzle', size: 'small', model: 'f2p', quality: 50, sentiment: 50, players: 0, peak: 0, freshness: 1, launchedAt: 0, launchTicks: 0, viralTicks: 0, revenue: 0, lastRevenue: 0, served: 1, dlcs: 0, updates: 0, hype: 0, overhyped: false, eventTicks: 0, eventReadyAt: 0, events: 0 });
  }
  s.cash = tierDef(tier).moveCost;
  return s;
}

describe('modifier layer (DESIGN §13.7, §25.1)', () => {
  it('a fresh state gets the Basement rewards and its kit', () => {
    const s = createInitialState(1);
    expect(mods(s)).toMatchObject({ slots: ERAS[0].slots, roomMaxCols: ERAS[0].roomMaxCols, offerScale: 1, goalMult: 1, mainsW: ERAS[0].mainsW });
    expect(s.tech).toEqual(kitUpTo(1));
  });

  it('slots, room cap, offer scale, the power feed and the raised floor follow the era', () => {
    const base = mods(stateWith({ tier: 1 })).coolingMult;
    for (let t = 1; t <= MAX_TIER; t++) {
      const m = mods(stateWith({ tier: t as Tier }));
      const def = ERAS[t - 1]!;
      expect([m.slots, m.roomMaxCols, m.offerScale, m.mainsW]).toEqual([def.slots, def.roomMaxCols, def.offerScale, def.mainsW]);
      expect(m.coolingMult).toBeCloseTo(base * def.coolingMult);
    }
  });
});

describe('era goals and the turning point (decision V15)', () => {
  it('never moves on by itself: a met era waits for the act', () => {
    const s = meeting(3);
    expect(runTicks(s, 5).state.tier).toBe(2);
  });

  it('the act pays the price, moves one era, grants its kit and says what came with it', () => {
    const s = deepFreeze(meeting(3));
    const r = advanceEra(s);
    const next = ok(r);
    expect(next.tier).toBe(3);
    expect(next.cash).toBe(0);
    for (const id of kitUpTo(3)) expect(next.tech).toContain(id);
    expect(r.ok && r.notice).toBe(tierUpText(3));
    expect(tierUpText(3).startsWith('Era 3 · Data Hall')).toBe(true);
  });

  it('each goal kind and the price block the move on their own', () => {
    for (let t = 2; t <= MAX_TIER; t++) {
      const tier = t as Tier;
      for (const g of tierGoals(meeting(tier), tier)) {
        const s = meeting(tier);
        if (g.kind === 'peakPlayers') s.exp.peakPlayers = g.need - 1;
        if (g.kind === 'releases') s.studio.releases = g.need - 1;
        if (g.kind === 'attacks') s.exp.attacks = g.need - 1;
        if (g.kind === 'rep') s.reputation = g.need - 1;
        if (g.kind === 'liveGames') s.studio.games.pop();
        if (g.kind === 'sites') s.sites.pop();
        if (g.kind === 'autopilots') s.company.autopilots.autoOps = false;
        expect(advanceEra(s, where(tier)).ok, `${g.kind} at era ${t}`).toBe(false);
      }
      const poor = meeting(tier);
      poor.cash -= 1;
      expect(advanceEraError(poor)).toMatch(/Not enough cash/);
      expect(advanceEra(meeting(tier), where(tier)).ok).toBe(true);
    }
  });

  it('the Basement has no goals; the last era has no next', () => {
    expect(tierGoals(createInitialState(1), 1)).toEqual([]);
    expect(advanceEraError(stateWith({ tier: MAX_TIER }))).toBe('Already in the last era');
  });

  it('Fast Track lowers the goals (not the price)', () => {
    const s = meeting(3);
    const plain = tierGoals(s, 3).map((g) => g.need);
    s.meta.perks.fastTrack = 2;
    const fast = tierGoals(s, 3).map((g) => g.need);
    fast.forEach((n, i) => expect(n).toBeLessThanOrEqual(plain[i]!));
    expect(fast.some((n, i) => n < plain[i]!)).toBe(true);
  });

  it('the room grows to the era size around what was built, and keeps its temperatures', () => {
    const s = meeting(2, 1);
    s.roomCols = 6;
    s.roomRows = 4;
    s.temps = Array.from({ length: 24 }, (_, i) => 30 + i);
    const next = ok(advanceEra(s));
    expect(next.roomCols).toBe(Math.max(6, ERAS[1].cols));
    expect(next.roomRows).toBe(Math.max(4, ERAS[1].rows));
    expect(next.temps).toHaveLength(next.roomCols * next.roomRows);
    expect(next.temps[next.roomCols + 1]).toBe(30 + 6 + 1); // row 1, column 1 of the old 6-wide room
  });
});

describe('offer scale (decision U2)', () => {
  it('scales generated offer compute by the era, never above the scaled maximum', () => {
    const maxOf = (tier: Tier) => {
      const s = stateWith({ seed: 5, tier });
      s.reputation = 50;
      let max = 0;
      for (let i = 0; i < 200; i++) max = Math.max(max, generateOffer(s).compute);
      return max;
    };
    const C = BALANCE.contracts;
    const base = C.maxComputeBase + 50 * C.maxComputePerRep;
    expect(maxOf(1)).toBeLessThanOrEqual(base);
    expect(maxOf(6)).toBeGreaterThan(base);
    expect(maxOf(6)).toBeLessThanOrEqual(base * tierDef(6).offerScale);
  });
});

describe('tech from doing (DESIGN §25.2, decision RT1)', () => {
  it('availability says era first, then tech, then ok', () => {
    expect(availability(stateWith({ tier: 2 }), 'pro')).toEqual({ ok: false, reason: 'era', tier: BALANCE.tech.pro.era });
    expect(availability(stateWith({ tier: 3 }), 'pro')).toEqual({ ok: false, reason: 'tech', tech: 'pro' });
    expect(availability(stateWith({ tier: 3, tech: ['pro'] }), 'pro')).toEqual({ ok: true });
    for (const id of kitUpTo(1)) if (id in BALANCE.entities || id in BALANCE.servers) expect(availability(createInitialState(1), id as 'rack').ok).toBe(true);
  });

  it('placement and racking say how to learn what is missing', () => {
    const s = stateWith({ tier: 3, cash: 1e6, racks: [{ x: 0, y: 0 }] });
    const place = placeEntity(s, 'crac', 2, 2);
    expect(!place.ok && place.reason).toMatch(/Not learned yet/);
    const add = addServer(s, s.entities[0]!.id, 'pro');
    expect(!add.ok && add.reason).toMatch(/Not learned yet/);
    const locked = placeEntity(stateWith({ cash: 1e6 }), 'ups', 2, 2);
    expect(!locked.ok && locked.reason).toMatch(/Reach Era 2/);
  });

  it('experience teaches a tech in the tick it is met, with a breakthrough event', () => {
    const s = stateWith({ tier: 2 });
    s.events.nextAt = 1e9;
    s.exp.flickers = BALANCE.tech.ups.need;
    const r = tick(deepFreeze(s));
    expect(r.state.tech).toContain('ups');
    expect(r.events).toContainEqual({ type: 'breakthrough', tech: 'ups' });
    expect(tick(r.state).events.some((e) => e.type === 'breakthrough')).toBe(false);
  });

  it('experience before the era counts: the tech arrives the tick the era does', () => {
    const s = stateWith({ tier: 1 });
    s.events.nextAt = 1e9;
    s.exp.flickers = BALANCE.tech.ups.need;
    expect(runTicks(s, 3).state.tech).not.toContain('ups');
    s.tier = 2;
    expect(tick(s).state.tech).toContain('ups');
  });

  it('counters fill from what happens: overloads, hot hours, fixes and compute-hours (the others are tested with their systems)', () => {
    // Overload: four basic servers on the Basement feed.
    const over = stateWith({ racks: [{ x: 1, y: 1, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    over.events.nextAt = 1e9;
    expect(tick(over).state.exp.overloads).toBe(1);
    // Hot hours: a rack tile above the warning line.
    const hot = stateWith({ racks: [{ x: 1, y: 1, servers: ['basic', 'basic'] }] });
    hot.events.nextAt = 1e9;
    hot.temps = hot.temps.map(() => BALANCE.heat.warn + 5);
    expect(tick(hot).state.exp.hotHours).toBe(2);
    // A repair by hand counts as a fix.
    const broken = stateWith({ cash: 1e5, racks: [{ x: 1, y: 1, servers: [['basic', 'failed']] }] });
    expect(ok(repairServer(broken, broken.entities[0]!.id, 0)).exp.fixes).toBe(1);
    // Compute delivered.
    const busy = stateWith({ racks: [{ x: 1, y: 1, servers: ['basic'] }] });
    busy.events.nextAt = 1e9;
    expect(tick(busy).state.exp.computeHours).toBeCloseTo(BALANCE.servers.basic.compute);
  });

  it('progress, hints and the next breakthroughs come from the counters', () => {
    const s = stateWith({ tier: 3 });
    s.exp.hotHours = BALANCE.tech.crac.need / 2;
    expect(techProgress(s, 'crac')).toEqual({ have: BALANCE.tech.crac.need / 2, need: BALANCE.tech.crac.need });
    expect(nextBreakthroughs(s, 1)).toEqual(['crac']);
    expect(nextBreakthroughs(s, 10)).toContain('blade'); // the next era's tech can be learned early
    expect(nextBreakthroughs(stateWith({ tier: 2 }), 10)).not.toContain('blade'); // two eras ahead isn't on the list yet
    expect(lockText({ ok: false, reason: 'tech', tech: 'crac' })).toMatch(/hot/);
  });

  it('an Improvement can need a tech: Rooftop Solar needs Solar', () => {
    const s = stateWith({ tier: BALANCE.upgrades.solar.tier as Tier, cash: 1e6 });
    const r = buyUpgrade(s, 'solar');
    expect(!r.ok && r.reason).toMatch(/Learn Rooftop Solar first/);
    s.tech.push('solar');
    expect(buyUpgrade(s, 'solar').ok).toBe(true);
  });

  it('Traffic Filtering needs the Firewall tech (RT1)', () => {
    const s = stateWith({ tier: BALANCE.upgrades.filtering.tier as Tier, cash: 1e6 });
    s.tech = s.tech.filter((id) => id !== 'firewall');
    const r = buyUpgrade(s, 'filtering');
    expect(!r.ok && r.reason).toMatch(/Learn Firewall first/);
    s.tech.push('firewall');
    expect(buyUpgrade(s, 'filtering').ok).toBe(true);
  });

  it('a v12 save from before company.patents loads with nothing waiting (TE3)', () => {
    const raw = JSON.parse(serialize(stateWith({ tier: 3 }))) as { company: Record<string, unknown> };
    delete raw.company.patents;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok && r.state.company.patents).toEqual([]);
  });

  it('Unlock all (debug) opens every tech and the last era rewards', () => {
    const s = ok(debugUnlockAll(createInitialState(1)));
    for (const id of TECH_IDS) if (id in BALANCE.entities || id in BALANCE.servers) expect(availability(s, id as 'rack').ok).toBe(true);
    expect(mods(s).slots).toBe(tierDef(MAX_TIER).slots);
  });
});

describe('room cap (decision U2)', () => {
  it('expandRoom stops at the era cap and opens again at the next era', () => {
    let s = stateWith({ cash: 1e6 });
    while (s.roomCols + BALANCE.room.expandCols <= tierDef(1).roomMaxCols) s = ok(expandRoom(s));
    const blocked = expandRoom(s);
    expect(!blocked.ok && blocked.reason).toMatch(/Reach Era 2/);
    s.tier = 2;
    expect(ok(expandRoom(s)).roomCols).toBeLessThanOrEqual(tierDef(2).roomMaxCols);
  });

  it('never shrinks a room that is already over the cap', () => {
    const s = stateWith({ cash: 1e6 });
    s.roomCols = 22;
    s.temps = new Array(22 * s.roomRows).fill(BALANCE.heat.ambient);
    expect(expandRoom(s).ok).toBe(false);
    expect(runTicks(s, 5).state.roomCols).toBe(22);
  });
});

describe('save v11 → v12 migration (decision SV13)', () => {
  /** A current state rewritten into the v11 shape: licences instead of tech, none of the v2.0 fields. */
  function v11Save(edit: (s: GameState) => void, licences: string[]): string {
    const s = stateWith({ tier: 3 });
    edit(s);
    const raw = structuredClone(s) as unknown as Record<string, unknown>;
    for (const k of ['tech', 'exp', 'company', 'sites', 'story']) delete raw[k];
    delete (raw.power as Record<string, unknown>).fuseTicks;
    raw.licences = licences;
    raw.saveVersion = 11;
    return JSON.stringify(raw);
  }

  it('licences become tech, the era kit is learned, experience starts from what the save knows', () => {
    const r = deserialize(
      v11Save((s) => {
        s.studio.releases = 7;
        s.ddos.attacks = 3;
        s.studio.past.push({ id: 5, title: 'Old', genre: 'puzzle', quality: 60, peak: 2_345, revenue: 1 });
        s.meta.serviced = 11;
      }, ['ups', 'pro']),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = r.state;
    expect(s.saveVersion).toBe(SAVE_VERSION);
    expect(s.tier).toBe(3);
    for (const id of [...kitUpTo(3), 'ups', 'pro'] as const) expect(s.tech).toContain(id);
    expect(s.exp).toMatchObject({ releases: 7, attacks: 3, peakPlayers: 2_345, fixes: 11 });
    expect(s.company.flagship).toBeNull();
    expect(s.sites).toEqual([]);
    expect(s.power.fuseTicks).toBe(0);
    expect('licences' in s).toBe(false);
    expect(runTicks(s, 10).state.tick).toBe(s.tick + 10);
  });

  it('a v12 save round-trips', () => {
    const s = stateWith({ tier: 4, tech: ['ups', 'pro'] });
    s.exp.peakPlayers = 42;
    const r = deserialize(serialize(s));
    expect(r.ok && r.state).toEqual(s);
  });
});

describe('save v1 → v2 migration (decision SV2)', () => {
  function v1Save(edit: (s: GameState) => void): string {
    const s = createInitialState(9);
    edit(s);
    const raw = structuredClone(s) as unknown as Record<string, unknown>;
    // Everything a later version added; the migration chain supplies it.
    for (const k of ['tier', 'tech', 'exp', 'company', 'sites', 'story', 'upgrades', 'meta', 'ddos', 'wear', 'location', 'bank', 'energy', 'cables', 'studio', 'income']) delete raw[k];
    delete (raw.flags as Record<string, unknown>).betweenRuns;
    delete (raw.power as Record<string, unknown>).fuseTicks;
    raw.saveVersion = 1;
    raw.unlocksAnnounced = ['ups', 'crac', 'pro', 'slots-3'];
    return JSON.stringify(raw);
  }
  const contract = (id: number): Contract => ({
    id, client: `C${id}`, type: 'web', compute: 10, payPerTick: 5, duration: 100, remaining: 50, satisfaction: 100, acceptedAtTick: 0, spikeTicks: 0,
  });

  it('keeps unlocks as tech, derives the era, and keeps contracts and room', () => {
    const r = deserialize(
      v1Save((s) => {
        s.lifetimeEarnings = 30_000;
        s.reputation = 30;
        s.contractsCompleted = 12;
        s.roomCols = 22;
        s.temps = new Array(22 * s.roomRows).fill(BALANCE.heat.ambient);
        s.contracts = [1, 2, 3, 4, 5].map((i) => contract(1000 + i));
        s.flags.won = true;
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const s = r.state;
    expect(s.saveVersion).toBe(SAVE_VERSION);
    expect(s.tier).toBe(3);
    for (const id of ['ups', 'crac', 'pro'] as const) expect(s.tech).toContain(id);
    expect(s.contracts).toHaveLength(5);
    expect(s.roomCols).toBe(22);
    expect(s.meta.wonEver).toBe(true);
    expect(s.flags.betweenRuns).toBe(false);
    expect(Object.values(s.upgrades).every((n) => n === 0)).toBe(true);
    expect('unlocksAnnounced' in s).toBe(false);
    expect(runTicks(s, 10).state.tick).toBe(s.tick + 10);
  });

  it('an early v1 save lands in the Garage (SV14) with no extra tech', () => {
    const early = deserialize(v1Save((s) => (s.lifetimeEarnings = 4_000)));
    expect(early.ok && early.state.tier).toBe(2);
    expect(early.ok && early.state.tech.some((id) => id === 'ups' || id === 'crac' || id === 'pro')).toBe(false);
  });
});

describe('era unlock text names v0.3+ unlocks (M21, v0.9 studio)', () => {
  const linesAt = (tier: number): string => v03UnlockLines(tier as Tier).join(' | ');

  it('lists game genres and sizes at the era they open, never the starting ones', () => {
    for (const g of GENRE_IDS) {
      const tier = BALANCE.studio.genres[g].tier;
      for (let t = 1; t <= MAX_TIER; t++) expect(linesAt(t).includes(GENRE_LABEL[g]), `${g} at ${t}`).toBe(tier > 1 && t === tier);
      if (tier > 1) expect(tierUpText(tier as Tier)).toContain(GENRE_LABEL[g]);
    }
    for (const z of SIZE_IDS) {
      const tier = BALANCE.studio.sizes[z].tier;
      const line = new RegExp(`\\b${SIZE_LABEL[z]}\\b.*games`);
      for (let t = 1; t <= MAX_TIER; t++) expect(line.test(linesAt(t)), `${z} at ${t}`).toBe(tier > 1 && t === tier);
    }
  });

  it('lists rack sizes, client types and server parts by era, and no retired jobs or ASIC', () => {
    for (const step of BALANCE.racks.sizes) expect(linesAt(step.tier)).toMatch(new RegExp(`Racks up to (\\d+ and )*${step.slots}\\b.* slots`));
    for (const c of Object.keys(BALANCE.clientTypes) as ClientType[]) {
      const tier = BALANCE.clientTypes[c].tier;
      if (tier > 1) expect(linesAt(tier)).toContain(CLIENT_LABEL[c]);
    }
    expect(linesAt(BALANCE.parts.cpu.highClock.tier)).toMatch(/Server parts:.*High-Clock CPU/);
    expect(linesAt(BALANCE.parts.psu.titanium.tier)).toMatch(/Server parts:.*Titanium PSU/);
    expect(linesAt(BALANCE.parts.accel.gpu.tier)).toMatch(/GPU Accelerator/);
    for (let t = 2; t <= MAX_TIER; t++) expect(tierUpText(t as Tier)).not.toMatch(/ASIC|Crypto Mining|DDoS Shield|Hosting|Bot Farm|Science Grid|AI Training|HFT Trading/);
    expect(v03UnlockLines(MAX_TIER)).toEqual([]);
  });
});

describe('save v11 → v12: v1.0 companies keep working (decision SV14)', () => {
  /** A v1.0 company at `tier` in v1.0's starting room, rewritten into the v11 shape. */
  function v11(tier: Tier, licences: string[] = []): GameState {
    const s = stateWith({ tier, racks: [{ x: 1, y: 1, servers: ['basic', 'basic', 'basic', 'basic'] }] });
    s.roomCols = 10;
    s.roomRows = 6;
    s.temps = new Array(10 * 6).fill(BALANCE.heat.ambient);
    s.events.nextAt = 1e9;
    s.ddos.nextAt = 1e9;
    const raw = structuredClone(s) as unknown as Record<string, unknown>;
    for (const k of ['tech', 'exp', 'company', 'sites', 'story']) delete raw[k];
    delete (raw.power as Record<string, unknown>).fuseTicks;
    raw.licences = licences;
    raw.saveVersion = 11;
    const r = deserialize(JSON.stringify(raw));
    if (!r.ok) throw new Error(r.reason);
    return r.state;
  }

  it('a Tier-1 save lands in the Garage: no fuse, its racks can still be built and filled', () => {
    const s = v11(1);
    expect(s.tier).toBe(BALANCE.progression.v11MinEra);
    expect(mods(s).fuse).toBe(false);
    for (const item of ['rack', 'basic', 'netSwitch'] as const) expect(availability(s, item).ok).toBe(true);
    expect(s.roomCols).toBeGreaterThanOrEqual(BALANCE.progression.eras[1]!.cols);
    expect(s.temps).toHaveLength(s.roomCols * s.roomRows);
    // Four Basic servers (more than the Basement circuit takes) keep running: no fuse blows.
    const r = runTicks(s, 3).state;
    expect(r.power.fuseTicks).toBe(0);
    expect(allServers(r).every((p) => p.server.status === 'online')).toBe(true);
  });

  it("every migrated save keeps v1.0's unlicensed kit and every earlier era's tech", () => {
    const s = v11(4, ['substation']);
    for (const id of [...kitUpTo(4), 'fanWall', 'pdu', 'ups', 'firewall', 'battery', 'crac', 'pro', 'substation'] as const) expect(s.tech).toContain(id);
    expect(availability(s, 'fanWall').ok).toBe(true);
    expect(availability(s, 'pdu').ok).toBe(true);
    expect(s.tech).not.toContain('blade'); // the era it's in still has things to learn
    const garage = v11(2);
    expect(garage.tech).toEqual(expect.arrayContaining(['fanWall', 'pdu']));
  });
});
