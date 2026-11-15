// Saves from before the envelope (rebuild step 6.2, docs/ARCHITECTURE.md §2.5): the legacy
// `localStorage['sft.save.v1']` JSON, schema versions 1 to 12. This is src/save.ts's deserialize and
// its migration chain ported onto content/ and core/, so old saves still open once src/ is gone.
// tests/persist/legacy.test.ts holds it to the old chain on a fixture of every version.
//
// loadLegacy() ends with a LegacyV12State; adapter.fromLegacy() turns that into a Game. The decision
// numbers (SV2…SV14) are in AGENT.md and docs/history.
import { ACHIEVEMENT_IDS, BALANCE, ERA_IDS, TECH_IDS, type EraId, type LicenceId, type ServerBuild, type TechId } from '../../../content/index';
import type { Entity, LiveGame, Project, Server } from '../../../core/types/index';
import { ambientOf, eraDef } from '../../../core/derived/mods';
import { freshBank, freshCompany, freshDdos, freshEnergy, freshExp, freshIncome, freshMeta, freshPerks, freshRivals, freshStory, freshStudio, freshUpgrades, freshWear, kitUpTo } from './fresh';
import type { LegacyMeta, LegacyV12State } from './v12';

export const LEGACY_SAVE_KEY = 'sft.save.v1';
export const LEGACY_VERSION = 12;

export type LegacyLoad = { ok: true; state: LegacyV12State } | { ok: false; reason: 'missing' | 'version' | 'corrupt' };

type GameState = LegacyV12State;
const MAX_ERA = ERA_IDS[ERA_IDS.length - 1] ?? 1;

export function loadLegacy(json: string | null): LegacyLoad {
  if (json === null) return { ok: false, reason: 'missing' };
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
  if (!data || typeof data !== 'object') return { ok: false, reason: 'corrupt' };
  const raw = data as { saveVersion?: unknown };
  if (typeof raw.saveVersion !== 'number' || !Number.isInteger(raw.saveVersion) || raw.saveVersion < 1 || raw.saveVersion > LEGACY_VERSION) return { ok: false, reason: 'version' };
  const base = data as Partial<GameState>;
  if (typeof base.tick !== 'number' || !Array.isArray(base.entities) || !Array.isArray(base.temps) || !base.rng || !base.flags) {
    return { ok: false, reason: 'corrupt' };
  }
  if (raw.saveVersion !== 1 && (typeof base.tier !== 'number' || !base.meta)) {
    return { ok: false, reason: 'corrupt' };
  }
  const version = raw.saveVersion;
  const s: Partial<GameState> =
    version === 1
      ? migrateV1(data as V1State)
      : version === 2
        ? migrateV2(data as V2State)
        : version === 3
          ? migrateV3(data as V3State)
          : version === 4
            ? migrateV4(data as V4State)
            : version === 5
              ? migrateV5(data as V5State)
              : version === 6
                ? migrateV6(data as V6State)
                : version === 7
                  ? migrateV7(data as V7State)
                  : version === 8
                    ? migrateV8(data as V8State)
                    : version === 9
                      ? migrateV9(data as V9State)
                      : version === 10
                        ? migrateV10(data as V10State)
                        : version === 11
                          ? migrateV11(data as V11State)
                          : base;
  if (typeof s.tier !== 'number' || !Array.isArray(s.tech) || !s.exp || !s.company || !Array.isArray(s.sites) || !s.story || !s.upgrades || !s.meta || !s.ddos || !s.wear || !s.location || !s.energy || !Array.isArray(s.cables)) return { ok: false, reason: 'corrupt' };
  // Fields added within v2 (M13 tips): fill defaults so earlier v2 saves keep loading.
  if (!Array.isArray(s.flags?.tipsDismissed) && s.flags) s.flags.tipsDismissed = [];
  // Added within v4 (v0.4 achievements, DESIGN §16.3).
  if (!Array.isArray(s.meta.achievements)) s.meta.achievements = [];
  // Achievements retired in v0.9 (their features are gone) leave the profile (decision SV11).
  s.meta.achievements = s.meta.achievements.filter((id) => ACHIEVEMENT_IDS.some((a) => a === id));
  // Added within v7 (M33 bank; v7 saves from M32 have none).
  if (!s.bank) s.bank = freshBank();
  // Added within v7 (M35 tutorial): anyone with a save already knows the game, so no tutorial.
  if (s.flags && !('tutorialStep' in s.flags)) (s.flags as GameState['flags']).tutorialStep = null;
  // Added within v7 (M37 feature guides): old saves see each guide once, as its feature comes up.
  if (s.flags && !Array.isArray(s.flags.guidesSeen)) s.flags.guidesSeen = [];
  if (s.flags && typeof s.flags.guidesOff !== 'boolean') s.flags.guidesOff = false;
  // Added within v9 (M43 Game Studio).
  if (!s.studio && typeof s.seed === 'number') s.studio = freshStudio(s.seed);
  // Added within v11 (M48 rivals and awards): no rival has announced anything yet.
  if (s.studio && (!s.studio.rivals || !s.studio.year || !Array.isArray(s.studio.awards))) Object.assign(s.studio, freshRivals());
  // Added within v11 (M47 live events): no event has run yet.
  for (const g of s.studio?.games ?? []) {
    if (typeof g.eventTicks !== 'number') g.eventTicks = 0;
    if (typeof g.eventReadyAt !== 'number') g.eventReadyAt = 0;
    if (typeof g.events !== 'number') g.events = 0;
  }
  // Added within v12 (TE3, after M55): no tech is waiting for its era.
  if (s.company && !Array.isArray(s.company.patents)) s.company.patents = [];
  // Upgrades added after a save was written start at level 0 (v0.8 Rooftop Solar, M40).
  s.upgrades = { ...freshUpgrades(), ...s.upgrades };
  return { ok: true, state: s as GameState };
}

/**
 * What v3–v9 saves carried for the rack jobs retired in v0.9 (decision SV11): only migrations see
 * it, and migrateV9 drops it. Racks had a `job`, and builds could hold an ASIC.
 */
interface RetiredJobs {
  market?: unknown;
  hosting?: unknown;
  botfarm?: unknown;
  training?: unknown;
  trading?: unknown;
  jobIncome?: unknown;
}
type V10Project = Omit<Project, 'hype' | 'campaigns'>;
type V10Game = Omit<LiveGame, 'hype' | 'overhyped' | 'eventTicks' | 'eventReadyAt' | 'events'>;
/** v11: before eras and tech (v2.0): licences, no experience, company, sites or story. */
export type V11State = Omit<GameState, 'saveVersion' | 'tech' | 'exp' | 'company' | 'sites' | 'story' | 'power'> & { saveVersion: 11; licences: LicenceId[]; power: Omit<GameState['power'], 'fuseTicks'> };
export type V10State = Omit<V11State, 'saveVersion' | 'studio'> & { saveVersion: 10; studio: Omit<GameState['studio'], 'projects' | 'games' | 'rivals' | 'year' | 'awards'> & { projects: V10Project[]; games: V10Game[] } };
type V9Entity = Omit<Entity, 'build'> & { job?: string; build?: Omit<ServerBuild, 'accel'> & { accel: string } };
export type V9State = Omit<V10State, 'saveVersion' | 'income' | 'entities' | 'studio'> & RetiredJobs & { saveVersion: 9; entities: V9Entity[]; studio?: V10State['studio'] };
export type V8State = Omit<V9State, 'saveVersion' | 'cables' | 'studio'> & { saveVersion: 8 };
export type V7State = Omit<V8State, 'saveVersion' | 'energy'> & { saveVersion: 7 };
export type V6State = Omit<V7State, 'saveVersion' | 'location' | 'meta' | 'bank'> & { saveVersion: 6; meta: Omit<LegacyMeta, 'locations'> };
type V5Server = Omit<Server, 'wear'>;
type V5Entity = Omit<V9Entity, 'slots'> & { slots?: (V5Server | null)[] };
export type V5State = Omit<V6State, 'saveVersion' | 'wear' | 'entities' | 'meta'> & { saveVersion: 5; entities: V5Entity[]; meta: Omit<LegacyMeta, 'serviced' | 'locations'> };
export type V4State = Omit<V5State, 'saveVersion'> & { saveVersion: 4 };
export type V3State = Omit<V4State, 'saveVersion' | 'ddos'> & { saveVersion: 3 };
export type V2State = Omit<V3State, 'saveVersion'> & { saveVersion: 2 };
export type V1State = Omit<V2State, 'saveVersion' | 'tier' | 'licences' | 'upgrades' | 'meta'> & {
  saveVersion: 1;
  unlocksAnnounced?: string[];
};

/**
 * The era a v1.0 company lands in (decisions SV13, SV14). Tiers map to eras one for one, except that
 * nothing lands below the Garage: v1.0's first tier was itself the Garage, with racks and a 700W feed
 * plus PDUs, and the Basement's fuse and tower-only kit would cripple it.
 */
function v11Era(tier: number): EraId {
  return Math.min(MAX_ERA, Math.max(BALANCE.progression.v11MinEra, tier)) as EraId;
}

/**
 * What a migrated company knows (SV14): its era's kit and every earlier era's tech, as a company that
 * moved in by playing gets from enterNextEra; the items v1.0 sold without a licence; and its licences.
 */
function v11Tech(era: EraId, known: readonly string[]): TechId[] {
  const earlier = TECH_IDS.filter((id) => BALANCE.tech[id].era < era);
  return [...new Set<TechId>([...kitUpTo(era), ...earlier, ...BALANCE.progression.v11Free, ...known.filter((id): id is TechId => id in BALANCE.tech)])];
}

/** Grows a migrated room to its era's floor, never shrinking it (the legacy resizeRoom). */
function v11Room(s: GameState): GameState {
  const def = eraDef(s.tier);
  const cols = Math.max(s.roomCols, def.cols);
  const rows = Math.max(s.roomRows, def.rows);
  if (cols === s.roomCols && rows === s.roomRows) return s;
  const ambient = ambientOf(s);
  const temps = new Array<number>(cols * rows).fill(ambient);
  for (let y = 0; y < Math.min(rows, s.roomRows); y++) for (let x = 0; x < Math.min(cols, s.roomCols); x++) temps[y * cols + x] = s.temps[y * s.roomCols + x] ?? ambient;
  s.roomCols = cols;
  s.roomRows = rows;
  s.temps = temps;
  return s;
}

/**
 * v11 → v12 (decisions SV13, SV14, DESIGN §25.11): tiers become eras (never below the Garage); every
 * licence becomes its tech, with the kit and earlier tech of the era and v1.0's free items; experience
 * starts from what the save knows. No flagship (story beats about "your MMO" skip it). A save
 * mid-tutorial skips the rest: the Basement's opening scene doesn't fit a Garage. Nothing is wiped.
 */
function migrateV11(v11: V11State): GameState {
  const { licences, ...rest } = v11;
  const tier = v11Era(rest.tier);
  const tech = v11Tech(tier, licences ?? []);
  const exp = freshExp();
  exp.releases = rest.studio.releases;
  exp.attacks = rest.ddos.attacks;
  exp.peakPlayers = Math.max(0, ...rest.studio.games.map((g) => g.peak), ...rest.studio.past.map((g) => g.peak));
  exp.batteries = rest.entities.filter((e) => e.kind === 'battery').length;
  exp.fixes = rest.meta.serviced;
  const flags = { ...rest.flags, tutorialStep: null };
  return v11Room({ ...rest, saveVersion: 12, tier, flags, tech, exp, power: { ...rest.power, fuseTicks: 0 }, company: freshCompany(), sites: [], story: freshStory(rest.seed) });
}

/** v10 → v11 (decision SV12): nothing has been marketed yet, so every project and game has no hype. */
function migrateV10(v10: V10State): GameState {
  const studio = v10.studio;
  return migrateV11({
    ...v10,
    saveVersion: 11,
    studio: { ...studio, ...freshRivals(), projects: studio.projects.map((p) => ({ ...p, hype: 0, campaigns: [] })), games: studio.games.map((g) => ({ ...g, hype: 0, overhyped: false, eventTicks: 0, eventReadyAt: 0, events: 0 })) },
  });
}

/**
 * v9 → v10 (decision SV11): the seven side jobs are retired. Their state goes; racks lose their job
 * (they serve contracts until a cluster task is set) and ASIC chips are pulled (no job used them).
 */
function migrateV9(v9: V9State): GameState {
  const { market: _m, hosting: _h, botfarm: _b, training: _t, trading: _tr, jobIncome: _j, ...rest } = v9;
  const entities: Entity[] = rest.entities.map(({ job: _job, build, ...e }) => (build ? { ...e, build: { ...build, accel: build.accel === 'gpu' ? 'gpu' : 'none' } } : e));
  const flags = { ...rest.flags, tutorialStep: tutorialStepV10(rest.flags.tutorialStep) };
  return migrateV10({ ...rest, saveVersion: 10, entities, flags, income: freshIncome(), studio: rest.studio ?? freshStudio(rest.seed) });
}

/** The tutorial's steps before v0.9, in order: a save mid-tutorial keeps its place by step id. */
const V9_TUTORIAL: readonly string[] = ['welcome', 'accept', 'pickRack', 'placeRack', 'addServer', 'unpause', 'money', 'power', 'heat', 'progress', 'done'];

/** The tutorial's steps in v0.9–v1.0 (save v10–v11), in order. */
const V11_STEPS: readonly string[] = ['welcome', 'pickRack', 'placeRack', 'addServer', 'startGame', 'devCluster', 'unpause', 'money', 'power', 'heat', 'progress', 'done'];

function tutorialStepV10(step: number | null | undefined): number | null {
  if (step === null || step === undefined) return null;
  const id = V9_TUTORIAL[step] ?? 'done';
  // 'accept' (take a contract) is gone; the first-run tutorial now starts the first game instead.
  const i = V11_STEPS.indexOf(id === 'accept' ? 'pickRack' : id);
  return i >= 0 ? i : V11_STEPS.length - 1;
}

/** v8 → v9 (decision SV10): no cables yet, so every rack is a cluster of one. */
function migrateV8(v8: V8State): GameState {
  return migrateV9({ ...v8, saveVersion: 9, cables: [], studio: freshStudio(v8.seed) });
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
    entities: v5.entities.map((e) => (e.slots ? { ...e, slots: e.slots.map((x) => (x ? { ...x, wear: 0 } : null)) } : (e as V9Entity))),
    meta: { ...v5.meta, serviced: 0 },
    wear: freshWear(v5.seed),
  });
}

/** v4 → v5 (decision SV6): the Founder Skill Tree's new perks start at 0; everything else is kept. */
function migrateV4(v4: V4State): GameState {
  return migrateV5({ ...v4, saveVersion: 5, meta: { ...v4.meta, perks: { ...freshPerks(), ...v4.meta.perks } } });
}

/** v3 → v4 (decision SV5): DDoS starts fresh and the Traffic Filtering upgrade at 0. */
function migrateV3(v3: V3State): GameState {
  return migrateV4({ ...v3, saveVersion: 4, upgrades: { ...freshUpgrades(), ...v3.upgrades }, ddos: freshDdos(v3.seed) });
}

/** v2 → v3 (decision SV4): contracts and offers become Web Host clients. */
function migrateV2(v2: V2State): GameState {
  return migrateV3({
    ...v2,
    saveVersion: 3,
    contracts: v2.contracts.map((c) => ({ ...c, type: c.type ?? 'web' })),
    offers: v2.offers.map((o) => ({ ...o, type: o.type ?? 'web' })),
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
  const legacy = BALANCE.progression.legacyLicenceTier;
  // Only items v0.1 had can come from a v1 save; late-tier licences are never granted here.
  const licences = (Object.keys(legacy) as LicenceId[]).filter((id) => id in thresholds && rest.lifetimeEarnings >= thresholds[id as keyof typeof thresholds]);
  const s = migrateV2({
    ...rest,
    saveVersion: 2,
    tier: 1,
    licences,
    upgrades: freshUpgrades(),
    meta: { ...freshMeta(), wonEver: rest.flags.won },
    flags: { ...rest.flags, betweenRuns: false },
  } as unknown as V2State);
  // v2.0: the tier that ancient lifetime would have reached under the v0.2 goals (legacy table).
  const licenceTier = Math.max(1, ...licences.map((id) => legacy[id]));
  const lifetimeTier = BALANCE.progression.legacyTierLifetime.filter((x) => rest.lifetimeEarnings >= x).length;
  const tier = v11Era(Math.max(licenceTier, lifetimeTier));
  return v11Room({ ...s, tier, tech: [...new Set([...s.tech, ...v11Tech(tier, [])])] });
}
