// tests/parity/ is the only test folder that imports both trees; its tsconfig relaxes
// noUncheckedIndexedAccess because the frozen src/ was not written under it.
// Rebuild step 1.3 (docs/ARCHITECTURE.md): content/ holds the same numbers and id lists as the legacy
// src/ tree. Parity is checked twice: by value here, and by type below (the two BALANCE types must be
// assignable to each other, so a key that changed type fails `tsc -b` before any test runs).
import { describe, expect, it } from 'vitest';
import * as content from '../../content/index';
import { BALANCE as LEGACY_BALANCE } from '../../src/balance';
import { TREE as LEGACY_TREE, perkChildren as legacyChildren, perkParent as legacyParent } from '../../src/sim/skilltree';
import { ACHIEVEMENTS } from '../../src/sim/achievements';
import * as legacy from '../../src/state';
import { TUTORIAL_STEPS as LEGACY_STEPS } from '../../src/tutorial';

const typeParity: [typeof LEGACY_BALANCE, typeof content.BALANCE] = [content.BALANCE, LEGACY_BALANCE];

describe('content parity with the legacy tree', () => {
  it('BALANCE is deep-equal to src/balance.ts, key order included', () => {
    expect(content.BALANCE).toEqual(LEGACY_BALANCE);
    expect(JSON.stringify(content.BALANCE)).toBe(JSON.stringify(LEGACY_BALANCE));
    expect(typeParity).toHaveLength(2);
  });

  it('every id list matches the legacy list, in order', () => {
    const pairs: [readonly unknown[], readonly unknown[]][] = [
      [content.ROLE_IDS, legacy.ROLE_IDS],
      [content.PART_SLOTS, legacy.PART_SLOTS],
      [content.TECH_IDS, legacy.TECH_IDS],
      [content.EXP_IDS, legacy.EXP_IDS],
      [content.COURSE_IDS, legacy.COURSE_IDS],
      [content.AUTOPILOT_IDS, legacy.AUTOPILOT_IDS],
      [content.UPGRADE_IDS, legacy.UPGRADE_IDS],
      [content.PERK_IDS, legacy.PERK_IDS],
      [content.LOCATION_IDS, legacy.LOCATION_IDS],
      [content.GENRE_IDS, legacy.GENRE_IDS],
      [content.SIZE_IDS, legacy.SIZE_IDS],
      [content.MODEL_IDS, legacy.MODEL_IDS],
      [content.SEASON_IDS, legacy.SEASON_IDS],
      [content.HOLIDAY_IDS, legacy.HOLIDAY_IDS],
      [content.CAMPAIGN_IDS, legacy.CAMPAIGN_IDS],
    ];
    for (const [now, before] of pairs) expect([...now]).toEqual([...before]);
    expect(content.DEFAULT_BUILD).toEqual(legacy.DEFAULT_BUILD);
    expect([...content.ACHIEVEMENT_IDS]).toEqual(ACHIEVEMENTS.map((a) => a.id));
    expect([...content.TUTORIAL_STEPS]).toEqual([...LEGACY_STEPS]);
  });

  it('the id lists without a legacy list cover the BALANCE tables they index', () => {
    expect([...content.ENTITY_KINDS].sort()).toEqual(Object.keys(LEGACY_BALANCE.entities).sort());
    expect([...content.SERVER_KINDS].sort()).toEqual(Object.keys(LEGACY_BALANCE.servers).sort());
    expect([...content.CLIENT_TYPES].sort()).toEqual(Object.keys(LEGACY_BALANCE.clientTypes).sort());
    expect(content.ERA_IDS).toHaveLength(LEGACY_BALANCE.progression.eras.length);
    expect([...content.CPU_IDS].sort()).toEqual(Object.keys(LEGACY_BALANCE.parts.cpu).sort());
    expect([...content.MEM_IDS].sort()).toEqual(Object.keys(LEGACY_BALANCE.parts.mem).sort());
    expect([...content.ACCEL_IDS].sort()).toEqual(Object.keys(LEGACY_BALANCE.parts.accel).sort());
    expect([...content.PSU_IDS].sort()).toEqual(Object.keys(LEGACY_BALANCE.parts.psu).sort());
  });

  it('the skill tree is the same tree', () => {
    expect(content.TREE).toEqual(LEGACY_TREE);
    for (const id of content.PERK_IDS) {
      expect(content.perkParent(id)).toBe(legacyParent(id));
      expect(content.perkChildren(id)).toEqual(legacyChildren(id));
    }
    expect(content.perkChildren(null)).toEqual(legacyChildren(null));
  });

  it('the legacy picks point at the numbers the old save chain reads', () => {
    expect(content.LEGACY.licenceTier).toBe(content.BALANCE.progression.legacyLicenceTier);
    expect(content.LEGACY.v11MinEra).toBe(LEGACY_BALANCE.progression.v11MinEra);
    expect([...content.LEGACY.v11Free]).toEqual([...LEGACY_BALANCE.progression.v11Free]);
  });
});
