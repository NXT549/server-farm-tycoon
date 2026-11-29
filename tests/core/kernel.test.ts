// Rebuild step 2.4 (docs/ARCHITECTURE.md): the kernel. Commands go through one door, the tick runs
// the pipeline in rule-6 order, and the state hash is a stable fingerprint.
import { describe, expect, it } from 'vitest';
import { PIPELINE, apply, check, createGame, hashState, runTicks, snapshot, tick } from '../../core/index';

const SEED = 7;
const DAY = 24;

describe('commands', () => {
  it('apply runs an accepted command in place and reports no reason', () => {
    const g = createGame(SEED);
    expect(g.world.speed).toBe(0);
    expect(check(g, { t: 'speed', speed: 2 })).toBeNull();
    expect(apply(g, { t: 'speed', speed: 2 })).toEqual({ ok: true, events: [] });
    expect(g.world.speed).toBe(2);
  });

  it('refuses everything on a company that is bankrupt or sold, with a code', () => {
    const g = createGame(SEED);
    g.world.status = 'bankrupt';
    expect(apply(g, { t: 'speed', speed: 1 })).toEqual({ ok: false, reason: { code: 'companyBankrupt' } });
    g.world.status = 'sold';
    expect(check(g, { t: 'speed', speed: 1 })).toEqual({ code: 'companySold' });
    expect(g.world.speed).toBe(0);
  });

  it('names a command it does not know (a hand-edited or foreign replay log), and changes nothing', () => {
    const g = createGame(SEED);
    const before = hashState(g);
    // A legacy-format log line, as the golden logs held before Decision 1 (M93).
    const foreign = ['placeEntity', ['shelf', 0, 0]] as unknown as Parameters<typeof apply>[1];
    expect(() => apply(g, foreign)).toThrow('unknown command "undefined"');
    expect(() => check(g, { t: 'warp' } as unknown as Parameters<typeof check>[1])).toThrow('unknown command "warp"');
    expect(hashState(g)).toBe(before);
  });
});

describe('tick', () => {
  it('runs the eight steps in the order of spec §6', () => {
    expect(PIPELINE.map((s) => s.name)).toEqual(['power', 'heat', 'failures', 'compute', 'costs', 'stats', 'timers', 'events']);
  });

  it('advances one hour per tick, in place', () => {
    const g = createGame(SEED);
    const world = g.world;
    tick(g);
    expect(g.world).toBe(world);
    expect(world.tick).toBe(1);
    runTicks(g, DAY);
    expect(world.tick).toBe(DAY + 1);
  });

  it('does nothing after bankruptcy or a sale', () => {
    for (const status of ['bankrupt', 'sold'] as const) {
      const g = createGame(SEED);
      g.world.status = status;
      const before = hashState(g);
      expect(runTicks(g, DAY)).toEqual([]);
      expect(hashState(g)).toBe(before);
    }
  });

  it('is deterministic: same seed and same commands give the same hash', () => {
    const play = () => {
      const g = createGame(SEED, undefined, { location: 'nordic' });
      apply(g, { t: 'speed', speed: 4 });
      runTicks(g, DAY);
      return hashState(g);
    };
    expect(play()).toBe(play());
  });
});

describe('hashState', () => {
  it('is 8 hex characters, equal for a snapshot and different after any change', () => {
    const g = createGame(SEED);
    const h = hashState(g);
    expect(h).toMatch(/^[0-9a-f]{8}$/);
    const copy = snapshot(g);
    expect(copy.world).not.toBe(g.world);
    expect(hashState(copy)).toBe(h);
    copy.world.cash += 1;
    expect(hashState(copy)).not.toBe(h);
    const other = snapshot(g);
    other.profile.founderPoints = 1;
    expect(hashState(other)).not.toBe(h);
    expect(hashState(createGame(SEED + 1))).not.toBe(h);
  });

  it('ignores the revision counters and the order keys were added in', () => {
    const g = createGame(SEED);
    const h = hashState(g);
    g.world.rev.layout += 5;
    expect(hashState(g)).toBe(h);
    const { cash, ...rest } = g.world;
    const reordered = { profile: g.profile, world: { ...rest, cash } };
    expect(Object.keys(reordered.world)).not.toEqual(Object.keys(g.world));
    expect(hashState(reordered)).toBe(h);
    expect(hashState(JSON.parse(JSON.stringify(g)) as typeof g)).toBe(h);
  });

  it('tells apart values that print alike', () => {
    const a = createGame(SEED);
    const b = snapshot(a);
    a.world.company.firstPlayer = '12';
    b.world.company.firstPlayer = '1';
    b.world.story.moments = ['2'];
    a.world.story.moments = [];
    expect(hashState(a)).not.toBe(hashState(b));
  });
});
