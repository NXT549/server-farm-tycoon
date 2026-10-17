// Every number that tiers, upgrades and perks change is computed here, so the systems never read
// the tier, upgrade or perk tables themselves (DESIGN §13.7). M9 covers the tier rewards; M10 adds
// upgrades and M12 perks. Identity rule: a fresh state gives exactly the v0.1 numbers.
import { BALANCE } from '../balance';
import type { GameState, Tier } from '../state';

type TierDef = (typeof BALANCE.progression.tiers)[number];

export const MAX_TIER = BALANCE.progression.tiers.length as Tier;

export function tierDef(tier: Tier): TierDef {
  const def = BALANCE.progression.tiers[tier - 1];
  if (!def) throw new Error(`No tier ${tier}`);
  return def;
}

/** The tier whose rewards apply: debug "Unlock all" grants the top tier's (DESIGN §13.2). */
export function effectiveTier(s: GameState): Tier {
  return s.flags.unlockAll ? MAX_TIER : s.tier;
}

export interface Mods {
  /** Active-contract slots (U2). */
  slots: number;
  /** expandRoom stops here; rooms already wider are kept. */
  roomMaxCols: number;
  /** Multiplies a generated offer's max compute. */
  offerScale: number;
  /** Tier goals are ceil(base × goalMult) (Fast Track perk, M12). */
  goalMult: number;
}

export function mods(s: GameState): Mods {
  const t = tierDef(effectiveTier(s));
  return { slots: t.slots, roomMaxCols: t.roomMaxCols, offerScale: t.offerScale, goalMult: 1 };
}
