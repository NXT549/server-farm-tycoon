// Schema migrations (rebuild step 6.1). 13 → 14 is Research (M94, DESIGN §27.8.2): a save the M93 build wrote at
// schema 13 (tests/persist/fixtures/schema13.json: the bot's game on seed 1 at day 90, in the Garage with a loan)
// opens with Research started fresh, and plays on. 14 → 15 is tune-ups (M95): nothing to add, `tuned` is optional.
// 15 → 16 is projects on the globe (M96): none built, none building. 16 → 17 is V22 (M104, DESIGN §28.8): the
// studio retires and clients become the business (tests/persist/fixtures/schema16.json: a game in the Network era
// with three live games, one of them at a remote site). 17 → 18 is scripts (M105, DESIGN §28.3, decision SC1):
// Self-healing, the last autopilot, becomes Auto-repair and Auto-service (tests/persist/fixtures/schema17.json: the
// M104 bot's game on seed 1 at day 208, in the Global era with Self-healing learned and on).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCHEMA, open, seal, serialise } from '../../app/persist/envelope';
import { MIGRATIONS } from '../../app/persist/migrate';
import { BALANCE, CHORE_IDS, EXP_IDS, SCRIPT_IDS, STUDY_IDS, type ScriptId } from '../../content/index';
import { freshResearch, hashState, staffStream, tick, type Game } from '../../core/index';
import { allocate, anchorOf } from '../../core/queries/contracts';

const TICKS = 240;
const FIXTURE = readFileSync('tests/persist/fixtures/schema13.json', 'utf8');
const FIXTURE16 = readFileSync('tests/persist/fixtures/schema16.json', 'utf8');
const FIXTURE17 = readFileSync('tests/persist/fixtures/schema17.json', 'utf8');
const INFO = { slot: 'main', name: 'Test', app: 'test', savedAt: '2026-11-29T00:00:00.000Z' };

const opened = (text: string): { game: Game; fixes: string[] } => {
  const r = open(text);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
};

describe('schema 13 → 14: Research', () => {
  it('opens a schema-13 save with Research fresh and the staff stream seeded from its own seed', () => {
    expect(JSON.parse(FIXTURE)).toMatchObject({ schema: 13 });
    expect(SCHEMA).toBe(18);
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
    // On to schema 18: no autopilots, and no script learned before the first tick (decision SC1).
    expect('autopilots' in w.company).toBe(false);
    expect(SCRIPT_IDS.every((id) => w.automation.scripts[id].level === 0)).toBe(true);
  });

  it('writes schema 17 as it was: Self-healing, its research and its switch stay for 17 → 18', () => {
    const payload = {
      profile: {},
      world: {
        company: { flagship: null, autopilots: { autoOps: true, autoScale: true } },
        progress: { tech: ['tower', 'autoOps'], patents: ['autoOps'], exp: {} },
        research: { study: { autoOps: 5 }, queues: { operations: ['firewall', 'autoOps'] } },
        studio: { games: [], projects: [] },
        contracts: { active: [] },
        entities: {},
      },
    };
    const out = MIGRATIONS[16]?.(payload) as { world: { company: Obj; progress: Obj; research: { study: Obj; queues: Obj } } };
    expect(out.world.company.autopilots).toEqual({ autoOps: true });
    expect(out.world.progress.tech).toEqual(['tower', 'autoOps']);
    expect(out.world.progress.patents).toEqual(['autoOps']);
    expect(out.world.research.study.autoOps).toBe(5);
    expect(out.world.research.queues.operations).toEqual(['firewall', 'autoOps']);
    expect(Object.keys(out.world.research.study).some((id) => id in BALANCE.scripts)).toBe(false);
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

  it('saves again at the current schema and reopens the same game', () => {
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

describe('schema 17 → 18: scripts', () => {
  type Obj = Record<string, unknown>;
  const BOTH: readonly ScriptId[] = ['autoRepair', 'autoService'];
  /** A schema-17 payload with only what addScripts reads. */
  const small = (tech: string[], on: boolean, autoMaint = 0): Obj => ({
    profile: { perks: { autoMaint } },
    world: { tick: 50, company: { course: null, autopilots: { autoOps: on } }, progress: { tech, patents: [], exp: {} }, research: { study: { autoOps: 9 }, queues: { operations: ['autoOps'] } } },
  });
  const scriptsOf = (out: unknown): Record<ScriptId, { level: number; on: boolean; nextAt: number }> =>
    (out as { world: { automation: { scripts: Record<ScriptId, { level: number; on: boolean; nextAt: number }> } } }).world.automation.scripts;

  it('turns Self-healing into Auto-repair and Auto-service at level 1, on, and leaves no trace of it', () => {
    expect(JSON.parse(FIXTURE17)).toMatchObject({ schema: 17 });
    const { game, fixes } = opened(FIXTURE17);
    expect(fixes).toEqual([]);
    const w = game.world;
    expect('autopilots' in w.company).toBe(false);
    expect(w.progress.tech).not.toContain('autoOps');
    expect(w.progress.patents).not.toContain('autoOps');
    expect(Object.keys(w.research.study).sort()).toEqual([...STUDY_IDS].sort());
    for (const id of BOTH) expect(w.automation.scripts[id]).toEqual({ level: 1, on: true, nextAt: w.tick, jobs: 0 });
    for (const id of SCRIPT_IDS.filter((x) => !BOTH.includes(x))) expect(w.automation.scripts[id].level, id).toBe(0);
    // Hands-off counts from the company's own counters: today starts where they are.
    for (const id of CHORE_IDS) expect(w.automation.day.start[id]).toBe(w.progress.exp[id]);
    expect(w.automation.last).toBeNull();
    expect(w.automation.lightsOutAt).toBeNull();
  });

  it('learns on its first tick the scripts its chores already taught, and plays on', () => {
    const { game } = opened(FIXTURE17);
    const learned = tick(game).flatMap((e) => (e.t === 'script.learned' ? [e.script] : []));
    const exp = game.world.progress.exp;
    const taught = SCRIPT_IDS.filter((id) => !BOTH.includes(id) && BALANCE.scripts[id].era <= game.world.era && exp[BALANCE.scripts[id].exp] >= BALANCE.scripts[id].need);
    expect(taught.length).toBeGreaterThan(0);
    expect(learned).toEqual(taught);
    for (let i = 0; i < TICKS; i++) tick(game);
    expect(game.world.status).toBe('running');
    expect(game.world.stats.income.contracts).toBeGreaterThan(0);
  });

  it('saves again at schema 18 and reopens the same game', () => {
    const { game } = opened(FIXTURE17);
    const again = opened(serialise(seal(game, INFO)));
    expect(again.fixes).toEqual([]);
    expect(hashState(again.game)).toBe(hashState(game));
  });

  it('keeps a switched-off Self-healing off, and gives a company without it no script', () => {
    const off = scriptsOf(MIGRATIONS[17]?.(small(['tower', 'autoOps'], false)));
    for (const id of BOTH) expect(off[id]).toMatchObject({ level: 1, on: false, nextAt: 50 });
    const none = scriptsOf(MIGRATIONS[17]?.(small(['tower'], false)));
    expect(SCRIPT_IDS.every((id) => none[id].level === 0)).toBe(true);
  });

  it('gives a Runbook company Auto-repair, on, as a new company gets it', () => {
    const runbook = scriptsOf(MIGRATIONS[17]?.(small(['tower'], false, 1)));
    expect(runbook.autoRepair).toMatchObject({ level: 1, on: true });
    expect(runbook.autoService.level).toBe(0);
    // Self-healing switched off still leaves the Runbook's Auto-repair on.
    expect(scriptsOf(MIGRATIONS[17]?.(small(['autoOps'], false, 1))).autoRepair).toMatchObject({ level: 1, on: true });
  });

  it('drops Self-healing from the research queues and hours', () => {
    const out = MIGRATIONS[17]?.(small(['autoOps'], true)) as { world: { research: { study: Obj; queues: Obj }; progress: Obj; company: Obj } };
    expect('autoOps' in out.world.research.study).toBe(false);
    expect(out.world.research.queues.operations).toEqual([]);
    expect(out.world.progress.tech).toEqual([]);
    expect('autopilots' in out.world.company).toBe(false);
  });

  it('passes a payload it cannot read to reconcile unchanged', () => {
    expect(MIGRATIONS[17]?.('junk')).toBe('junk');
    expect(MIGRATIONS[17]?.({ world: 7 })).toEqual({ world: 7 });
  });
});
