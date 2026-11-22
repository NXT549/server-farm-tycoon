// Rebuild step 7.2: the Handbook says what the legacy Handbook said, on every page but the controls (that page is
// built from the keymap now; tests/app/handbook.test.ts checks it).
import { describe, expect, it } from 'vitest';
import { HANDBOOK } from '../../app/text/handbook';
import { HANDBOOK as LEGACY } from '../../src/handbook';

describe('the same Handbook as before', () => {
  it('has the legacy chapters in the legacy order', () => {
    expect(HANDBOOK.map((c) => c.id)).toEqual(LEGACY.map((c) => c.id));
  });

  it('says the same on every page but the controls', () => {
    for (const c of HANDBOOK) {
      if (c.id === 'controls') continue;
      expect(c, c.id).toEqual(LEGACY.find((l) => l.id === c.id));
    }
  });
});
