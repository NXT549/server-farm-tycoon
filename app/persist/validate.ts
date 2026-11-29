// Save validation (rebuild step 6.1, docs/ARCHITECTURE.md §2.5): reconcile(fresh, loaded) walks the shape
// of a fresh game. A missing key takes the fresh default and is reported as a fix; a wrong type, a
// non-finite number, a value outside its id list or a malformed item is a failure with its path. This
// replaces the eleven ad-hoc patches in the legacy deserialize.
//
// A fresh game alone can't describe a list of entities, a nullable field or a value drawn from an id
// list, so RULES adds those, keyed by path with `*` for "any item or id". Everything not named there
// is held to the fresh value's type. Keys the loaded data has and the fresh game lacks are kept (a
// save from a newer minor build still opens) but must hold finite numbers.
import {
  ACCEL_IDS, CAMPAIGN_IDS, CLIENT_TYPES, CPU_IDS, MEM_IDS, PSU_IDS, COURSE_IDS, ENTITY_KINDS, ERA_IDS, FINANCE_IDS, GENRE_IDS, INFRA_IDS, LOCATION_IDS, MODEL_IDS, PROJECT_KINDS, QUEUE_IDS, SERVER_KINDS, SERVER_STATUSES, SIZE_IDS, STUDY_IDS, TECH_IDS, TUTORIAL_STEPS,
} from '../../content/index';
import { createGame } from '../../core/index';
import type { Game } from '../../core/index';

export type Reconciled<T> = { ok: true; value: T; fixes: string[] } | { ok: false; path: string; problem: string };

type Rule =
  /** One of these values (null too when `nullable`). */
  | { kind: 'enum'; values: readonly (string | number)[]; nullable?: boolean }
  /** An array whose every item is checked against `of`. */
  | { kind: 'list'; of: unknown }
  /** An object keyed by id (numeric keys when `byId`, which also holds item.id to its key), every value checked against `of`. */
  | { kind: 'record'; of: unknown; byId?: boolean }
  /** null, or a value checked against `of`. */
  | { kind: 'nullable'; of: unknown }
  /** An array of finite numbers of exactly this length. */
  | { kind: 'length'; n: number };

const enumOf = (values: readonly (string | number)[], nullable = false): Rule => ({ kind: 'enum', values, nullable });
const list = (of: unknown): Rule => ({ kind: 'list', of });
const nullable = (of: unknown): Rule => ({ kind: 'nullable', of });

const OFFER = { id: 0, client: '', type: 'web', compute: 0, payPerTick: 0, duration: 0 };
const CONTRACT = { ...OFFER, remaining: 0, satisfaction: 0, acceptedAtTick: 0, spikeTicks: 0 };
const PROJECT = { id: 0, kind: 'game', title: '', genre: 'puzzle', size: 'small', model: 'premium', work: 0, need: 0, startedAt: 0, hype: 0, campaigns: [] };
const LIVE_GAME = { id: 0, title: '', genre: 'puzzle', size: 'small', model: 'premium', quality: 0, sentiment: 0, players: 0, peak: 0, freshness: 0, launchedAt: 0, launchTicks: 0, viralTicks: 0, revenue: 0, lastRevenue: 0, served: 0, dlcs: 0, updates: 0, hype: 0, overhyped: false, eventTicks: 0, eventReadyAt: 0, events: 0 };
const PAST_GAME = { id: 0, title: '', genre: 'puzzle', quality: 0, peak: 0, revenue: 0 };
const RIVAL_GAME = { studio: 0, title: '', genre: 'puzzle', quality: 0, launchesAt: 0, hotUntil: 0 };
const SITE = { id: 0, location: 'hometown', modules: 0, health: 0, host: null, wattsPerCompute: 0, openedAt: 0 };
const SERVER = { id: 0, kind: 'tower', status: 'online', timer: 0, wear: 0 };
const CANDIDATE = { id: 0, name: '', skill: 0, salary: 0 };
const RESEARCHER = { ...CANDIDATE, queue: 'hardware', hiredAt: 0 };

const RULES = new Map<string, Rule>([
  ['profile.fastest1MTicks', nullable(0)],
  ['profile.achievements', list('')],
  ['profile.locations', list('')],
  ['profile.locations.*', enumOf(LOCATION_IDS)],
  ['profile.onboarding.tutorialStep', enumOf(TUTORIAL_STEPS, true)],
  ['profile.onboarding.briefingsSeen', list(0)],
  ['profile.onboarding.briefingsSeen.*', enumOf(ERA_IDS)],

  ['world.status', enumOf(['running', 'bankrupt', 'sold'])],
  ['world.speed', enumOf([0, 1, 2, 4])],
  ['world.era', enumOf(ERA_IDS)],
  ['world.location', enumOf(LOCATION_IDS)],
  ...(['main', 'ddos', 'wear', 'studio', 'story', 'staff'] as const).map((id): [string, Rule] => [`world.rng.${id}.s`, { kind: 'length', n: 4 }]),
  ['world.room.temps', list(0)],
  ['world.entities', { kind: 'record', of: { id: 0, kind: 'rack', x: 0, y: 0 }, byId: true }],
  ['world.entities.*.kind', enumOf(ENTITY_KINDS)],
  ['world.entities.*.build', nullable({ cpu: 'standard', mem: 'standard', accel: 'none', psu: 'standard' })],
  ['world.entities.*.build.cpu', enumOf(CPU_IDS)],
  ['world.entities.*.build.mem', enumOf(MEM_IDS)],
  ['world.entities.*.build.accel', enumOf(ACCEL_IDS)],
  ['world.entities.*.build.psu', enumOf(PSU_IDS)],
  ['world.entities.*.task', nullable({ kind: 'dev', id: 0 })],
  ['world.entities.*.task.kind', enumOf(['dev', 'live'])],
  ['world.entities.*.tuned', nullable({ ticks: 0, bonus: 0 })],
  ['world.entities.*.slots', list(null)],
  ['world.entities.*.slots.*', nullable(SERVER)],
  ['world.entities.*.slots.*.kind', enumOf(SERVER_KINDS)],
  ['world.entities.*.slots.*.status', enumOf(SERVER_STATUSES)],
  ['world.cables', { kind: 'record', of: { id: 0, a: 0, b: 0 }, byId: true }],
  ['world.contracts.offers', list(OFFER)],
  ['world.contracts.offers.*.type', enumOf(CLIENT_TYPES)],
  ['world.contracts.active', list(CONTRACT)],
  ['world.contracts.active.*.type', enumOf(CLIENT_TYPES)],
  ['world.studio.projects', list(PROJECT)],
  ['world.studio.projects.*.kind', enumOf(PROJECT_KINDS)],
  ['world.studio.projects.*.genre', enumOf(GENRE_IDS)],
  ['world.studio.projects.*.size', enumOf(SIZE_IDS)],
  ['world.studio.projects.*.model', enumOf(MODEL_IDS)],
  ['world.studio.projects.*.campaigns', list('')],
  ['world.studio.projects.*.campaigns.*', enumOf(CAMPAIGN_IDS)],
  ['world.studio.games', list(LIVE_GAME)],
  ['world.studio.games.*.genre', enumOf(GENRE_IDS)],
  ['world.studio.games.*.size', enumOf(SIZE_IDS)],
  ['world.studio.games.*.model', enumOf(MODEL_IDS)],
  ['world.studio.past', list(PAST_GAME)],
  ['world.studio.past.*.genre', enumOf(GENRE_IDS)],
  ['world.studio.trend', enumOf(GENRE_IDS)],
  ['world.studio.rivals.games', list(RIVAL_GAME)],
  ['world.studio.rivals.games.*.genre', enumOf(GENRE_IDS)],
  ['world.studio.year.best', nullable({ title: '', quality: 0 })],
  ['world.studio.year.rivalBest', nullable({ studio: 0, title: '', quality: 0 })],
  ['world.studio.awards', list({ year: 0, result: 'none' })],
  ['world.studio.awards.*.result', enumOf(['won', 'nominated', 'lost', 'none'])],
  ['world.ddos.incoming', nullable({ strength: 0, startsAt: 0 })],
  ['world.ddos.active', nullable({ strength: 0, ticksLeft: 0, leaked: false, worst: 0 })],
  ['world.bank.loan', nullable({ amount: 0, owed: 0 })],
  ['world.progress.tech', list('')],
  ['world.progress.tech.*', enumOf(TECH_IDS)],
  ['world.progress.patents', list('')],
  ['world.progress.patents.*', enumOf(TECH_IDS)],
  ['world.company.flagship', nullable(0)],
  ['world.company.course', enumOf(COURSE_IDS, true)],
  ['world.sites', list(SITE)],
  ['world.sites.*.location', enumOf(LOCATION_IDS)],
  ['world.sites.*.host', nullable(0)],
  ['world.story.moments', list('')],
  ['world.story.call', nullable({ id: '', until: 0 })],
  ['world.story.answers', { kind: 'record', of: '' }],
  ['world.events.active', list({ kind: 'heatwave', ticksLeft: 0 })],
  ['world.events.active.*.kind', enumOf(['heatwave'])],
  // Research (M94, schema 14).
  ['world.research.you', enumOf(QUEUE_IDS)],
  ['world.research.staff', list(RESEARCHER)],
  ['world.research.staff.*.queue', enumOf(QUEUE_IDS)],
  ['world.research.candidates', list(CANDIDATE)],
  ...QUEUE_IDS.flatMap((q): [string, Rule][] => [[`world.research.queues.${q}`, list('')], [`world.research.queues.${q}.*`, enumOf(STUDY_IDS)]]),
  ['world.research.finance', list('')],
  ['world.research.finance.*', enumOf(FINANCE_IDS)],
  // Projects on the globe (M96, schema 16).
  ['world.infra.built', list('')],
  ['world.infra.built.*', enumOf(INFRA_IDS)],
  ['world.infra.building', nullable({ id: 'undersea', ticksLeft: 0 })],
  ['world.infra.building.id', enumOf(INFRA_IDS)],
  ['world.stats.incomeHistory', list(0)],
  ['world.stats.uptimeHistory', list(true)],
]);

class Failure extends Error {
  constructor(
    readonly path: string,
    readonly problem: string,
  ) {
    super(`${path}: ${problem}`);
  }
}

const kindOf = (v: unknown): string => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const at = (path: string, key: string | number): string => (path ? `${path}.${key}` : String(key));

/** Every number inside `value` is finite and nothing is undefined or a function: what a JSON save can hold. */
function checkPlain(value: unknown, path: string): void {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Failure(path, `not a finite number (${String(value)})`);
  } else if (Array.isArray(value)) {
    value.forEach((v, i) => checkPlain(v, `${path}[${i}]`));
  } else if (isObject(value)) {
    for (const [k, v] of Object.entries(value)) checkPlain(v, at(path, k));
  } else if (value !== null && typeof value !== 'string' && typeof value !== 'boolean') {
    throw new Failure(path, `${kindOf(value)} is not a saveable value`);
  }
}

class Walker {
  readonly fixes: string[] = [];

  /** Checks `value` against the sample (and the rule at `pat`); returns it with missing keys filled. */
  walk(sample: unknown, value: unknown, path: string, pat: string, skipRule = false): unknown {
    const rule = skipRule ? undefined : RULES.get(pat);
    if (rule) return this.rule(rule, value, path, pat);
    if (sample === null) {
      checkPlain(value, path);
      return value;
    }
    if (typeof sample === 'number') {
      if (typeof value !== 'number') throw new Failure(path, `expected a number, got ${kindOf(value)}`);
      if (!Number.isFinite(value)) throw new Failure(path, `not a finite number (${String(value)})`);
      return value;
    }
    if (typeof sample === 'string' || typeof sample === 'boolean') {
      if (typeof value !== typeof sample) throw new Failure(path, `expected a ${typeof sample}, got ${kindOf(value)}`);
      return value;
    }
    if (Array.isArray(sample)) {
      if (!Array.isArray(value)) throw new Failure(path, `expected an array, got ${kindOf(value)}`);
      // No rule: the array's items are held to the first fresh item's type when it has one, else only to being plain.
      const first: unknown = sample[0];
      value.forEach((v, i) => {
        value[i] = first === undefined ? (checkPlain(v, `${path}[${i}]`), v) : this.walk(first, v, `${path}[${i}]`, at(pat, '*'));
      });
      return value;
    }
    if (!isObject(value)) throw new Failure(path, `expected an object, got ${kindOf(value)}`);
    this.fill(sample as Record<string, unknown>, value, path, pat);
    return value;
  }

  /** The keys of `sample`: filled when missing, checked when present. Extra keys are kept, checked by rule or as plain data. */
  private fill(sample: Record<string, unknown>, value: Record<string, unknown>, path: string, pat: string): void {
    for (const [key, sub] of Object.entries(sample)) {
      const here = at(path, key);
      if (!(key in value) || value[key] === undefined) {
        value[key] = structuredClone(sub);
        this.fixes.push(`${here}: missing, filled`);
      } else {
        value[key] = this.walk(sub, value[key], here, at(pat, key));
      }
    }
    for (const key of Object.keys(value)) {
      if (key in sample) continue;
      const rule = RULES.get(at(pat, key));
      value[key] = rule ? this.rule(rule, value[key], at(path, key), at(pat, key)) : (checkPlain(value[key], at(path, key)), value[key]);
    }
  }

  private rule(rule: Rule, value: unknown, path: string, pat: string): unknown {
    switch (rule.kind) {
      case 'enum': {
        if (value === null && rule.nullable) return null;
        if (!rule.values.includes(value as string | number)) throw new Failure(path, `${JSON.stringify(value)} is not one of ${rule.values.join(', ')}`);
        return value;
      }
      case 'nullable':
        return value === null ? null : this.walk(rule.of, value, path, pat, true);
      case 'length': {
        if (!Array.isArray(value) || value.length !== rule.n) throw new Failure(path, `expected an array of ${rule.n} numbers`);
        checkPlain(value, path);
        if (!value.every((v) => typeof v === 'number')) throw new Failure(path, 'expected numbers');
        return value;
      }
      case 'list': {
        if (!Array.isArray(value)) throw new Failure(path, `expected an array, got ${kindOf(value)}`);
        value.forEach((v, i) => {
          value[i] = this.walk(rule.of, v, `${path}[${i}]`, at(pat, '*'));
        });
        return value;
      }
      case 'record': {
        if (!isObject(value)) throw new Failure(path, `expected an object, got ${kindOf(value)}`);
        for (const [key, item] of Object.entries(value)) {
          const here = at(path, key);
          if (rule.byId) {
            if (!/^\d+$/.test(key)) throw new Failure(here, 'ids are whole numbers');
            if (isObject(item) && item.id !== Number(key)) throw new Failure(`${here}.id`, `${JSON.stringify(item.id)} does not match its key ${key}`);
          }
          value[key] = this.walk(rule.of, item, here, at(pat, '*'));
        }
        return value;
      }
    }
  }
}

/**
 * Holds `loaded` to the shape of `fresh`. Returns a copy with missing keys filled (each one listed in
 * `fixes`), or the first problem found with the path to it. Neither argument is changed.
 */
export function reconcile<T>(fresh: T, loaded: unknown, rootPat = ''): Reconciled<T> {
  const walker = new Walker();
  try {
    const value = walker.walk(fresh, structuredClone(loaded), '', rootPat) as T;
    return { ok: true, value, fixes: walker.fixes };
  } catch (e) {
    if (e instanceof Failure) return { ok: false, path: e.path || '(root)', problem: e.problem };
    throw e;
  }
}

/** The shape the game's payload must have: a fresh game's `{ profile, world }`. */
const freshPayload = (): { profile: Game['profile']; world: Game['world'] } => {
  const g = createGame(1);
  return { profile: g.profile, world: g.world };
};

/** reconcile() for a save's payload. Rules name paths from `profile.` and `world.` (the payload's two keys). */
export function reconcileGame(payload: unknown): Reconciled<Game> {
  const r = reconcile(freshPayload(), payload);
  return r.ok ? { ok: true, value: { profile: r.value.profile as Game['profile'], world: r.value.world as Game['world'] }, fixes: r.fixes } : r;
}

