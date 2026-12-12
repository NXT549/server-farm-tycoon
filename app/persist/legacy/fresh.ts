// The "fresh" pieces of a legacy (v12-shaped) state, for the migrations that add them to an old save
// (rebuild step 6.2). Ported from src/state.ts so this file does not need src/ once it is gone; the
// values and RNG salts are the same, and tests/persist/legacy.test.ts holds the chain to the old one.
import { BALANCE, PERK_IDS, TECH_IDS, UPGRADE_IDS, type EraId, type PerkId, type TechId, type UpgradeId } from '../../../content/index';
import { createRng } from '../../../core/rng';
import { AUTOPILOT_IDS_16, EXP_IDS_16, GENRE_IDS, STUDIO_RNG_SALT, STUDIO_TREND_DAYS, type AutopilotId16, type ExpId16 } from './frozen';
import type { LegacyMeta, LegacyV12State } from './v12';

function zeroes<K extends string>(keys: readonly K[]): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const k of keys) out[k] = 0;
  return out;
}

const stream = (seed: number, salt: number) => createRng((seed ^ salt) >>> 0);

export const freshIncome = (): LegacyV12State['income'] => ({ contracts: 0, games: 0 });
export const freshDdos = (seed: number): LegacyV12State['ddos'] => ({ nextAt: 0, incoming: null, active: null, attacks: 0, repelled: 0, rng: stream(seed, BALANCE.ddos.rngSalt) });
export const freshWear = (seed: number): LegacyV12State['wear'] => ({ rng: stream(seed, BALANCE.wear.rngSalt), failures: 0, lastToastTick: -BALANCE.wear.toastEvery });
export const freshEnergy = (): LegacyV12State['energy'] => ({ stored: 0, gridW: 0, solarW: 0, batteryW: 0, priceMult: 1, lastBill: 0, saved: 0 });

/** The rivals, the year's bests and the awards of a new studio. */
export const freshRivals = (): Pick<LegacyV12State['studio'], 'rivals' | 'year' | 'awards'> => ({ rivals: { nextAt: 0, games: [] }, year: { best: null, rivalBest: null }, awards: [] });

export function freshStudio(seed: number): LegacyV12State['studio'] {
  return {
    projects: [],
    games: [],
    past: [],
    fans: 0,
    trend: 'puzzle',
    trendUntil: STUDIO_TREND_DAYS * BALANCE.time.ticksPerDay,
    xp: zeroes(GENRE_IDS),
    releases: 0,
    rng: stream(seed, STUDIO_RNG_SALT),
    ...freshRivals(),
  };
}

export const freshExp = (): Record<ExpId16, number> => zeroes(EXP_IDS_16);

export function freshCompany(): LegacyV12State['company'] {
  const autopilots = {} as Record<AutopilotId16, boolean>;
  for (const id of AUTOPILOT_IDS_16) autopilots[id] = false;
  return { flagship: null, firstPlayer: '', course: null, courseSetAt: 0, autopilots, patents: [] };
}

export const freshStory = (seed: number): LegacyV12State['story'] => ({ moments: [], call: null, calls: [], nextCallAt: 0, rng: stream(seed, BALANCE.story.rngSalt) });
export const freshBank = (): LegacyV12State['bank'] => ({ loan: null, repaid: 0 });
export const freshUpgrades = (): Record<UpgradeId, number> => zeroes(UPGRADE_IDS);
export const freshPerks = (): Record<PerkId, number> => zeroes(PERK_IDS);
export const freshMeta = (): LegacyMeta => ({ runs: 1, founderPoints: 0, perks: zeroes(PERK_IDS), totalLifetime: 0, fastest1MTicks: null, wonEver: false, achievements: [], serviced: 0, locations: [] });

/** Kit techs granted by reaching `era` (and every era before it). */
export const kitUpTo = (era: EraId): TechId[] => TECH_IDS.filter((id) => BALANCE.tech[id].exp === 'kit' && BALANCE.tech[id].era <= era);
