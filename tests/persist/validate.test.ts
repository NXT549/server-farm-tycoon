// Rebuild step 6.1 (docs/ARCHITECTURE.md): reconcile() fills what is missing and rejects what is wrong,
// with the path. Fuzz cases are seeded, so a failure names a round and reproduces.
import { describe, expect, it } from 'vitest';
import { reconcile, reconcileGame } from '../../app/persist/validate';
import { createGame } from '../../core/index';
import { botStates, seeded } from './helpers';

const TIMEOUT_MS = 120_000;
const FUZZ_ROUNDS = 400;

type Json = unknown;
type Obj = Record<string, Json>;
const isObject = (v: Json): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every path to a value, with the parent and key to change it. Same path spelling as the validator. */
interface Spot {
  path: string;
  parent: Obj | Json[];
  key: string | number;
  value: Json;
}
function spots(value: Json, path = '', out: Spot[] = []): Spot[] {
  if (Array.isArray(value)) {
    value.forEach((v, i) => {
      out.push({ path: `${path}[${i}]`, parent: value, key: i, value: v });
      spots(v, `${path}[${i}]`, out);
    });
  } else if (isObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      const p = path ? `${path}.${k}` : k;
      out.push({ path: p, parent: value, key: k, value: v });
      spots(v, p, out);
    }
  }
  return out;
}

describe('reconcile', () => {
  const mid = botStates(2, 200, 100)[1];
  if (!mid) throw new Error('no mid-game state');
  const payload = (): { profile: Obj; world: Obj } => structuredClone({ profile: mid.profile, world: mid.world }) as unknown as { profile: Obj; world: Obj };

  it('accepts a real mid-game payload unchanged, with no fixes', () => {
    const r = reconcileGame(payload());
    expect(r.ok && r.fixes).toEqual([]);
    expect(r.ok && r.value).toEqual(mid);
  });

  it('does not change what it was given', () => {
    const p = payload();
    delete p.world.cash;
    const before = JSON.stringify(p);
    reconcileGame(p);
    expect(JSON.stringify(p)).toBe(before);
  });

  it('fills a missing key from the fresh game and lists it', () => {
    const p = payload();
    delete p.profile.founderPoints;
    delete (p.world.power as Obj).fuseTicks;
    const r = reconcileGame(p);
    expect(r.ok && r.fixes).toEqual(['profile.founderPoints: missing, filled', 'world.power.fuseTicks: missing, filled']);
    expect(r.ok && r.value.profile.founderPoints).toBe(0);
  });

  it('fills a missing field inside an item of a list', () => {
    const p = payload();
    const client = ((p.world.contracts as Obj).active as Obj[])[0];
    if (!client) throw new Error('mid-game state has no client');
    delete client.spikeTicks;
    const r = reconcileGame(p);
    expect(r.ok && r.fixes).toEqual(['world.contracts.active[0].spikeTicks: missing, filled']);
  });

  it('keeps keys it does not know, if they hold plain data', () => {
    const p = payload();
    p.world.futureThing = { a: 1 };
    const r = reconcileGame(p);
    expect(r.ok && (r.value.world as unknown as Obj).futureThing).toEqual({ a: 1 });
    p.world.futureThing = { a: Number.NaN };
    expect(reconcileGame(p)).toEqual({ ok: false, path: 'world.futureThing.a', problem: 'not a finite number (NaN)' });
  });

  it('rejects wrong types, bad ids and malformed items with their path', () => {
    const cases: [string, (p: { profile: Obj; world: Obj }) => void, string, string][] = [
      ['a string for a number', (p) => (p.world.cash = '5'), 'world.cash', 'expected a number, got string'],
      ['null for a number', (p) => (p.world.cash = null), 'world.cash', 'expected a number, got null'],
      ['infinity', (p) => (p.world.cash = Infinity), 'world.cash', 'not a finite number (Infinity)'],
      ['a number for a boolean', (p) => ((p.world.win as Obj).reached = 1), 'world.win.reached', 'expected a boolean, got number'],
      ['an unknown era', (p) => (p.world.era = 9), 'world.era', '9 is not one of 1, 2, 3, 4, 5, 6'],
      ['an unknown status', (p) => (p.world.status = 'asleep'), 'world.status', '"asleep" is not one of running, bankrupt, sold'],
      ['an array for an object', (p) => (p.world.room = []), 'world.room', 'expected an object, got array'],
      ['an object for an array', (p) => ((p.world.contracts as Obj).active = {}), 'world.contracts.active', 'expected an array, got object'],
      ['a short rng', (p) => (((p.world.rng as Obj).main as Obj).s = [1, 2, 3]), 'world.rng.main.s', 'expected an array of 4 numbers'],
      ['an entity under the wrong id', (p) => ((p.world.entities as Obj)['999'] = { id: 5, kind: 'rack', x: 0, y: 0 }), 'world.entities.999.id', '5 does not match its key 999'],
      ['an entity of an unknown kind', (p) => ((p.world.entities as Obj)['999'] = { id: 999, kind: 'toaster', x: 0, y: 0 }), 'world.entities.999.kind', '"toaster" is not one of '],
      ['a non-numeric entity key', (p) => ((p.world.entities as Obj).abc = { id: 1, kind: 'rack', x: 0, y: 0 }), 'world.entities.abc', 'ids are whole numbers'],
      ['an unknown tech', (p) => ((p.world.progress as Obj).tech as Json[]).push('timeTravel'), 'world.progress.tech[', '"timeTravel" is not one of '],
    ];
    for (const [name, mutate, path, problem] of cases) {
      const p = payload();
      mutate(p);
      const r = reconcileGame(p);
      expect(r.ok, name).toBe(false);
      if (r.ok) continue;
      expect(r.path.startsWith(path), `${name}: ${r.path}`).toBe(true);
      expect(r.problem.startsWith(problem), `${name}: ${r.problem}`).toBe(true);
    }
  });

  it('rejects what is not an object at the top', () => {
    for (const bad of [null, 'x', 5, [], undefined]) expect(reconcileGame(bad).ok).toBe(false);
  });

  it('works on any shape: a missing key and a wrong type, generically', () => {
    expect(reconcile({ a: 1, b: { c: 'x' } }, { a: 2, b: {} })).toEqual({ ok: true, value: { a: 2, b: { c: 'x' } }, fixes: ['b.c: missing, filled'] });
    expect(reconcile({ a: 1 }, { a: 'x' })).toEqual({ ok: false, path: 'a', problem: 'expected a number, got string' });
    expect(reconcile({ a: 1 }, 5)).toEqual({ ok: false, path: '(root)', problem: 'expected an object, got number' });
  });
});

describe('reconcile, fuzzed', () => {
  const states = botStates(3, 240, 80);
  const g = states[states.length - 1];
  if (!g) throw new Error('no state');
  const fresh = createGame(1);
  const base = (): { profile: Obj; world: Obj } => structuredClone({ profile: g.profile, world: g.world }) as unknown as { profile: Obj; world: Obj };

  it('a deleted key of the fixed shape is filled with the fresh value', () => {
    const rng = seeded(11);
    // Fixed-shape keys down to two levels below the top: not the collections, whose keys are ids.
    const keys: string[] = [];
    for (const [top, v] of Object.entries({ profile: fresh.profile, world: fresh.world } as unknown as Obj) as [string, Obj][]) {
      for (const [k, sub] of Object.entries(v)) {
        if (['entities', 'cables', 'rev'].includes(k)) continue;
        keys.push(`${top}.${k}`);
        if (isObject(sub)) for (const j of Object.keys(sub)) if (!(top === 'world' && k === 'story' && j === 'answers')) keys.push(`${top}.${k}.${j}`);
      }
    }
    for (let i = 0; i < FUZZ_ROUNDS; i++) {
      const path = keys[Math.floor(rng() * keys.length)] ?? '';
      const p = base();
      const parts = path.split('.');
      let parent: Obj = p;
      for (const part of parts.slice(0, -1)) parent = parent[part] as Obj;
      delete parent[parts[parts.length - 1] ?? ''];
      const r = reconcileGame(p);
      if (!r.ok) throw new Error(`round ${i}: deleting ${path} failed: ${r.path} ${r.problem}`);
      expect(r.fixes, `round ${i}: ${path}`).toContain(`${path}: missing, filled`);
      // A second pass over the repaired value has nothing left to fix.
      const again = reconcileGame({ profile: r.value.profile, world: r.value.world });
      expect(again.ok && again.fixes, `round ${i}: ${path}`).toEqual([]);
    }
  });

  it('NaN in any number is rejected with that number path', { timeout: TIMEOUT_MS }, () => {
    const rng = seeded(12);
    const numbers = spots(base()).filter((s) => typeof s.value === 'number');
    expect(numbers.length).toBeGreaterThan(500);
    for (let i = 0; i < FUZZ_ROUNDS; i++) {
      const pick = numbers[Math.floor(rng() * numbers.length)];
      if (!pick) throw new Error('no number');
      const p = base();
      const at = spots(p).find((s) => s.path === pick.path);
      if (!at) throw new Error(`lost ${pick.path}`);
      (at.parent as Record<string | number, Json>)[at.key] = Number.NaN;
      const r = reconcileGame(p);
      expect(r.ok, `round ${i}: ${pick.path}`).toBe(false);
      if (!r.ok) expect(r.path, `round ${i}`).toBe(pick.path);
    }
  });

  it('an object or array turned into a string is rejected with its path', { timeout: TIMEOUT_MS }, () => {
    const rng = seeded(13);
    const containers = spots(base()).filter((s) => typeof s.value === 'object' && s.value !== null);
    expect(containers.length).toBeGreaterThan(100);
    for (let i = 0; i < FUZZ_ROUNDS; i++) {
      const pick = containers[Math.floor(rng() * containers.length)];
      if (!pick) throw new Error('no container');
      const p = base();
      const at = spots(p).find((s) => s.path === pick.path);
      if (!at) throw new Error(`lost ${pick.path}`);
      (at.parent as Record<string | number, Json>)[at.key] = 'oops';
      const r = reconcileGame(p);
      expect(r.ok, `round ${i}: ${pick.path}`).toBe(false);
      if (!r.ok) expect(r.path, `round ${i}`).toBe(pick.path);
    }
  });
});
