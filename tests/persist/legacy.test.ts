// Rebuild step 6.2 (docs/ARCHITECTURE.md): every legacy schema opens. Each fixture goes through the
// old chain, fromLegacy and reconcile, then plays 240 ticks. The fixtures are in
// tests/persist/fixtures (see the README there). Until Decision 1 (M93) tests/parity also held the
// ported chain to src/save.ts.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { importLegacy } from '../../app/persist/legacy/import';
import { loadLegacy } from '../../app/persist/legacy/v1-v12';
import { open, seal, serialise } from '../../app/persist/envelope';
import { EXP_IDS, PERK_IDS } from '../../content/index';
import { tick, type Game } from '../../core/index';
import { anchorOf } from '../../core/queries/contracts';

const DIR = 'tests/persist/fixtures';
const TICKS = 240;
const text = (name: string): string => readFileSync(`${DIR}/${name}.json`, 'utf8');
const game = (name: string): Game => {
  const r = importLegacy(text(name));
  if (!r.ok) throw new Error(`${name}: ${JSON.stringify(r)}`);
  return r.game;
};

describe('legacy saves, every schema', () => {
  const names = [...Array.from({ length: 12 }, (_, i) => `v${i + 1}`), 'v11-tier1'];

  for (const name of names) {
    it(`${name}: imports, round-trips through an envelope and plays ${TICKS} ticks`, () => {
      const g = game(name);
      expect(g.world.status).toBe('running');
      const env = open(serialise(seal(g, { slot: 'main', name, app: 'test', savedAt: '2026-11-15T00:00:00.000Z' })));
      expect(env.ok && env.fixes).toEqual([]);
      g.world.speed = 1;
      for (let i = 0; i < TICKS; i++) tick(g);
      expect(g.world.tick).toBeGreaterThanOrEqual(TICKS);
      expect(Number.isFinite(g.world.cash)).toBe(true);
    });
  }

  it('v12 is the current legacy shape: nothing migrates', () => {
    const r = loadLegacy(text('v12'));
    expect(r.ok && r.state.saveVersion).toBe(12);
  });

  it('SV14: a v1.0 Garage save lands in era 2 with the Fan Wall and PDU, and skips the rest of its tutorial', () => {
    const before = JSON.parse(text('v11-tier1')) as { tier: number; flags: { tutorialStep: number | null } };
    expect(before.tier).toBe(1);
    expect(before.flags.tutorialStep).not.toBeNull();
    const g = game('v11-tier1');
    expect(g.world.era).toBe(2);
    expect(g.world.progress.tech).toEqual(expect.arrayContaining(['fanWall', 'pdu']));
    expect(g.profile.onboarding.tutorialStep).toBeNull();
    expect(anchorOf(g.world)).toBeUndefined(); // a v1.0 save had no MMO: no friend's game to host (V22)
  });

  it('v1: lifetime earnings grant the v0.1 licences, and the company is placed by what it could already do', () => {
    const g = game('v1');
    expect(g.world.era).toBeGreaterThanOrEqual(2);
    expect(g.world.progress.tech).toEqual(expect.arrayContaining(['ups', 'crac', 'pro']));
    expect(g.profile.wonEver).toBe(false);
  });

  it('v1–v2: contracts without a client type become Web Host clients', () => {
    for (const name of ['v1', 'v2']) {
      const old = JSON.parse(text(name)) as { contracts: { type?: string }[]; offers: { type?: string }[] };
      expect([...old.contracts, ...old.offers].every((c) => c.type === undefined)).toBe(true);
      const g = game(name);
      expect([...g.world.contracts.offers, ...g.world.contracts.active].every((c) => c.type === 'web')).toBe(true);
    }
  });

  it('v4: perks added since start at 0', () => {
    const old = JSON.parse(text('v4')) as { meta: { perks: Record<string, number> } };
    expect(Object.keys(old.meta.perks).length).toBeLessThan(PERK_IDS.length);
    const g = game('v4');
    for (const id of PERK_IDS) expect(g.profile.perks[id]).toBeGreaterThanOrEqual(0);
  });

  it('v5: servers start unworn, and v6: the company is in Hometown', () => {
    const g = game('v5');
    const servers = Object.values(g.world.entities).flatMap((e) => e.slots ?? []).filter((s) => s !== null);
    expect(servers.length).toBeGreaterThan(0);
    expect(servers.every((s) => s.wear === 0)).toBe(true);
    expect(g.world.location).toBe('hometown');
    expect(g.profile.locations).toEqual(['hometown']);
    expect(g.world.bank.loan).toBeNull();
  });

  it('v8: no cables (the studio it got on the way retired with V22); v9: rack jobs and ASIC chips are gone', () => {
    const old8 = JSON.parse(text('v8')) as { cables?: unknown; studio?: unknown };
    expect(old8.cables).toBeUndefined();
    expect(old8.studio).toBeUndefined();
    const g8 = game('v8');
    expect(Object.keys(g8.world.cables)).toEqual([]);
    expect('studio' in g8.world).toBe(false);
    const old9 = JSON.parse(text('v9')) as { entities: { job?: string; build?: { accel: string } }[] };
    expect(old9.entities.some((e) => e.job !== undefined)).toBe(true);
    expect(old9.entities.some((e) => e.build?.accel === 'asic')).toBe(true);
    const g9 = game('v9');
    for (const e of Object.values(g9.world.entities)) {
      expect('job' in e).toBe(false);
      if (e.build) expect(['none', 'gpu']).toContain(e.build.accel);
    }
  });

  it('v9: a save mid-tutorial ends it (the new opening does not fit a mid-game company)', () => {
    expect((JSON.parse(text('v9')) as { flags: { tutorialStep: number | null } }).flags.tutorialStep).not.toBeNull();
    expect(game('v9').profile.onboarding.tutorialStep).toBeNull();
  });

  it('v10–v11: the studio retires on the way to today (V22), and experience lands in the counters V22 keeps', () => {
    for (const name of ['v10', 'v11']) {
      const g = game(name);
      expect('studio' in g.world, name).toBe(false);
      expect(Object.keys(g.world.progress.exp).sort(), name).toEqual([...EXP_IDS].sort());
      for (const c of g.world.contracts.active) expect(c.host === null || typeof c.host === 'number', name).toBe(true);
    }
  });

  it('refuses what is not a legacy save', () => {
    expect(importLegacy(null)).toEqual({ ok: false, reason: 'missing' });
    expect(importLegacy('{oops')).toEqual({ ok: false, reason: 'corrupt' });
    expect(importLegacy(JSON.stringify({ saveVersion: 99 }))).toEqual({ ok: false, reason: 'version' });
    expect(importLegacy(JSON.stringify({ saveVersion: 1 }))).toEqual({ ok: false, reason: 'corrupt' });
  });
});
