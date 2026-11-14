// The Profile: what survives every company (docs/ARCHITECTURE.md §2.5). Selling, abandoning or
// bankrupting a company replaces the World and keeps this; only "Delete save" wipes it.
import type { AchievementId, EraId, LocationId, PerkId, TutorialStepId } from '../../content/index';
import type { World } from './world';

export interface Profile {
  /** 1 on a fresh profile. */
  runs: number;
  /** Unspent Founder Points. */
  founderPoints: number;
  /** Every key present; 0 = not bought. */
  perks: Record<PerkId, number>;
  /** Earnings of finished companies (the UI adds the current one on top). */
  totalLifetime: number;
  fastest1MTicks: number | null;
  /** The $1M win screen shows once per profile (decision RB3). */
  wonEver: boolean;
  achievements: AchievementId[];
  /** Servers serviced on this profile (Well Oiled achievement). */
  serviced: number;
  /** Locations this profile has founded a company in. */
  locations: LocationId[];
  /** tutorialStep null = finished or skipped. briefingsSeen: era briefings read, once per profile. */
  onboarding: { tutorialStep: TutorialStepId | null; briefingsSeen: EraId[] };
}

/** Everything the core owns. Mutated in place by apply() and tick(); snapshot() for a copy. */
export interface Game {
  world: World;
  profile: Profile;
}
