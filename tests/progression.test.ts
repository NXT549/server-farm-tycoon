// M9: company tiers and licences (DESIGN §13.2–13.3, §13.11). v0.9 (GS5): tier goals count releases.
import { describe, expect, it } from 'vitest';
import { addServer, buyLicence, debugUnlockAll, expandRoom, placeEntity, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { CLIENT_LABEL, GENRE_LABEL, SIZE_LABEL } from '../src/entities';
import { deserialize, SAVE_VERSION } from '../src/save';
import { generateOffer } from '../src/sim/contracts';
import { MAX_TIER, mods, tierDef } from '../src/sim/modifiers';
import { tierUpText, v03UnlockLines, availability, highestTierMet, tierGoals } from '../src/sim/progression';
import { runTicks, tick } from '../src/sim/tick';
import { createInitialState, GENRE_IDS, SIZE_IDS, type ClientType, type Contract, type GameState, type Tier } from '../src/state';
import { deepFreeze, stateWith } from './helpers';

const P = BALANCE.progression;

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

/** A quiet state that meets every goal of `tier` exactly. */
function meeting(tier: Tier, from: Tier = (tier - 1) as Tier): GameState {
  const def = tierDef(tier);
  const s = stateWith({ tier: from });
  s.events.nextAt = 1e9;
  s.lifetimeEarnings = def.lifetime;
  s.reputation = def.rep;
  s.studio.releases = def.releases;
  return s;
}

describe('modifier layer (DESIGN §13.7)', () => {
  it('a fresh state gets the Tier 1 rewards', () => {
    const m = mods(createInitialState(1));
    expect(m).toMatchObject({ slots: P.tiers[0].slots, roomMaxCols: P.tiers[0].roomMaxCols, offerScale: 1, goalMult: 1 });
  });

  it('slots, room cap and offer scale follow the tier', () => {
    for (let t = 1; t <= MAX_TIER; t++) {
      const m = mods(stateWith({ tier: t as Tier }));
      const def = P.tiers[t - 1]!;
      expect([m.slots, m.roomMaxCols, m.offerScale]).toEqual([def.slots, def.roomMaxCols, def.offerScale]);
    }
  });
});

describe('tier-ups (decision U1)', () => {
  it('reaches the next tier when every goal is met, with an event and a toast', () => {
    const r = tick(deepFreeze(meeting(3)));
    expect(r.state.tier).toBe(3);
    expect(r.events).toContainEqual({ type: 'tierUp', tier: 3 });
    expect(r.events.some((e) => e.type === 'toast' && e.text.startsWith('Tier 3 · Colocation'))).toBe(true);
  });

  it('each goal kind blocks the tier on its own', () => {
    const def = tierDef(3);
    const short: [string, (s: GameState) => void][] = [
      ['lifetime', (s) => (s.lifetimeEarnings = def.lifetime - 1)],
      ['rep', (s) => (s.reputation = def.rep - 1)],
      ['releases', (s) => (s.studio.releases = def.releases - 1)],
    ];
    for (const [goal, shortOf] of short) {
      const s = meeting(3);
      shortOf(s);
      expect(tick(s).state.tier, goal).toBe(2);
    }
  });

  it('contracts completed no longer count: releases do (GS5)', () => {
    const s = meeting(3);
    s.contractsCompleted = 0;
    expect(tick(s).state.tier).toBe(3);
    const busy = meeting(3);
    busy.studio.releases = 0;
    busy.contractsCompleted = 1e6;
    expect(tick(busy).state.tier).toBe(2);
    const goal = tierGoals(meeting(3), 3).find((g) => g.kind === 'releases');
    expect(goal).toMatchObject({ need: tierDef(3).releases, have: tierDef(3).releases, met: true });
  });

  it('highestTierMet climbs in order and stops at the first tier whose releases fall short', () => {
    const s = meeting(MAX_TIER, 1);
    expect(highestTierMet(s)).toBe(MAX_TIER);
    s.studio.releases = tierDef(4).releases - 1;
    expect(highestTierMet(s)).toBe(3);
    s.studio.releases = 0;
    expect(highestTierMet(s)).toBe(1);
  });

  it('goes up at most one tier per tick', () => {
    const s = meeting(MAX_TIER, 1);
    let state = s;
    const seen: number[] = [];
    for (let i = 0; i < MAX_TIER; i++) {
      state = tick(state).state;
      seen.push(state.tier);
    }
    expect(seen).toEqual([2, 3, 4, 5, 6, 6]);
  });

  it('never demotes when reputation falls below a goal', () => {
    let s = tick(meeting(3)).state;
    s.reputation = 0;
    s = runTicks(s, 30).state;
    expect(s.tier).toBe(3);
  });

  it('Tier 2 shows only the goals it has (no reputation goal)', () => {
    expect(tierGoals(createInitialState(1), 2).map((g) => g.kind)).toEqual(['lifetime', 'releases']);
  });
});

describe('offer scale (decision U2)', () => {
  it('scales generated offer compute by the tier, never above the scaled maximum', () => {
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

describe('licences (DESIGN §13.3)', () => {
  it('availability says tier first, then licence, then ok', () => {
    expect(availability(stateWith({ tier: 2 }), 'pro')).toEqual({ ok: false, reason: 'tier', tier: P.licences.pro.tier });
    expect(availability(stateWith({ tier: 3 }), 'pro')).toEqual({ ok: false, reason: 'licence', cost: P.licences.pro.cost });
    expect(availability(stateWith({ tier: 3, licences: ['pro'] }), 'pro')).toEqual({ ok: true });
    for (const free of ['rack', 'fanWall', 'pdu', 'basic'] as const) expect(availability(createInitialState(1), free).ok).toBe(true);
  });

  it('buyLicence checks tier, cash and already-owned, and leaves lifetime alone', () => {
    const cost = P.licences.ups.cost;
    expect(buyLicence(stateWith({ tier: 1, cash: 1e6 }), 'ups').ok).toBe(false);
    expect(buyLicence(stateWith({ tier: 2, cash: cost - 1 }), 'ups').ok).toBe(false);
    const s = deepFreeze(stateWith({ tier: 2, cash: cost, lifetime: 5_000 }));
    const bought = ok(buyLicence(s, 'ups'));
    expect(bought.cash).toBe(0);
    expect(bought.licences).toEqual(['ups']);
    expect(bought.lifetimeEarnings).toBe(5_000);
    expect(buyLicence({ ...bought, cash: 1e6 }, 'ups').ok).toBe(false);
  });

  it('placement and racking reject unlicensed kinds with the licence reason', () => {
    const s = stateWith({ tier: 3, cash: 1e6, racks: [{ x: 0, y: 0 }] });
    const place = placeEntity(s, 'crac', 2, 2);
    expect(!place.ok && place.reason).toMatch(/Licence/);
    const add = addServer(s, s.entities[0]!.id, 'pro');
    expect(!add.ok && add.reason).toMatch(/Licence/);
    const locked = placeEntity(stateWith({ cash: 1e6 }), 'ups', 2, 2);
    expect(!locked.ok && locked.reason).toMatch(/Reach Tier 2/);
  });

  it('Unlock all (debug) opens every licence and the top tier rewards', () => {
    const s = ok(debugUnlockAll(createInitialState(1)));
    for (const id of Object.keys(P.licences) as (keyof typeof P.licences)[]) expect(availability(s, id).ok).toBe(true);
    expect(mods(s).slots).toBe(tierDef(MAX_TIER).slots);
  });
});

describe('room cap (decision U2)', () => {
  it('expandRoom stops at the tier cap and opens again at the next tier', () => {
    let s = stateWith({ cash: 1e6 });
    while (s.roomCols + BALANCE.room.expandCols <= tierDef(1).roomMaxCols) s = ok(expandRoom(s));
    const blocked = expandRoom(s);
    expect(!blocked.ok && blocked.reason).toMatch(/Reach Tier 2/);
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

describe('save v1 → v2 migration (decision SV2)', () => {
  function v1Save(edit: (s: GameState) => void): string {
    const s = createInitialState(9);
    edit(s);
    const raw = structuredClone(s) as unknown as Record<string, unknown>;
    // Everything a later version added; the migration chain supplies it.
    for (const k of ['tier', 'licences', 'upgrades', 'meta', 'ddos', 'wear', 'location', 'bank', 'energy', 'cables', 'studio', 'income']) delete raw[k];
    delete (raw.flags as Record<string, unknown>).betweenRuns;
    raw.saveVersion = 1;
    raw.unlocksAnnounced = ['ups', 'crac', 'pro', 'slots-3'];
    return JSON.stringify(raw);
  }
  const contract = (id: number): Contract => ({
    id, client: `C${id}`, type: 'web', compute: 10, payPerTick: 5, duration: 100, remaining: 50, satisfaction: 100, acceptedAtTick: 0, spikeTicks: 0,
  });

  it('keeps unlocks as licences, derives the tier, and keeps contracts and room', () => {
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
    expect(s.licences).toEqual(['ups', 'crac', 'pro']);
    expect(s.contracts).toHaveLength(5);
    expect(s.roomCols).toBe(22);
    expect(s.meta.wonEver).toBe(true);
    expect(s.flags.betweenRuns).toBe(false);
    expect(Object.values(s.upgrades).every((n) => n === 0)).toBe(true);
    expect('unlocksAnnounced' in s).toBe(false);
    // The migrated game keeps running.
    expect(runTicks(s, 10).state.tick).toBe(s.tick + 10);
  });

  it('raises the tier to what granted licences need, even when goals fall short', () => {
    const r = deserialize(v1Save((s) => (s.lifetimeEarnings = 26_000)));
    expect(r.ok && r.state.tier).toBe(P.licences.pro.tier);
    expect(r.ok && r.state.licences).toEqual(['ups', 'crac', 'pro']);
    const early = deserialize(v1Save((s) => (s.lifetimeEarnings = 4_000)));
    expect(early.ok && [early.state.tier, early.state.licences]).toEqual([1, []]);
  });

  it('v1 saves have no releases, so the licence tier wins over earnings and contracts; the room never shrinks', () => {
    const t4 = tierDef(4);
    const wide = tierDef(4).roomMaxCols + BALANCE.room.expandCols;
    const r = deserialize(
      v1Save((s) => {
        s.lifetimeEarnings = t4.lifetime;
        s.reputation = t4.rep;
        s.contractsCompleted = 1e6;
        s.roomCols = wide;
        s.temps = new Array(wide * s.roomRows).fill(BALANCE.heat.ambient);
      }),
    );
    expect(r.ok && r.state.studio.releases).toBe(0);
    expect(r.ok && r.state.tier).toBe(P.licences.pro.tier);
    expect(r.ok && r.state.roomCols).toBe(wide);
  });

  it('a v2 save round-trips with its tier and licences', () => {
    const s = stateWith({ tier: 4, licences: ['ups', 'pro'] });
    const r = deserialize(JSON.stringify(s));
    expect(r.ok && r.state).toEqual(s);
  });
});

describe('tier unlock text names v0.3+ unlocks (M21, v0.9 studio)', () => {
  const linesAt = (tier: number): string => v03UnlockLines(tier as Tier).join(' | ');

  it('lists game genres and sizes at the tier they open, never the starting ones', () => {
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

  it('lists rack sizes, client types and server parts by tier, and no retired jobs or ASIC', () => {
    // Match the rack line itself: tierUpText also says "<n> contract slots", which could collide.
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
