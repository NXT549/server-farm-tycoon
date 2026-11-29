// Rebuild step 6.1 (docs/ARCHITECTURE.md): the envelope round-trips real games and refuses damage with
// the right reason.
import { describe, expect, it } from 'vitest';
import { checksumOf, FORMAT, open, SCHEMA, seal, serialise, summaryOf } from '../../app/persist/envelope';
import { migrate } from '../../app/persist/migrate';
import { createGame, hashState } from '../../core/index';
import { botStates } from './helpers';

const INFO = { slot: 'main', name: 'Test', app: '1.0.0', savedAt: '2026-11-15T00:00:00.000Z' };
const TIMEOUT_MS = 120_000;

describe('envelope', () => {
  const states = botStates(1, 150, 10);

  it('round-trips every sampled daily state of a bot game', { timeout: TIMEOUT_MS }, () => {
    expect(states.length).toBeGreaterThan(10);
    for (const g of states) {
      const r = open(serialise(seal(g, INFO)));
      if (!r.ok) throw new Error(`day ${g.world.tick}: ${JSON.stringify(r)}`);
      expect(r.fixes).toEqual([]);
      expect(r.game).toEqual(g);
      expect(hashState(r.game)).toBe(hashState(g));
    }
  });

  it('round-trips a new game and another location', () => {
    for (const g of [createGame(7), createGame(8, undefined, { location: 'metro' })]) {
      const r = open(serialise(seal(g, INFO)));
      expect(r.ok && hashState(r.game)).toBe(hashState(g));
    }
  });

  it('seals a copy: later play does not change the envelope', () => {
    const g = createGame(3);
    const env = seal(g, INFO);
    g.world.cash += 1000;
    expect(env.payload.world.cash).not.toBe(g.world.cash);
    expect(env.checksum).toBe(checksumOf(JSON.stringify(env.payload)));
  });

  it('names its summary from the game', () => {
    const g = states[states.length - 1];
    if (!g) throw new Error('no state');
    const s = summaryOf(g);
    expect(s.era).toBe(g.world.era);
    expect(s.cash).toBe(g.world.cash);
    expect(s.day).toBe(Math.floor(g.world.tick / 24) + 1);
    expect(typeof s.flagship === 'string' || s.flagship === null).toBe(true);
  });

  it('reports truncated or non-JSON text as corrupt', () => {
    const text = serialise(seal(createGame(1), INFO));
    for (const cut of [0, 1, 50, Math.floor(text.length / 2), text.length - 1]) expect(open(text.slice(0, cut))).toEqual({ ok: false, reason: 'corrupt' });
    expect(open('[]')).toEqual({ ok: false, reason: 'corrupt' });
    expect(open('"hello"')).toEqual({ ok: false, reason: 'corrupt' });
    expect(open('null')).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('reports another file format, and a schema from outside the envelope range', () => {
    const env = seal(createGame(1), INFO);
    expect(open(JSON.stringify({ ...env, format: 'other' }))).toEqual({ ok: false, reason: 'format' });
    expect(open(JSON.stringify({ saveVersion: 12, tick: 0 }))).toEqual({ ok: false, reason: 'format' });
    expect(open(JSON.stringify({ ...env, schema: SCHEMA + 1 }))).toMatchObject({ ok: false, reason: 'schema' });
    expect(open(JSON.stringify({ ...env, schema: 12 }))).toMatchObject({ ok: false, reason: 'schema' });
    expect(open(JSON.stringify({ ...env, schema: 13.5 }))).toMatchObject({ ok: false, reason: 'schema' });
  });

  it('reports a wrong checksum, whether the payload or the sum was changed', () => {
    const env = seal(createGame(1), INFO);
    const edited = structuredClone(env);
    edited.payload.world.cash += 1;
    expect(open(JSON.stringify(edited))).toEqual({ ok: false, reason: 'checksum' });
    expect(open(JSON.stringify({ ...env, checksum: '00000000' }))).toEqual({ ok: false, reason: 'checksum' });
    expect(open(JSON.stringify({ ...env, checksum: undefined }))).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('reports a payload that checks out but is wrong, with its path', () => {
    const env = seal(createGame(1), INFO);
    env.payload.world.cash = 'lots' as unknown as number;
    env.checksum = checksumOf(JSON.stringify(env.payload));
    expect(open(JSON.stringify(env))).toEqual({ ok: false, reason: 'invalid', path: 'world.cash', problem: 'expected a number, got string' });
  });

  it('fills a key an older build did not write, and says so', () => {
    const env = seal(createGame(1), INFO);
    const payload = env.payload as unknown as { world: Record<string, unknown> };
    delete payload.world.negativeCashTicks;
    env.checksum = checksumOf(JSON.stringify(env.payload));
    const r = open(JSON.stringify(env));
    expect(r.ok && r.fixes).toEqual(['world.negativeCashTicks: missing, filled']);
    expect(r.ok && r.game.world.negativeCashTicks).toBe(0);
  });

  it('runs migrations in order, from the schema it was written at', () => {
    const env = seal(createGame(1), INFO);
    const calls: string[] = [];
    const table = {
      13: (p: unknown) => (calls.push('13→14'), p),
      14: (p: unknown) => (calls.push('14→15'), p),
    };
    // Written at schema 13 (the first): both steps run, in order.
    expect(open(serialise({ ...env, schema: 13 }), table, 15).ok).toBe(true);
    expect(calls).toEqual(['13→14', '14→15']);
    expect(open(serialise({ ...env, schema: 14 }), table, 15).ok).toBe(true);
    expect(calls).toEqual(['13→14', '14→15', '14→15']);
    expect(() => migrate({}, 13, 14, {})).toThrow('no migration from schema 13');
    expect(open(serialise({ ...env, schema: 13 }), {}, 14)).toMatchObject({ ok: false, reason: 'invalid', path: '(migration)' });
  });

  it('stamps the format and current schema', () => {
    const env = seal(createGame(1), INFO);
    expect(env.format).toBe(FORMAT);
    expect(env.schema).toBe(SCHEMA);
  });
});
