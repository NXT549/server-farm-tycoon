// Schema migrations for the envelope (rebuild step 6.1, docs/ARCHITECTURE.md §2.5). A save written at
// schema n is brought to the current one by migrations[n], migrations[n + 1], … Each takes the
// payload (`{ profile, world }`, unvalidated) and returns the next schema's. Schema 13 is the first;
// saves older than the envelope are v1–v12 legacy states and go through persist/legacy instead.
import { BALANCE, EXP_IDS, FINANCE_IDS, STUDY_IDS, type Course, type ExpId, type TutorialStepId } from '../../content/index';
import { freshAutomation, freshResearch, staffStream } from '../../core/index';

/** The first schema the envelope was written at; legacy saves come before it. */
export const FIRST_SCHEMA = 13;
/**
 * 14: Research (M94, DESIGN §27.8.2). 15: tune-ups (M95, §27.8.3). 16: projects on the globe (M96, §27.8.4).
 * 17: V22 retired the studio; clients are hosted and your friend's MMO is the anchor client (M104, §28.8).
 * 18: scripts replace Self-healing, the last autopilot (M105, §28.3).
 */
export const SCHEMA = 18;

export type Migration = (payload: unknown) => unknown;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * 13 → 14, Research: a company saved before it starts Research as a new company does (you on the Hardware
 * queue, no staff, every queue idle), with the staff stream seeded from the company's own seed. A payload too
 * broken to read is passed on as it is, for reconcile to name what is wrong.
 */
function addResearch(payload: unknown): unknown {
  if (!isObject(payload) || !isObject(payload.world)) return payload;
  const world = payload.world;
  const rng = isObject(world.rng) ? world.rng : {};
  const seed = typeof world.seed === 'number' ? world.seed : 0;
  return {
    ...payload,
    world: { ...world, research: world.research ?? freshResearch(), rng: { ...rng, staff: rng.staff ?? staffStream(seed) } },
  };
}

/**
 * 14 → 15, tune-ups: a holder's `tuned` is optional (a holder with no tune-up running has none), so every
 * schema-14 save is already a schema-15 one. The number moves so a save says which shape it holds.
 */
const addTuneUps: Migration = (payload) => payload;

/** 15 → 16, projects on the globe: a company saved before them has built none and is building none. */
function addProjects(payload: unknown): unknown {
  if (!isObject(payload) || !isObject(payload.world)) return payload;
  return { ...payload, world: { ...payload.world, infra: payload.world.infra ?? { built: [], building: null } } };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (isObject(v) ? v : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/** The Course's old ids (decision V22, DESIGN §28.5.1): Craft and Community both cared for what you run. */
const COURSE_16_TO_17: Record<string, Course> = { grow: 'growth', craft: 'reliability', community: 'reliability', harvest: 'margin' };
/** The tutorial's retired steps open on the step that replaced them. */
const TUTORIAL_16_TO_17: Record<string, TutorialStepId> = { buildMmo: 'hostMmo', launch: 'players' };
/** Founder's Calls V22 retired: a pending one is dropped. */
const RETIRED_CALLS = ['publisher', 'crunch', 'tour'];

/**
 * Self-healing: schema 17's one autopilot, a tech learned from servicing, with a research item in the Operations
 * queue. Schema 18's scripts replaced it (addScripts), so the steps before that one name it here, not from BALANCE.
 */
const SELF_HEALING = 'autoOps';
/** Schema 17's research items: today's tech and finance studies, and Self-healing (no scripts yet). */
const STUDY_17: readonly string[] = [...Object.keys(BALANCE.research.hours), SELF_HEALING, ...FINANCE_IDS];

/** The lowest holder id among `ids` (ids of an id-keyed record), or null. */
function lowest(ids: number[]): number | null {
  return ids.length ? Math.min(...ids) : null;
}

/**
 * 16 → 17, V22 (DESIGN §28.8): the studio retires and clients become the business.
 * - Your MMO (company.flagship), live or still in development, becomes the anchor client: its players × computePerPlayer
 *   as its compute (the starting compute if it never launched), its rating as satisfaction. Your other games close.
 * - Clients get hosts where they ran: the anchor on the lowest rack of its live cluster (else a site that hosted it),
 *   every contract on the lowest rack with no studio task (the old pool), else unhosted.
 * - Rack tasks, site hosts, the studio, its stream, the flagship and game income go. Counters are remapped (peak players
 *   × computePerPlayer → peak load, completed contracts → contracts, fixes → repairs and services); retired techs, autopilots,
 *   research, a retired pending call and the old Course and tutorial ids are mapped or dropped.
 */
function retireStudio(payload: unknown): unknown {
  if (!isObject(payload) || !isObject(payload.world)) return payload;
  const A = BALANCE.contracts.anchor;
  const w: Obj = { ...payload.world };
  const studio = obj(w.studio);
  const company = obj(w.company);
  const flagship = typeof company.flagship === 'number' ? company.flagship : null;

  // Holders and the studio tasks they were on.
  const entities: Obj = {};
  const pool: number[] = [];
  const live: number[] = [];
  for (const [key, raw] of Object.entries(obj(w.entities))) {
    const { task, ...e } = obj(raw);
    entities[key] = e;
    if (!Array.isArray(e.slots)) continue;
    const id = num(e.id, Number(key));
    const t = obj(task);
    if (!isObject(task)) pool.push(id);
    else if (t.kind === 'live' && t.id === flagship) live.push(id);
  }
  const sites = list(w.sites).map((raw) => {
    const { host, ...site } = obj(raw);
    return { site, host };
  });

  // The anchor: your MMO, live or in development.
  const game = list(studio.games).map(obj).find((x) => x.id === flagship);
  const project = game ? undefined : list(studio.projects).map(obj).find((x) => x.id === flagship);
  const contracts = obj(w.contracts);
  const active: Obj[] = list(contracts.active).map((c) => ({ ...obj(c), host: lowest(pool) }));
  if (flagship !== null && (game || project)) {
    const compute = game ? Math.max(A.min, num(game.players) * A.computePerPlayer) : A.start;
    const siteHost = sites.find((x) => x.host === flagship)?.site.id;
    const host = lowest(live) ?? (typeof siteHost === 'number' ? siteHost : null);
    const satisfaction = game ? Math.min(BALANCE.contracts.satMax, Math.max(0, num(game.sentiment, BALANCE.contracts.startSatisfaction))) : BALANCE.contracts.startSatisfaction;
    const title = String((game ?? project)?.title ?? '');
    active.unshift({
      id: flagship, client: title, type: 'game', compute, payPerTick: compute * A.payPerCompute, duration: 0, remaining: 0, satisfaction,
      acceptedAtTick: num(game?.launchedAt, num(w.tick)), spikeTicks: 0, host, anchor: true,
    });
  }

  // Counters, tech, autopilots, research and the Course.
  const progress = obj(w.progress);
  const oldExp = obj(progress.exp);
  const exp = {} as Record<ExpId, number>;
  for (const id of EXP_IDS) exp[id] = num(oldExp[id]);
  exp.peakLoad = Math.max(exp.peakLoad, num(oldExp.peakPlayers) * A.computePerPlayer);
  exp.contracts = Math.max(exp.contracts, num(contracts.completed));
  // `fixes` counted repairs and services together: it carries over to both chores (decision CL1).
  exp.repairs = Math.max(exp.repairs, num(oldExp.fixes));
  exp.services = Math.max(exp.services, num(oldExp.fixes));
  const known = (id: unknown): boolean => typeof id === 'string' && (id in BALANCE.tech || id === SELF_HEALING);
  const autopilots: Obj = { [SELF_HEALING]: obj(company.autopilots)[SELF_HEALING] === true };
  const { flagship: _flagship, ...rest } = company;
  const research = obj(w.research);
  const oldStudy = obj(research.study);
  const study: Obj = {};
  for (const id of STUDY_17) study[id] = num(oldStudy[id]);
  const queues: Obj = {};
  for (const [q, ids] of Object.entries(obj(research.queues))) queues[q] = list(ids).filter((id) => STUDY_17.includes(id as string));
  const story = obj(w.story);
  const call = obj(story.call);
  const { studio: _studio, ...rng } = obj(w.rng);
  const { games: _games, ...income } = obj(obj(w.stats).income);
  delete w.studio;

  const profile = obj(payload.profile);
  const onboarding = obj(profile.onboarding);
  const step = onboarding.tutorialStep;
  return {
    ...payload,
    profile: isObject(payload.profile) ? { ...profile, onboarding: isObject(profile.onboarding) ? { ...onboarding, tutorialStep: typeof step === 'string' ? (TUTORIAL_16_TO_17[step] ?? step) : step } : profile.onboarding } : payload.profile,
    world: {
      ...w,
      rng,
      entities,
      sites: sites.map((x) => x.site),
      contracts: { ...contracts, active },
      progress: { ...progress, exp, tech: list(progress.tech).filter(known), patents: list(progress.patents).filter(known) },
      company: { ...rest, autopilots, course: typeof rest.course === 'string' ? (COURSE_16_TO_17[rest.course] ?? null) : null },
      research: isObject(w.research) ? { ...research, study, queues } : w.research,
      story: isObject(w.story) ? { ...story, call: typeof call.id === 'string' && RETIRED_CALLS.includes(call.id) ? null : story.call } : w.story,
      stats: isObject(w.stats) ? { ...obj(w.stats), income } : w.stats,
    },
  };
}

/**
 * 17 → 18, scripts (M105, DESIGN §28.3, decision SC1): a company gets its scripts as a new one would (Auto-repair
 * learned and on with the Runbook skill), the day's chore tally starting from its own counters. Self-healing, if
 * learned, becomes Auto-repair and Auto-service at level 1, on if it was on (they share its chores); its tech, its
 * research hours and items, and its switch go. In Autonomy every learned script runs whatever its switch says.
 */
function addScripts(payload: unknown): unknown {
  if (!isObject(payload) || !isObject(payload.world)) return payload;
  const w = payload.world;
  const progress = obj(w.progress);
  const oldExp = obj(progress.exp);
  const exp = {} as Record<ExpId, number>;
  for (const id of EXP_IDS) exp[id] = num(oldExp[id]);
  const automation = freshAutomation(exp, num(obj(obj(payload.profile).perks).autoMaint) > 0);
  const { autopilots, ...company } = obj(w.company);
  if (list(progress.tech).includes(SELF_HEALING)) {
    const on = obj(autopilots)[SELF_HEALING] === true;
    for (const id of ['autoRepair', 'autoService'] as const) {
      const was = automation.scripts[id];
      automation.scripts[id] = { ...was, level: Math.max(1, was.level), on: on || was.on, nextAt: num(w.tick) };
    }
  }
  const drop = (ids: unknown): unknown[] => list(ids).filter((id) => id !== SELF_HEALING);
  const research = obj(w.research);
  const oldStudy = obj(research.study);
  const study: Obj = {};
  for (const id of STUDY_IDS) study[id] = num(oldStudy[id]);
  const queues: Obj = {};
  for (const [q, ids] of Object.entries(obj(research.queues))) queues[q] = list(ids).filter((id) => STUDY_IDS.includes(id as never));
  return {
    ...payload,
    world: {
      ...w,
      company: isObject(w.company) ? company : w.company,
      progress: isObject(w.progress) ? { ...progress, tech: drop(progress.tech), patents: drop(progress.patents) } : w.progress,
      research: isObject(w.research) ? { ...research, study, queues } : w.research,
      automation,
    },
  };
}

/** Keyed by the schema a migration reads: migrations[13] turns a schema-13 payload into schema 14. */
export const MIGRATIONS: Record<number, Migration> = { 13: addResearch, 14: addTuneUps, 15: addProjects, 16: retireStudio, 17: addScripts };

/** Runs the chain from `from` to `to`. Throws when a step is missing (a build bug, not a bad save). */
export function migrate(payload: unknown, from: number, to: number = SCHEMA, table: Record<number, Migration> = MIGRATIONS): unknown {
  let at = payload;
  for (let n = from; n < to; n++) {
    const step = table[n];
    if (!step) throw new Error(`no migration from schema ${n}`);
    at = step(at);
  }
  return at;
}
