// Rebuild step 6.2 (docs/ARCHITECTURE.md): the ported migration chain gives exactly what src/save.ts
// gives, on a save of every schema version. Dies with src/ at cutover; tests/persist/legacy.test.ts is
// the part that stays.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadLegacy } from '../../app/persist/legacy/v1-v12';
import { deserialize } from '../../src/save';

const DIR = 'tests/persist/fixtures';
const fixtures = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort();

describe('the ported legacy chain equals src/save.ts', () => {
  it('has a fixture for every version 1 to 12', () => {
    for (let v = 1; v <= 12; v++) expect(fixtures, `v${v}`).toContain(`v${v}.json`);
  });

  for (const file of fixtures) {
    it(file, () => {
      const text = readFileSync(`${DIR}/${file}`, 'utf8');
      const old = deserialize(text);
      const now = loadLegacy(text);
      expect(old.ok, 'the oracle loads it').toBe(true);
      expect(now).toEqual(old);
    });
  }

  it('refuses what src/save.ts refuses, for the same reason', () => {
    const good = JSON.parse(readFileSync(`${DIR}/v12.json`, 'utf8')) as Record<string, unknown>;
    const cases = [
      null,
      '{not json',
      '42',
      'null',
      JSON.stringify({ ...good, saveVersion: 0 }),
      JSON.stringify({ ...good, saveVersion: 13 }),
      JSON.stringify({ ...good, saveVersion: 1.5 }),
      JSON.stringify({ saveVersion: 1 }),
      JSON.stringify({ ...good, tier: undefined }),
      JSON.stringify({ ...good, meta: undefined }),
      JSON.stringify({ ...good, entities: 'no' }),
      JSON.stringify({ ...good, cables: undefined }),
    ];
    for (const text of cases) expect(loadLegacy(text), String(text).slice(0, 40)).toEqual(deserialize(text));
  });
});
