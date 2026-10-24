// §11 Save/load. The serialise half is pure (tested); the storage half wraps localStorage
// and never throws (private windows and blocked storage just behave like "no save").
import { BALANCE } from './balance';
import { highestTierMet, LICENCE_IDS } from './sim/progression';
import { freshBank, freshDdos, freshEnergy, freshStudio, freshJobIncome, freshMarket, freshMeta, freshPerks, freshTraining, freshUpgrades, freshWear, type Entity, type GameState, type LicenceId, type MetaState, type Server, type Tier } from './state';

// The key isn't the version, so it stays put across versions (decision SV2).
export const SAVE_KEY = 'sft.save.v1';
export const SAVE_VERSION = 9;

export type LoadResult =
  | { ok: true; state: GameState }
  | { ok: false; reason: 'missing' | 'version' | 'corrupt' };

export function serialize(s: GameState): string {
  return JSON.stringify(s);
}

export function deserialize(json: string | null): LoadResult {
  if (json === null) return { ok: false, reason: 'missing' };
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
  if (!data || typeof data !== 'object') return { ok: false, reason: 'corrupt' };
  const raw = data as { saveVersion?: unknown };
  if (raw.saveVersion !== 1 && raw.saveVersion !== 2 && raw.saveVersion !== 3 && raw.saveVersion !== 4 && raw.saveVersion !== 5 && raw.saveVersion !== 6 && raw.saveVersion !== 7 && raw.saveVersion !== 8 && raw.saveVersion !== SAVE_VERSION) return { ok: false, reason: 'version' };
  const base = data as Partial<GameState>;
  if (typeof base.tick !== 'number' || !Array.isArray(base.entities) || !Array.isArray(base.temps) || !base.rng || !base.flags) {
    return { ok: false, reason: 'corrupt' };
  }
  if (raw.saveVersion !== 1 && (typeof (data as Partial<GameState>).tier !== 'number' || !(data as Partial<GameState>).meta)) {
    return { ok: false, reason: 'corrupt' };
  }
  if (raw.saveVersion === 3 && !(data as Partial<GameState>).market) return { ok: false, reason: 'corrupt' };
  const s =
    raw.saveVersion === 1
      ? migrateV1(data as V1State)
      : raw.saveVersion === 2
        ? migrateV2(data as V2State)
        : raw.saveVersion === 3
          ? migrateV3(data as V3State)
          : raw.saveVersion === 4
            ? migrateV4(data as V4State)
            : raw.saveVersion === 5
              ? migrateV5(data as V5State)
              : raw.saveVersion === 6
                ? migrateV6(data as V6State)
                : raw.saveVersion === 7
                  ? migrateV7(data as V7State)
                  : raw.saveVersion === 8
                    ? migrateV8(data as V8State)
                    : (data as Partial<GameState>);
  if (typeof s.tier !== 'number' || !Array.isArray(s.licences) || !s.upgrades || !s.meta || !s.market || !s.ddos || !s.training || !s.wear || !s.location || !s.energy || !Array.isArray(s.cables)) return { ok: false, reason: 'corrupt' };
  // Fields added within v2 (M13 tips): fill defaults so earlier v2 saves keep loading.
  if (!Array.isArray(s.flags?.tipsDismissed) && s.flags) s.flags.tipsDismissed = [];
  // Added within v4 (v0.4 achievements, DESIGN §16.3).
  if (!Array.isArray(s.meta.achievements)) s.meta.achievements = [];
  // Added within v7 (M33 bank; v7 saves from M32 have none).
  if (!s.bank) s.bank = freshBank();
  // Added within v7 (M35 tutorial): anyone with a save already knows the game, so no tutorial.
  if (s.flags && !('tutorialStep' in s.flags)) (s.flags as GameState['flags']).tutorialStep = null;
  // Added within v7 (M37 feature guides): old saves see each guide once, as its feature comes up.
  if (s.flags && !Array.isArray(s.flags.guidesSeen)) s.flags.guidesSeen = [];
  if (s.flags && typeof s.flags.guidesOff !== 'boolean') s.flags.guidesOff = false;
  // Added within v9 (M43 Game Studio).
  if (!s.studio && typeof s.seed === 'number') s.studio = freshStudio(s.seed);
  // Upgrades added after a save was written start at level 0 (v0.8 Rooftop Solar, M40).
  s.upgrades = { ...freshUpgrades(), ...s.upgrades };
  return { ok: true, state: s as GameState };
}

/** Fields v4 added (DESIGN §15.3). */
type V4Only = 'training' | 'trading' | 'ddos';
/** Fields v3 added (DESIGN §14.4). */
type V3Only = 'market' | 'hosting' | 'botfarm' | 'jobIncome' | V4Only;

type V8State = Omit<GameState, 'saveVersion' | 'cables' | 'studio'> & { saveVersion: 8 };
type V7State = Omit<V8State, 'saveVersion' | 'energy'> & { saveVersion: 7 };
type V6State = Omit<V7State, 'saveVersion' | 'location' | 'meta' | 'bank'> & { saveVersion: 6; meta: Omit<MetaState, 'locations'> };
type V5Server = Omit<Server, 'wear'>;
type V5Entity = Omit<Entity, 'slots'> & { slots?: (V5Server | null)[] };
type V5State = Omit<V6State, 'saveVersion' | 'wear' | 'entities' | 'meta'> & { saveVersion: 5; entities: V5Entity[]; meta: Omit<MetaState, 'serviced' | 'locations'> };
type V4State = Omit<V5State, 'saveVersion'> & { saveVersion: 4 };
type V3State = Omit<GameState, 'saveVersion' | V4Only> & { saveVersion: 3 };

/** v8 → v9 (decision SV10): no cables yet, so every rack is a cluster of one. */
function migrateV8(v8: V8State): GameState {
  return { ...v8, saveVersion: 9, cables: [], studio: freshStudio(v8.seed) };
}

/** v7 → v8 (decision SV9): the energy pool starts empty (v0.8 has no batteries in older saves). */
function migrateV7(v7: V7State): GameState {
  return migrateV8({ ...v7, saveVersion: 8, energy: freshEnergy() });
}

/** v6 → v7 (decision SV8): the company is in Hometown, which is the only place the profile has played, with no loan. */
function migrateV6(v6: V6State): GameState {
  return migrateV7({ ...v6, saveVersion: 7, location: 'hometown', meta: { ...v6.meta, locations: ['hometown'] }, bank: freshBank() });
}

/** v5 → v6 (decision SV7): every server starts unworn, the wear stream is seeded, nothing serviced yet. */
function migrateV5(v5: V5State): GameState {
  return migrateV6({
    ...v5,
    saveVersion: 6,
    entities: v5.entities.map((e) => (e.slots ? { ...e, slots: e.slots.map((x) => (x ? { ...x, wear: 0 } : null)) } : (e as Entity))),
    meta: { ...v5.meta, serviced: 0 },
    wear: freshWear(v5.seed),
  });
}

/** v4 → v5 (decision SV6): the Founder Skill Tree's new perks start at 0; everything else is kept. */
function migrateV4(v4: V4State): GameState {
  return migrateV5({ ...v4, saveVersion: 5, meta: { ...v4.meta, perks: { ...freshPerks(), ...v4.meta.perks } } });
}
type V2State = Omit<GameState, 'saveVersion' | V3Only> & { saveVersion: 2 };

/**
 * v3 → v4 (decision SV5): the new jobs and DDoS start fresh, the Traffic Filtering upgrade at 0,
 * and job income gets the new keys.
 */
function migrateV3(v3: V3State): GameState {
  return migrateV4({
    ...v3,
    saveVersion: 4,
    upgrades: { ...freshUpgrades(), ...v3.upgrades },
    jobIncome: { ...freshJobIncome(), ...v3.jobIncome },
    training: freshTraining(),
    trading: { streak: 0 },
    ddos: freshDdos(v3.seed),
  });
}

type V1State = Omit<GameState, 'saveVersion' | 'tier' | 'licences' | 'upgrades' | 'meta' | V3Only> & {
  saveVersion: 1;
  unlocksAnnounced?: string[];
};

/**
 * v2 → v3 (decision SV4): racks get the Contracts job, contracts and offers become Web Host
 * clients, and the market, hosting and bot farm start fresh.
 */
function migrateV2(v2: V2State): GameState {
  return migrateV3({
    ...v2,
    saveVersion: 3,
    entities: v2.entities.map((e) => (e.slots ? { ...e, job: e.job ?? 'contracts' } : e)),
    contracts: v2.contracts.map((c) => ({ ...c, type: c.type ?? 'web' })),
    offers: v2.offers.map((o) => ({ ...o, type: o.type ?? 'web' })),
    market: freshMarket(v2.seed),
    hosting: { users: 0 },
    botfarm: { suspicion: 0, raids: 0 },
    jobIncome: freshJobIncome(),
  });
}

/**
 * v1 → v2 (decision SV2): old saves keep exactly what they could do. Licences are granted for
 * everything the v0.1 lifetime thresholds had unlocked, and the tier is the higher of the tier the
 * goals already meet and the tier those licences need. Contracts above the slot count and rooms
 * above the cap are kept; only new accepts and expansions are blocked.
 */
function migrateV1(v1: V1State): GameState {
  const { unlocksAnnounced: _dropped, ...rest } = v1;
  const thresholds = BALANCE.progression.v1Unlocks;
  // Only items v0.1 had can come from a v1 save; late-tier licences are never granted here.
  const licences: LicenceId[] = LICENCE_IDS.filter((id) => id in thresholds && rest.lifetimeEarnings >= thresholds[id as keyof typeof thresholds]);
  const s = migrateV2({
    ...rest,
    saveVersion: 2,
    tier: 1,
    licences,
    upgrades: freshUpgrades(),
    meta: { ...freshMeta(), wonEver: rest.flags.won },
    flags: { ...rest.flags, betweenRuns: false },
  });
  const licenceTier = Math.max(1, ...licences.map((id) => BALANCE.progression.licences[id].tier)) as Tier;
  s.tier = Math.max(highestTierMet(s), licenceTier) as Tier;
  return s;
}

// ---- Storage (shell only) ----

export function hasSave(): boolean {
  try {
    return localStorage.getItem(SAVE_KEY) !== null;
  } catch {
    return false;
  }
}

export function saveGame(s: GameState): boolean {
  try {
    localStorage.setItem(SAVE_KEY, serialize(s));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(): LoadResult {
  try {
    return deserialize(localStorage.getItem(SAVE_KEY));
  } catch {
    return { ok: false, reason: 'missing' };
  }
}

export function deleteSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // storage unavailable: nothing to delete
  }
}
