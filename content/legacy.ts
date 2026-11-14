// Numbers only old saves need (the v1–v12 import chain in app/persist/legacy). They stay inside
// BALANCE.progression so BALANCE keeps the legacy shape; new sim code must not read them, and this
// file is the one place the import chain takes them from.
import { progression } from './balance/progression';

export const LEGACY = {
  /** Save v1 → v2: the lifetime earnings at which v0.1 unlocked each item (SV2). */
  v1Unlocks: progression.v1Unlocks,
  /** v0.2–v1.0 licence tiers and tier lifetime goals. */
  licenceTier: progression.legacyLicenceTier,
  tierLifetime: progression.legacyTierLifetime,
  /** Save v11 → v12 (SV14): v1.0 saves land no lower than this era and keep what v1.0 sold without a licence. */
  v11MinEra: progression.v11MinEra,
  v11Free: progression.v11Free,
} as const;

/** v0.2–v1.0 licences, retired in v2.0 (decision RT1); old saves carry them until the v11 migration. */
export type LicenceId = keyof typeof progression.legacyLicenceTier;
