// Schema migrations (rebuild step 6.1). 13 → 14 is Research (M94, DESIGN §27.8.2): a save the M93 build wrote at
// schema 13 (tests/persist/fixtures/schema13.json: the bot's game on seed 1 at day 90, in the Garage with a loan)
// opens with Research started fresh, and plays on. 14 → 15 is tune-ups (M95): nothing to add, `tuned` is optional.
// 15 → 16 is projects on the globe (M96): none built, none building. 16 → 17 is V22 (M104, DESIGN §28.8): the
// studio retires and clients become the business (tests/persist/fixtures/schema16.json: a game in the Network era
// with three live games, one of them at a remote site).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCHEMA, open, seal, serialise } from '../../app/persist/envelope';
import { MIGRATIONS } from '../../app/persist/migrate';
import { AUTOPILOT_IDS, BALANCE, EXP_IDS } from '../../content/index';
import { freshResearch, hashState, staffStream, tick, type Game } from '../../core/index';
import { allocate, anchorOf } from '../../core/queries/contracts';

const TICKS = 240;
const FIXTURE = readFileSync('tests/persist/fixtures/schema13.json', 'utf8');
const FIXTURE16 = readFileSync('tests/persist/fixtures/schema16.json', 'utf8');
const INFO = { slot: 'main', name: 'Test', app: 'test', savedAt: '2026-11-29T00:00:00.000Z' };

const opened = (text: string): { game: Game; fixes: string[] } => {
  const r = open(text);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
};

describe('schema 13 → 14: Research', () => {
  it('opens a schema-13 save with Research fresh and the staff stream seeded from its own seed', () => {
    expect(JSON.parse(FIXTURE)).toMatchObject({ schema: 13 });
    expect(SCHEMA).toBe(17);
    const { game, fixes } = opened(FIXTURE);
    // The migration supplied every new key, so reconcile had nothing to patch.
    expect(fixes).toEqual([]);
    expect(game.world.research).toEqual(freshResearch());
    expect(game.world.rng.staff).toEqual(staffStream(game.world.seed));
  });

  it('plays on: the Garage fills the board and you study', () => {
    const { game } = opened(FIXTURE);
    expect(game.world.era).toBeGreaterThanOrEqual(2);
    for (let i = 0; i < TICKS; i++) tick(game);
    expect(game.world.status).toBe('running');
    expect(game.world.research.candidates).toHaveLength(BALANCE.research.candidates);
    expect(Object.values(game.world.research.study).some((h) => h > 0)).toBe(true);
  });

  it('saves again at the current schema and reopens the same game', () => {
    const { game } = opened(FIXTURE);
    const again = opened(serialise(seal(game, INFO)));
    expect(JSON.parse(serialise(seal(game, INFO)))).toMatchObject({ schema: SCHEMA });
    expect(again.fixes).toEqual([]);
    expect(hashState(again.game)).toBe(hashState(game));
  });

  it('14 → 15 (tune-ups) keeps the payload as it is: tuned is optional', () => {
    const payload = { profile: {}, world: { seed: 1 } };
    expect(MIGRATIONS[14]?.(payload)).toBe(payload);
  });

  it('15 → 16 (projects) gives an older company none built and none building', () => {
    expect(MIGRATIONS[15]?.({ profile: {}, world: { seed: 1 } })).toEqual({ profile: {}, world: { seed: 1, infra: { built: [], building: null } } });
    const { game } = opened(FIXTURE);
    expect(game.world.infra).toEqual({ built: [], building: null });
  });

  it('passes a payload it cannot read to reconcile unchanged', () => {
    expect(MIGRATIONS[13]?.('junk')).toBe('junk');
    expect(MIGRATIONS[13]?.({ world: 7 })).toEqual({ world: 7 });
  });
});

describe('schema 16 → 17: clients become the business', () => {
  type Obj = Record<string, unknown>;
  const old = (JSON.parse(FIXTURE16) as { payload: { world: Obj } }).payload.world;
  const oldGames = (old.studio as { games: { id: number; players: number; sentiment: number }[] }).games;
  const oldExp = (old.progress as { exp: Record<string, number> }).exp;
  const flagship = (old.company as { flagship: number }).flagship;
  const holders = Object.values(old.entities as Record<string, { id: number; slots?: unknown; task?: { kind: string; id: number } | null }>).filter((e) => e.slots);
  const lowest = (ids: number[]): number => Math.min(...ids);

  it('turns your MMO into the anchor where it ran, and hosts the clients on the old pool', () => {
    expect(JSON.parse(FIXTURE16)).toMatchObject({ schema: 16 });
    const { game, fixes } = opened(FIXTURE16);
    expect(fixes).toEqual([]);
    const w = game.world;
    expect('studio' in w).toBe(false);
    const mmo = anchorOf(w);
    const was = oldGames.find((x) => x.id === flagship);
    if (!mmo || !was) throw new Error('no MMO');
    const liveOn = lowest(holders.filter((e) => e.task?.kind === 'live' && e.task.id === flagship).map((e) => e.id));
    expect(mmo).toMatchObject({ id: flagship, type: 'game', anchor: true, host: liveOn, satisfaction: was.sentiment });
    expect(mmo.compute).toBeCloseTo(Math.max(BALANCE.contracts.anchor.min, was.players * BALANCE.contracts.anchor.computePerPlayer));
    const pool = lowest(holders.filter((e) => !e.task).map((e) => e.id));
    for (const c of w.contracts.active) if (!c.anchor) expect(c.host, c.client).toBe(pool);
    // The studio's leftovers are gone: rack tasks, site hosts, its stream, its income and the flagship.
    for (const e of Object.values(w.entities)) expect('task' in e).toBe(false);
    for (const site of w.sites) expect('host' in site).toBe(false);
    expect('studio' in w.rng).toBe(false);
    expect('games' in w.stats.income).toBe(false);
    expect('flagship' in w.company).toBe(false);
    expect(Object.keys(w.company.autopilots)).toEqual([...AUTOPILOT_IDS]);
  });

  it('remaps the counters: peak players to peak load, completions to contracts, fixes to both chores', () => {
    const { game } = opened(FIXTURE16);
    const exp = game.world.progress.exp;
    expect(Object.keys(exp).sort()).toEqual([...EXP_IDS].sort());
    expect(exp.peakLoad).toBeCloseTo((oldExp.peakPlayers ?? 0) * BALANCE.contracts.anchor.computePerPlayer);
    expect(exp.contracts).toBe((old.contracts as { completed: number }).completed);
    expect(exp.repairs).toBe(oldExp.fixes);
    expect(exp.services).toBe(oldExp.fixes);
  });

  it('plays on: your MMO is served and pays', () => {
    const { game } = opened(FIXTURE16);
    for (let i = 0; i < TICKS; i++) tick(game);
    expect(game.world.status).toBe('running');
    const mmo = anchorOf(game.world);
    if (!mmo) throw new Error('no MMO');
    expect(allocate(game).fraction[mmo.id]).toBeGreaterThan(0);
    expect(game.world.stats.income.contracts).toBeGreaterThan(0);
  });

  it('saves again at schema 17 and reopens the same game', () => {
    const { game } = opened(FIXTURE16);
    const again = opened(serialise(seal(game, INFO)));
    expect(again.fixes).toEqual([]);
    expect(hashState(again.game)).toBe(hashState(game));
  });

  it('gives a company with no MMO no anchor', () => {
    const out = MIGRATIONS[16]?.({ profile: {}, world: { company: { flagship: null }, studio: { games: [], projects: [] }, contracts: { active: [] }, entities: {} } }) as { world: Obj };
    expect('studio' in out.world).toBe(false);
    expect((out.world.contracts as { active: unknown[] }).active).toEqual([]);
  });
});
