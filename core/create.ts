// New profiles and new companies (rebuild step 2.1). newWorld draws in the legacy order: the event timer, then
// the guaranteed first offer and two generated ones. V22 (DESIGN §28.2.2): then your friend's MMO, the anchor
// client, takes the next id, signed and waiting for a host.
import {
  BALANCE, CHORE_IDS, EXP_IDS, NAMES, PERK_IDS, SCRIPT_IDS, STUDY_IDS, TECH_IDS, TUTORIAL_STEPS, UPGRADE_IDS,
  type ChoreId, type EraId, type ExpId, type LocationId, type ScriptId, type TechId,
} from '../content/index';
import { ambientOf, computeMods, eraDef } from './derived/mods';
import { bySeed } from './names';
import { firstOffer, generateOffer } from './ops/offers';
import { createRng, rngInt } from './rng';
import { anchorContract } from './queries/contracts';
import type { Automation, Game, Profile, Research, ScriptState, World } from './types/index';
import type { RngState } from './rng';

const B = BALANCE;
/** The Head Start perk founds a company in the Garage. */
const HEAD_START_ERA: EraId = 2;

function zeroes<K extends string>(keys: readonly K[]): Record<K, number> {
  const out = {} as Record<K, number>;
  for (const k of keys) out[k] = 0;
  return out;
}

/** A stream of its own for a subsystem: the company seed mixed with the subsystem's salt. */
const stream = (seed: number, salt: number) => createRng((seed ^ salt) >>> 0);

/** Research's own stream (M94): the candidates on the board are drawn from it and nothing else. */
export function staffStream(seed: number): RngState {
  return stream(seed, B.research.rngSalt);
}

/** Research as a company starts it (DESIGN §27.8.2): you on the Hardware queue, no staff, every queue idle. */
export function freshResearch(): Research {
  return {
    you: 'hardware',
    staff: [],
    candidates: [],
    refreshAt: 0,
    queues: { hardware: [], operations: [], finance: [] },
    study: zeroes(STUDY_IDS),
    finance: [],
    boostTicks: 0,
    boostReadyAt: 0,
  };
}

/**
 * Scripts as a company starts them (V22, DESIGN §28.3): none learned, and today's tally counting from `exp` as it is.
 * The Runbook perk founds a company with Auto-repair learned and running, as the Maintenance Crew ran (decision SC1).
 */
export function freshAutomation(exp: Readonly<Record<ExpId, number>>, runbook = false): Automation {
  const scripts = {} as Record<ScriptId, ScriptState>;
  for (const id of SCRIPT_IDS) scripts[id] = { level: 0, on: false, nextAt: 0, jobs: 0 };
  if (runbook) scripts.autoRepair = { level: 1, on: true, nextAt: 0, jobs: 0 };
  const start = {} as Record<ChoreId, number>;
  for (const id of CHORE_IDS) start[id] = exp[id];
  return { scripts, day: { start, byScript: zeroes(SCRIPT_IDS) }, last: null, lightsOutAt: null };
}

export function newProfile(): Profile {
  return {
    runs: 1,
    founderPoints: 0,
    perks: zeroes(PERK_IDS),
    totalLifetime: 0,
    fastest1MTicks: null,
    wonEver: false,
    achievements: [],
    serviced: 0,
    locations: [],
    // A brand-new profile starts the tutorial.
    onboarding: { tutorialStep: TUTORIAL_STEPS[0], briefingsSeen: [] },
  };
}

/** Kit techs granted by reaching `era` (and every era before it). */
export function kitUpTo(era: EraId): TechId[] {
  return TECH_IDS.filter((id) => B.tech[id].exp === 'kit' && B.tech[id].era <= era);
}

export interface NewWorldOptions {
  seed: number;
  location?: LocationId;
  /** Tech the Patents perk carries over from the last company (decision TE3). */
  patents?: readonly TechId[];
}

/**
 * A new company for this profile. Start-of-run perks apply here (Seed Funding, Brand Recognition,
 * Prefab Datacenter, Power Grid Deal, Head Start), the room starts at the location's ambient, the
 * starting era's kit is learned, and your friend's MMO is signed, waiting for you to host it.
 * Records the location on the profile.
 */
export function newWorld(profile: Profile, opts: NewWorldOptions): World {
  const { seed } = opts;
  const location = opts.location ?? 'hometown';
  const patents = opts.patents ?? [];
  const pk = profile.perks;
  const era: EraId = pk.headStart > 0 ? HEAD_START_ERA : 1;
  const def = eraDef(era);
  const cols = def.cols + B.perks.prefab.perLevel * pk.prefab;
  const main = createRng(seed);
  const exp = zeroes(EXP_IDS);

  const w: World = {
    seed,
    tick: 0,
    speed: 0, // spec §3: start paused
    status: 'running',
    rng: { main, ddos: stream(seed, B.ddos.rngSalt), wear: stream(seed, B.wear.rngSalt), story: stream(seed, B.story.rngSalt), staff: staffStream(seed) },
    location,
    era,
    cash: B.start.cash + B.perks.seed.perLevel * pk.seed,
    lifetimeEarnings: 0,
    reputation: Math.min(B.contracts.repMax, B.start.reputation + B.perks.brand.perLevel * pk.brand),
    negativeCashTicks: 0,
    room: { cols, rows: def.rows, expansions: 0, temps: new Array<number>(cols * def.rows).fill(ambientOf({ location })) },
    entities: {},
    cables: {},
    nextId: 1,
    power: { draw: 0, capacity: def.mainsW + B.perks.grid.perLevel * pk.grid, overloaded: false, fuseTicks: 0 },
    contracts: { offers: [], refreshAt: B.contracts.refreshEvery, active: [], completed: 0, day: { allServed: true, hadContract: false } },
    ddos: { nextAt: 0, incoming: null, active: null, attacks: 0, repelled: 0 },
    energy: { stored: 0, last: { gridW: 0, solarW: 0, batteryW: 0, priceMult: 1, bill: 0 }, saved: 0 },
    wear: { failures: 0 },
    bank: { loan: null, repaid: 0 },
    progress: {
      // Patents: usable at once if its era is already here, else on arrival.
      tech: [...new Set([...kitUpTo(era), ...patents.filter((id) => B.tech[id].era <= era)])],
      patents: patents.filter((id) => B.tech[id].era > era),
      exp,
      upgrades: zeroes(UPGRADE_IDS),
    },
    company: { firstPlayer: '', course: null, courseSetAt: 0 },
    sites: [],
    research: freshResearch(),
    automation: freshAutomation(exp, pk.autoMaint > 0),
    infra: { built: [], building: null },
    story: { moments: [], call: null, answers: {}, nextCallAt: 0 },
    // spec §8: the 48–96 tick timer starts at Day 3 (decision E3). The first draw of the main stream.
    events: { nextAt: B.events.timerStartsAt + rngInt(main, B.events.gapMin, B.events.gapMax), active: [] },
    stats: { incomeHistory: [], uptimeHistory: [], income: { contracts: 0 } },
    win: { reached: false, keepPlaying: false },
    // "Never fired": far enough back that the first notice is not throttled.
    throttle: { overload: -B.power.overloadToastEvery, heat: -B.heat.toastEvery, wear: -B.wear.toastEvery },
    debug: { unlockAll: false },
    rev: { topology: 0, layout: 0, mods: 0 },
  };
  // spec §7: the first offer is guaranteed; the other two are generated (decision C3).
  const m = computeMods({ world: w, profile });
  w.contracts.offers = [firstOffer(w), generateOffer(w, m), generateOffer(w, m)];

  // Your friend's MMO: the first client, signed and waiting for a host (V22, DESIGN §28.2.2).
  w.contracts.active.push(anchorContract(w, w.nextId++, bySeed(NAMES.MMO_TITLES, seed, NAMES.SEED_PICK.mmoTitle)));
  w.company.firstPlayer = bySeed(NAMES.FIRST_PLAYERS, seed, NAMES.SEED_PICK.firstPlayer);

  if (!profile.locations.includes(location)) profile.locations.push(location);
  return w;
}

/** A game on a fresh or given profile. The profile is used as is, not copied. */
export function createGame(seed: number, profile: Profile = newProfile(), opts: Omit<NewWorldOptions, 'seed'> = {}): Game {
  return { world: newWorld(profile, { ...opts, seed }), profile };
}
