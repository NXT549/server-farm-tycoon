// Schema migrations (rebuild step 6.1). 13 → 14 is Research (M94, DESIGN §27.8.2): a save the M93 build wrote at
// schema 13 (tests/persist/fixtures/schema13.json: the bot's game on seed 1 at day 90, in the Garage with a loan)
// opens with Research started fresh, and plays on. 14 → 15 is tune-ups (M95): nothing to add, `tuned` is optional.
// 15 → 16 is projects on the globe (M96): none built, none building.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { SCHEMA, open, seal, serialise } from '../../app/persist/envelope';
import { MIGRATIONS } from '../../app/persist/migrate';
import { BALANCE } from '../../content/index';
import { freshResearch, hashState, staffStream, tick, type Game } from '../../core/index';

const TICKS = 240;
const FIXTURE = readFileSync('tests/persist/fixtures/schema13.json', 'utf8');
const INFO = { slot: 'main', name: 'Test', app: 'test', savedAt: '2026-11-29T00:00:00.000Z' };

const opened = (text: string): { game: Game; fixes: string[] } => {
  const r = open(text);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r;
};

describe('schema 13 → 14: Research', () => {
  it('opens a schema-13 save with Research fresh and the staff stream seeded from its own seed', () => {
    expect(JSON.parse(FIXTURE)).toMatchObject({ schema: 13 });
    expect(SCHEMA).toBe(16);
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
