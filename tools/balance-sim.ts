// Headless balance simulator (spec §13, DESIGN §10, §13.10). A simple bot plays each seed and we
// report when it reaches the pacing milestones. v0.2: it buys licences and upgrades, and with
// --runs N it sells the company at --rebirthAt, buys perks and founds the next one. v0.3 (M20): it
// defends against DDoS, expands racks when the room is full, and runs one job rack at a time.
// Usage: npm run sim [-- --seeds 20 --days 2000 --runs 3 --rebirthAt 300000]
// Imports only the pure core: no DOM, no randomness outside the seeded RNG.
import { defenceOf, filteredStrength, publicCompute } from '../src/sim/ddos';
import {
  acceptOffer,
  addServer,
  buyLicence,
  buyPerk,
  buyPerkError,
  buyUpgrade,
  buyUpgradeError,
  expandRack,
  expandRackError,
  expandRoom,
  foundCompany,
  salePoints,
  placeEntity,
  repairCost,
  repairServer,
  sellCompany,
  sellEntity,
  takeLoan,
  takeLoanError,
  serviceRack,
  serviceRackCost,
  setRackJob,
  setRackJobError,
  setRackBuild,
  partOpen,
  type ActionResult,
} from '../src/actions';
import { BALANCE } from '../src/balance';
import { contractSlots } from '../src/sim/contracts';
import { goalsMet, tierGoals } from '../src/sim/progression';
import { perkParent, perkReachable } from '../src/sim/skilltree';
import { hostingCap } from '../src/sim/workloads';
import { mods, placedStats, priceOf, serverStats, upgradePrice } from '../src/sim/modifiers';
import { availability, buyLicenceError } from '../src/sim/progression';
import { capacityOf, drawOf } from '../src/sim/power';
import { tick } from '../src/sim/tick';
import {
  createInitialState,
  DEFAULT_BUILD,
  entityAt,
  hasUps,
  rackJob,
  type AccelId,
  type CpuId,
  type MemId,
  type PartSlot,
  type PsuId,
  type ServerBuild,
  UPGRADE_IDS,
  type EntityKind,
  type GameState,
  type Job,
  type LicenceId,
  type LocationId,
  LOCATION_IDS,
  type PerkId,
  type ServerKind,
} from '../src/state';

declare const process: { argv: string[] };

const B = BALANCE;
const RESERVE = 300; // cash the bot keeps for running costs
const HOT = B.heat.warn; // §13: add cooling whenever a rack tile goes over 35°C
const LICENCE_PRIORITY: LicenceId[] = ['pro', 'firewall', 'crac', 'ups', 'battery', 'substation', 'blade', 'chiller']; // DESIGN §13.10, §15.2, §22.7
/** v0.8 (DESIGN §22.7): add a Battery Bank while peak draw covers one more battery's rate, with this many times its price spare. */
const BATTERY_HEADROOM = 4;
/** The kit waits for this tier: bought at Tier 2 it took cash from growth when cash is tightest (B11). */
const ENERGY_FROM_TIER = 3;
/** Keep Firewalls covering this share of public compute, or the announced attack if bigger (DESIGN §15.2). */
const DEFEND_SHARE = 0.8;
const UPGRADE_HEADROOM = 3; // buy the cheapest open upgrade once cash − reserve ≥ 3 × its price (M20's 1.5 chased a share diluted by post-$1M income)
/** Job racks: build or fill one only with this many times its price spare, and keep job compute at most this share of contract compute. */
const JOB_HEADROOM = 3;
const JOB_SHARE = 1;
const SERVER_PREFERENCE: ServerKind[] = ['blade', 'pro', 'basic'];
/** Service a rack once its working servers average this wear, with SERVICE_HEADROOM × the cost spare (DESIGN §18.5). */
const SERVICE_AT = 0.5;
const SERVICE_HEADROOM = 2;
const JOB_IDS_BOT: Job[] = ['mining', 'hosting', 'science', 'training', 'trading'];
/** Founder Skill Tree buying order (B4, DESIGN §17.4); a node's missing parents are bought on the way. */
const PERK_PRIORITY: PerkId[] = [
  'investors', 'fastTrack', 'ventureFund', 'office', 'autoMaint', 'hardened', 'seed', 'grid', 'greenEnergy', 'brand',
  'bulkDeals', 'slaGrace', 'siliconPartners', 'prefab', 'coolingResearch', 'insurance', 'goldenParachute', 'patents', 'headStart',
];

export interface Run {
  seed: number;
  /** 1 for the first company of the profile. */
  run: number;
  /** Tick each tier was reached, index 0 = Tier 2. */
  tierAt: number[];
  licenceAt: Partial<Record<LicenceId, number>>;
  firstServed?: number;
  firstFan?: number;
  firstPdu?: number;
  at25k?: number;
  at1M?: number;
  bankruptAt?: number;
  /** Tick the company was sold, and the ◆ it earned. */
  soldAt?: number;
  points: number;
  electricity: number;
  gross: number;
  upgradeSpend: number;
  /** Electricity, gross and upgrade spend up to $1M lifetime: the shares the targets mean (DESIGN §13.10). */
  at1MShares?: { electricity: number; upgrades: number; service: number; wornFailures: number; meanWear: number };
  /** v0.6 servicing spend and worn-out failures over the run (DESIGN §18.5). */
  serviceSpend: number;
  wornFailures: number;
  /** v0.7 loans taken. */
  loans: number;
  /** v0.8 $ saved by solar and batteries (to $1M and the whole run), and batteries owned at the end (DESIGN §22.7). */
  energySavedAt1M?: number;
  electricityAt1M?: number;
  energySaved: number;
  batteries: number;
  solarLevel: number;
  /** Income from rack jobs other than contracts, in total and by job. */
  jobGross: number;
  jobBy: Partial<Record<Job, number>>;
  /** Tick of the first rack expansion, and DDoS attacks seen / repelled (DESIGN §15.5 M20). */
  firstRackExpand?: number;
  ddosAttacks: number;
  ddosRepelled: number;
  payPerCompute: number[];
  endLifetime: number;
}

export interface BotOptions {
  days: number;
  /** Companies to play in a row; 1 = never sell. */
  runs: number;
  /** Sell once run lifetime reaches this (and the tier allows it). */
  rebirthAt: number;
  /** v0.7: where every company is founded (DESIGN §19.1). */
  location?: LocationId;
  /** v0.7: borrow from the bank when the instalments look affordable (DESIGN §19.3). */
  loans?: boolean;
  /** v0.8: never buy Battery Banks or Rooftop Solar, to measure the tariff alone (DESIGN §22.7). */
  noEnergy?: boolean;
}

function strArg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
}

/** Compute the bot has bought on racks doing `job` (servers that work or will come back), with upgrades. */
function installedCompute(s: GameState, job: Job = 'contracts'): number {
  const m = mods(s);
  let total = 0;
  for (const e of s.entities) {
    if (!e.slots || rackJob(e) !== job) continue;
    for (const sv of e.slots) if (sv && sv.status !== 'failed') total += placedStats(s, sv.kind, e, m).compute;
  }
  return total;
}

/** Parts the bot fits to a new rack, best first per slot and job (DESIGN §17.4). */
const PART_PREF: Record<PartSlot, Partial<Record<Job, string[]>>> = {
  cpu: {
    contracts: ['manyCore', 'highClock'],
    shield: ['manyCore', 'highClock'],
    hosting: ['manyCore', 'highClock'],
    science: ['manyCore', 'highClock'],
    training: ['manyCore', 'highClock'],
    trading: ['highClock'],
  },
  mem: { hosting: ['highMem'], science: ['highMem'], training: ['highMem'] },
  accel: { mining: ['asic', 'gpu'], training: ['gpu'], science: ['gpu'] },
  psu: { contracts: ['titanium'], mining: ['titanium'], hosting: ['titanium'], science: ['titanium'], training: ['titanium'], trading: ['titanium'], shield: ['titanium'] },
};

function botBuild(s: GameState, job: Job): ServerBuild {
  const pick = (slot: PartSlot) => (PART_PREF[slot][job] ?? []).find((id) => partOpen(s, slot, id));
  return {
    cpu: (pick('cpu') ?? DEFAULT_BUILD.cpu) as CpuId,
    mem: (pick('mem') ?? DEFAULT_BUILD.mem) as MemId,
    accel: (pick('accel') ?? DEFAULT_BUILD.accel) as AccelId,
    psu: (pick('psu') ?? DEFAULT_BUILD.psu) as PsuId,
  };
}

/**
 * The job the bot puts spare compute into (DESIGN §15.6): Science when reputation is the only goal
 * between it and the next tier, else the best paying open job. It never runs a bot farm.
 */
function chooseJob(s: GameState): Job | null {
  const next = s.tier < 6 ? ((s.tier + 1) as 2 | 3 | 4 | 5 | 6) : null;
  if (next && !goalsMet(s, next)) {
    const unmet = tierGoals(s, next).filter((g) => !g.met).map((g) => g.kind);
    if (unmet.length === 1 && unmet[0] === 'rep' && !setRackJobErrorFor(s, 'science')) return 'science';
  }
  if (hasUps(s) && !setRackJobErrorFor(s, 'trading')) return 'trading';
  if (!setRackJobErrorFor(s, 'training')) return 'training';
  if (!setRackJobErrorFor(s, 'hosting') && s.hosting.users < 0.9 * hostingCap(s)) return 'hosting';
  if (!setRackJobErrorFor(s, 'mining')) return 'mining';
  return null;
}

/** Whether a rack could take `job` (tier, UPS), ignoring which rack. */
function setRackJobErrorFor(s: GameState, job: Job): string | null {
  const rack = s.entities.find((e) => e.slots && rackJob(e) !== job);
  return rack ? setRackJobError(s, rack.id, job) : 'no rack';
}

/** Mean wear of every installed server. */
function meanWear(s: GameState): number {
  const all = s.entities.flatMap((e) => (e.slots ?? []).filter((x) => x !== null));
  return all.length ? all.reduce((a, x) => a + (x?.wear ?? 0), 0) / all.length : 0;
}

function demand(s: GameState): number {
  return s.contracts.reduce((a, c) => a + c.compute, 0);
}

/** Layout: columns with x % 3 === 1 are kept for cooling, the rest for racks and power. */
const coolingColumn = (x: number) => x % 3 === 1;

function freeTile(s: GameState, want: 'rack' | 'cooling'): { x: number; y: number } | null {
  for (let x = 0; x < s.roomCols; x++) {
    if (coolingColumn(x) !== (want === 'cooling')) continue;
    for (let y = 0; y < s.roomRows; y++) if (!entityAt(s, x, y)) return { x, y };
  }
  return null;
}

/** Plays one company until it's sold, goes bankrupt or runs out of days. Returns the final state. */
function playCompany(start: GameState, seed: number, runNo: number, opts: BotOptions, sell: boolean): { run: Run; state: GameState } {
  let s = start;
  const run: Run = { seed, run: runNo, tierAt: [], licenceAt: {}, points: 0, electricity: 0, gross: 0, upgradeSpend: 0, jobGross: 0, jobBy: {}, serviceSpend: 0, wornFailures: 0, loans: 0, energySaved: 0, batteries: 0, solarLevel: 0, ddosAttacks: 0, ddosRepelled: 0, payPerCompute: [], endLifetime: 0 };
  const apply = (r: ActionResult): boolean => {
    if (r.ok) s = r.state;
    return r.ok;
  };
  const afford = (cost: number) => s.cash - RESERVE >= cost;
  const place = (kind: EntityKind, want: 'rack' | 'cooling'): boolean => {
    if (!afford(priceOf(s, kind))) return false;
    let tile = freeTile(s, want);
    if (!tile && apply(expandRoom(s))) tile = freeTile(s, want);
    if (!tile) return false;
    const ok = apply(placeEntity(s, kind, tile.x, tile.y));
    if (ok && kind === 'fanWall') run.firstFan ??= s.tick;
    if (ok && kind === 'pdu') run.firstPdu ??= s.tick;
    return ok;
  };
  /** Makes sure `watts` more fits: a Substation when licensed and affordable, else a PDU. */
  /** A rack with a free slot doing `job`: an existing one, a grown one when the room is full, or a new one. */
  const rackFor = (job: Job): GameState['entities'][number] | undefined => {
    const free = s.entities.find((e) => e.slots?.includes(null) && rackJob(e) === job);
    if (free) return free;
    if (!freeTile(s, 'rack')) {
      // Out of floor: growing a rack of this job is cheaper per slot than more room (DESIGN §14.1).
      const grow = s.entities.find((e) => e.slots && rackJob(e) === job && !expandRackError(s, e.id));
      if (grow && apply(expandRack(s, grow.id))) {
        run.firstRackExpand ??= s.tick;
        return s.entities.find((e) => e.id === grow.id);
      }
    }
    if (!place('rack', 'rack')) return undefined;
    const rack = s.entities[s.entities.length - 1];
    if (rack && job !== 'contracts' && !apply(setRackJob(s, rack.id, job))) return undefined;
    // An empty rack refits for free: give it the parts its job wants (DESIGN §17.4).
    if (rack) apply(setRackBuild(s, rack.id, botBuild(s, job)));
    return s.entities.find((e) => e.id === rack?.id);
  };
  const ensurePower = (watts: number): boolean => {
    if (drawOf(s) + watts <= capacityOf(s)) return true;
    if (availability(s, 'substation').ok && afford(priceOf(s, 'substation')) && place('substation', 'rack')) return true;
    return place('pdu', 'rack');
  };

  const total = opts.days * B.time.ticksPerDay;
  for (let t = 0; t < total; t++) {
    // 0a. Sell the company (DESIGN §13.10).
    if (sell && s.lifetimeEarnings >= opts.rebirthAt && apply(sellCompany(s))) {
      run.soldAt = s.tick;
      run.points = salePoints(s);
      break;
    }

    // 0a2. Bank (DESIGN §19.3): with --loans, borrow whenever the bank will lend (BK2 repays from
    // earnings, so the only risk is cash flow).
    if (opts.loans && !takeLoanError(s) && apply(takeLoan(s))) run.loans += 1;

    // 0b. Licences, then one UPS once licensed.
    for (const id of LICENCE_PRIORITY) {
      if ((opts.noEnergy || s.tier < ENERGY_FROM_TIER) && id === 'battery') continue;
      const cost = B.progression.licences[id].cost;
      if (!buyLicenceError(s, id) && afford(cost) && apply(buyLicence(s, id))) run.licenceAt[id] ??= s.tick;
    }
    if (availability(s, 'ups').ok && !s.entities.some((e) => e.kind === 'ups') && ensurePower(B.entities.ups.watts)) place('ups', 'rack');

    // 0b2. DDoS defence: Firewalls until they cover most of the public compute or the announced attack.
    if (availability(s, 'firewall').ok) {
      for (let guard = 0; guard < 10; guard++) {
        const m = mods(s);
        const incoming = s.ddos.incoming ? filteredStrength(s.ddos.incoming.strength, m) : 0;
        if (defenceOf(s, m) >= Math.max(incoming, DEFEND_SHARE * publicCompute(s, m))) break;
        if (!ensurePower(B.entities.firewall.watts) || !place('firewall', 'rack')) break;
      }
    }

    // 0c. Upgrades: the cheapest open one while cash covers it three times over.
    for (let guard = 0; guard < UPGRADE_IDS.length; guard++) {
      const open = UPGRADE_IDS.filter((id) => !buyUpgradeError(s, id) && !((opts.noEnergy || s.tier < ENERGY_FROM_TIER) && id === 'solar')).sort((a, b) => upgradePrice(s, a) - upgradePrice(s, b))[0];
      if (!open) break;
      const price = upgradePrice(s, open);
      if (!afford(UPGRADE_HEADROOM * price) || !apply(buyUpgrade(s, open))) break;
      run.upgradeSpend += price;
    }

    // 0c2. Battery Banks (DESIGN §22.7): one more while the room's draw would keep it busy at peak, with
    // spare capacity added so it can charge at night.
    if (!opts.noEnergy && s.tier >= ENERGY_FROM_TIER && availability(s, 'battery').ok) {
      const owned = s.entities.filter((e) => e.kind === 'battery').length;
      const rateW = B.energy.battery.rateW;
      if (drawOf(s) >= (owned + 1) * rateW && afford(BATTERY_HEADROOM * priceOf(s, 'battery')) && ensurePower(rateW)) place('battery', 'rack');
    }

    // 0d. Service racks whose working servers average SERVICE_AT wear, with cash for it twice over.
    for (const e of s.entities) {
      const working = (e.slots ?? []).filter((x) => x !== null && x.status !== 'failed' && x.status !== 'repairing');
      if (!working.length || working.reduce((a, x) => a + (x?.wear ?? 0), 0) / working.length < SERVICE_AT) continue;
      const cost = serviceRackCost(s, e.id);
      if (afford(SERVICE_HEADROOM * cost) && apply(serviceRack(s, e.id))) run.serviceSpend += cost;
    }

    // 1. Repair failed servers.
    for (const e of s.entities) {
      e.slots?.forEach((sv, i) => {
        if (sv?.status === 'failed' && afford(repairCost(s, sv.kind))) apply(repairServer(s, e.id, i));
      });
    }

    // 2. Accept the most profitable offer it can serve with spare compute plus what it can afford now.
    if (s.contracts.length < contractSlots(s)) {
      const spare = installedCompute(s) - demand(s);
      const perServer = priceOf(s, 'basic') + priceOf(s, 'rack') / B.entities.rack.slots;
      const buyable = Math.floor(Math.max(0, s.cash - RESERVE) / perServer) * serverStats(s, 'basic').compute;
      const best = [...s.offers]
        .filter((o) => o.compute <= spare + buyable)
        .sort((a, b) => b.payPerTick * b.duration - a.payPerTick * a.duration)[0];
      if (best && apply(acceptOffer(s, best.id))) run.payPerCompute.push(best.payPerTick / best.compute);
    }

    // 3. Buy servers until installed compute covers demand: the best kind it can afford twice over.
    for (let guard = 0; guard < 20 && installedCompute(s) < demand(s); guard++) {
      const kind = SERVER_PREFERENCE.find((k) => availability(s, k).ok && (k === 'basic' || afford(2 * priceOf(s, k)))) ?? 'basic';
      if (!afford(priceOf(s, kind))) break;
      if (!ensurePower(serverStats(s, kind).watts)) break;
      const rack = rackFor('contracts');
      if (!rack || !apply(addServer(s, rack.id, kind))) break;
    }

    // 3b. Rack jobs (DESIGN §15.6): with contract demand covered and spare cash, add one server at a
    // time to the chosen job, keeping job compute at most JOB_SHARE of contract compute.
    const job = installedCompute(s) >= demand(s) ? chooseJob(s) : null;
    if (job) {
      const jobTotal = JOB_IDS_BOT.reduce((a, j) => a + installedCompute(s, j), 0);
      const kind = SERVER_PREFERENCE.find((k) => availability(s, k).ok) ?? 'basic';
      const unit = priceOf(s, kind) + priceOf(s, 'rack') / B.entities.rack.slots;
      if (jobTotal < JOB_SHARE * installedCompute(s) && afford(JOB_HEADROOM * unit) && ensurePower(serverStats(s, kind).watts)) {
        const rack = rackFor(job);
        if (rack) apply(addServer(s, rack.id, kind));
      }
    }

    // 4. Cool any rack tile over 35°C: a fan wall in a neighbouring cooling column, else swap the
    // nearest fan wall for a CRAC (a Chiller once licensed, from Tier 5).
    const hot = s.entities.find((e) => e.slots && s.temps[e.y * s.roomCols + e.x]! > HOT);
    if (hot) {
      const spots: { x: number; y: number }[] = [];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = hot.x + dx;
          const y = hot.y + dy;
          if (x >= 0 && y >= 0 && x < s.roomCols && y < s.roomRows && coolingColumn(x) && !entityAt(s, x, y)) spots.push({ x, y });
        }
      const spot = spots[0];
      const big: EntityKind = availability(s, 'chiller').ok ? 'chiller' : 'crac';
      if (spot && afford(priceOf(s, 'fanWall')) && ensurePower(B.entities.fanWall.watts)) {
        if (apply(placeEntity(s, 'fanWall', spot.x, spot.y))) run.firstFan ??= s.tick;
      } else if (!spot && availability(s, big).ok && ensurePower(B.entities[big].watts)) {
        const small = s.entities.find(
          (e) => (e.kind === 'fanWall' || (big === 'chiller' && e.kind === 'crac')) && Math.abs(e.x - hot.x) <= 1 && Math.abs(e.y - hot.y) <= 1,
        );
        if (small && afford(priceOf(s, big))) {
          const before = s;
          if (!apply(sellEntity(s, small.id)) || !apply(placeEntity(s, big, small.x, small.y))) s = before;
        }
      }
    }

    // Play.
    if (s.speed === 0) s = { ...s, speed: 1 };
    const before = s;
    s = tick(s).state;
    run.gross += s.lifetimeEarnings - before.lifetimeEarnings;
    for (const j of JOB_IDS_BOT) {
      run.jobGross += s.jobIncome[j];
      if (s.jobIncome[j]) run.jobBy[j] = (run.jobBy[j] ?? 0) + s.jobIncome[j];
    }
    if (s.tier > before.tier) run.tierAt.push(s.tick);
    run.electricity += s.energy.lastBill; // v0.8: the real bill after the tariff and batteries (DESIGN §22)
    if (run.firstServed === undefined && s.lifetimeEarnings > 0) run.firstServed = s.tick;
    if (run.at25k === undefined && s.lifetimeEarnings >= 25_000) run.at25k = s.tick;
    if (run.at1M === undefined && s.lifetimeEarnings >= B.economy.winLifetime) {
      run.at1M = s.tick;
      run.energySavedAt1M = s.energy.saved;
      run.electricityAt1M = run.electricity;
      run.at1MShares = {
        electricity: run.electricity / Math.max(1, run.gross),
        upgrades: run.upgradeSpend / Math.max(1, run.gross),
        service: run.serviceSpend / Math.max(1, run.gross),
        wornFailures: s.wear.failures,
        meanWear: meanWear(s),
      };
      s = { ...s, flags: { ...s.flags, keepPlaying: true } };
    }
    if (s.flags.gameOver) {
      run.bankruptAt = s.tick;
      break;
    }
  }
  run.endLifetime = s.lifetimeEarnings;
  run.energySaved = s.energy.saved;
  run.batteries = s.entities.filter((e) => e.kind === 'battery').length;
  run.solarLevel = s.upgrades.solar;
  run.wornFailures = s.wear.failures;
  run.ddosAttacks = s.ddos.attacks;
  run.ddosRepelled = s.ddos.repelled;
  return { run, state: s };
}

/**
 * Between companies: buy the first affordable perk in priority order until the ◆ run out. Pay and
 * goal perks first, as a person would; "cheapest first" spent everything on small start bonuses.
 */
function spendPoints(s: GameState): GameState {
  /** The node to buy for `id` now: itself, or the nearest missing ancestor. */
  const step = (id: PerkId): PerkId => {
    const parent = perkParent(id);
    return parent && !perkReachable(s, id) ? step(parent) : id;
  };
  for (;;) {
    const next = PERK_PRIORITY.map(step).find((id) => !buyPerkError(s, id));
    if (!next) return s;
    const r = buyPerk(s, next);
    if (!r.ok) return s;
    s = r.state;
  }
}

/** Plays up to opts.runs companies on one profile. Deterministic per seed. */
export function runProfile(seed: number, opts: BotOptions): Run[] {
  const runs: Run[] = [];
  let s = createInitialState(seed, undefined, [], opts.location ?? 'hometown');
  for (let i = 1; i <= opts.runs; i++) {
    const last = i === opts.runs;
    const { run, state } = playCompany(s, seed, i, opts, !last);
    runs.push(run);
    if (last || run.soldAt === undefined) break;
    const next = foundCompany(spendPoints(state), opts.location ?? 'hometown');
    if (!next.ok) break;
    s = next.state;
  }
  return runs;
}

/** One company, never sold (v0.1 bot behaviour plus licences and upgrades). */
export function runSeed(seed: number, days: number): Run {
  const first = runProfile(seed, { days, runs: 1, rebirthAt: Infinity })[0];
  if (!first) throw new Error('no run');
  return first;
}

// ---- Report ----

const fmt = {
  min: (t?: number) => (t === undefined ? '—' : `${(t / 60).toFixed(1)}m`),
  day: (t?: number) => (t === undefined ? '—' : `D${(t / B.time.ticksPerDay + 1).toFixed(1)}`),
  hr: (t?: number) => (t === undefined ? '—' : `${(t / 3600).toFixed(2)}h`),
};

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function main(): void {
  const seeds = arg('seeds', 20);
  const loc = strArg('location', 'hometown') as LocationId;
  if (!LOCATION_IDS.includes(loc)) throw new Error(`Unknown --location ${loc}`);
  const opts: BotOptions = { days: arg('days', 2000), runs: arg('runs', 1), rebirthAt: arg('rebirthAt', 300_000), location: loc, loans: process.argv.includes('--loans'), noEnergy: process.argv.includes('--noEnergy') };
  const started = performance.now();
  const profiles: Run[][] = [];
  console.log(`Balance sim: ${seeds} seeds × ${opts.days} days × up to ${opts.runs} run(s), sell at ${opts.rebirthAt.toLocaleString('en-US')}, ${opts.location}${opts.loans ? ', takes loans' : ''}${opts.noEnergy ? ', no batteries or solar' : ''} (1 tick = 1s at 1×)\n`);
  console.log('seed run  served  fan    pdu    $25k    $1M     elec%  upg%   payback  tiers 2–6 (min)            ◆    result');
  for (let seed = 1; seed <= seeds; seed++) {
    const runs = runProfile(seed, opts);
    profiles.push(runs);
    for (const r of runs) {
      const avgRate = r.payPerCompute.length ? r.payPerCompute.reduce((a, b) => a + b, 0) / r.payPerCompute.length : 0;
      const net = avgRate * B.servers.basic.compute - B.servers.basic.watts * B.power.electricityPerW;
      const payback = net > 0 ? Math.round(B.servers.basic.cost / net) : NaN;
      const result =
        r.bankruptAt !== undefined
          ? `BANKRUPT ${fmt.day(r.bankruptAt)}`
          : r.soldAt !== undefined
            ? `sold at ${fmt.min(r.soldAt)}`
            : `ok ($${Math.round(r.endLifetime).toLocaleString('en-US')})`;
      console.log(
        [
          String(seed).padEnd(5),
          String(r.run).padEnd(4),
          fmt.min(r.firstServed).padEnd(7),
          fmt.day(r.firstFan).padEnd(6),
          fmt.day(r.firstPdu).padEnd(6),
          fmt.min(r.at25k).padEnd(7),
          fmt.hr(r.at1M).padEnd(7),
          `${((100 * r.electricity) / Math.max(1, r.gross)).toFixed(1)}%`.padEnd(6),
          `${((100 * r.upgradeSpend) / Math.max(1, r.gross)).toFixed(1)}%`.padEnd(6),
          String(payback).padEnd(8),
          r.tierAt.map((t) => (t / 60).toFixed(0)).join(' / ').padEnd(26),
          String(r.points).padEnd(4),
          result,
        ].join(' '),
      );
    }
  }

  const firsts = profiles.map((p) => p[0]).filter((r): r is Run => r !== undefined);
  const pick = (rs: Run[], f: (r: Run) => number | undefined) => rs.map(f).filter((x): x is number => x !== undefined);
  console.log('\nRun 1 medians vs targets (spec §13, DESIGN §13.10; the bot plays ~1.3–1.5× faster than a person)');
  console.log(`  first contract served  ${fmt.min(median(pick(firsts, (r) => r.firstServed)))}   (target < 1m)`);
  console.log(`  first fan wall         ${fmt.day(median(pick(firsts, (r) => r.firstFan)))}   (target D2–3)`);
  console.log(`  first PDU              ${fmt.day(median(pick(firsts, (r) => r.firstPdu)))}   (target D4–6)`);
  const targets = ['~5m', '20–30m', '~60m', '~2h', '~3h'];
  for (let i = 0; i < B.progression.tiers.length - 1; i++) {
    const at = pick(firsts, (r) => r.tierAt[i]);
    console.log(`  Tier ${i + 2}                 ${fmt.min(median(at))}   (target ${targets[i] ?? '—'})  reached by ${at.length}/${firsts.length}`);
  }
  for (const id of LICENCE_PRIORITY) console.log(`  licence ${id.padEnd(11)}    ${fmt.min(median(pick(firsts, (r) => r.licenceAt[id])))}`);
  console.log(`  $1M lifetime           ${fmt.hr(median(pick(firsts, (r) => r.at1M)))}   (target 3–4h)  reached by ${pick(firsts, (r) => r.at1M).length}/${firsts.length}`);
  const toM = firsts.filter((r) => r.at1MShares);
  console.log(`  electricity share      ${median(toM.map((r) => 100 * (r.at1MShares?.electricity ?? 0)))?.toFixed(1)}% to $1M, ${median(firsts.map((r) => (100 * r.electricity) / Math.max(1, r.gross)))?.toFixed(1)}% whole run   (target 10–20%)`);
  console.log(`  upgrade spend share    ${median(toM.map((r) => 100 * (r.at1MShares?.upgrades ?? 0)))?.toFixed(1)}% to $1M, ${median(firsts.map((r) => (100 * r.upgradeSpend) / Math.max(1, r.gross)))?.toFixed(1)}% whole run   (target 40–55% to $1M, B8)`);
  console.log(`  service spend share    ${median(toM.map((r) => 100 * (r.at1MShares?.service ?? 0)))?.toFixed(1)}% to $1M   (target 2–5%, B9)`);
  console.log(`  worn-out failures      ${median(toM.map((r) => r.at1MShares?.wornFailures ?? 0))} by $1M, ${median(firsts.map((r) => r.wornFailures))} whole run   (target: rare for a player who services)`);
  console.log(`  mean server wear       ${median(toM.map((r) => r.at1MShares?.meanWear ?? 0))?.toFixed(2)} at $1M`);
  console.log(`  rack-job income share  ${median(firsts.map((r) => (100 * r.jobGross) / Math.max(1, r.gross)))?.toFixed(1)}%   (DESIGN §15.6: a real part of income, contracts still lead)`);
  console.log(`    by job: ${JOB_IDS_BOT.map((j) => `${j} ${median(firsts.map((r) => (100 * (r.jobBy[j] ?? 0)) / Math.max(1, r.gross)))?.toFixed(1)}%`).join(' · ')}`);
  console.log(`  first rack expansion   ${fmt.min(median(pick(firsts, (r) => r.firstRackExpand)))}   (only when out of floor; with Blades the bot rarely is)  by ${pick(firsts, (r) => r.firstRackExpand).length}/${firsts.length}`);
  console.log(`  DDoS repelled          ${median(firsts.map((r) => (100 * r.ddosRepelled) / Math.max(1, r.ddosAttacks)))?.toFixed(0)}% of ${median(firsts.map((r) => r.ddosAttacks))} attacks`);
  const saved = toM.filter((r) => r.energySavedAt1M !== undefined);
  console.log(`  energy saved           ${median(saved.map((r) => (100 * (r.energySavedAt1M ?? 0)) / Math.max(1, (r.electricityAt1M ?? 0) + (r.energySavedAt1M ?? 0))))?.toFixed(1)}% of the bill to $1M, ${median(firsts.map((r) => (100 * r.energySaved) / Math.max(1, r.electricity + r.energySaved)))?.toFixed(1)}% whole run; ${median(firsts.map((r) => r.batteries))} batteries, solar level ${median(firsts.map((r) => r.solarLevel))} at the end   (target 15–30%, B11)`);
  if (opts.loans) console.log(`  loans taken            ${median(firsts.map((r) => r.loans))} per company`);
  console.log(`  bankruptcies           ${profiles.flat().filter((r) => r.bankruptAt !== undefined).length}/${profiles.flat().length} runs`);

  if (opts.runs > 1) {
    console.log('\nRebirth');
    const sold = firsts.filter((r) => r.soldAt !== undefined);
    console.log(`  ◆ from the first sale  ${median(sold.map((r) => r.points)) ?? '—'}   (target 6–10)  sold ${sold.length}/${firsts.length}`);
    for (let k = 2; k <= opts.runs; k++) {
      const pairs = profiles.map((p) => [p[k - 2], p[k - 1]] as const).filter(([a, b]) => a?.tierAt[2] !== undefined && b?.tierAt[2] !== undefined);
      const speedups = pairs.map(([a, b]) => 100 * (1 - b!.tierAt[2]! / a!.tierAt[2]!));
      console.log(`  run ${k} vs run ${k - 1}: Tier 4 ${median(speedups)?.toFixed(0) ?? '—'}% faster (target 30–40% for run 2), faster on ${speedups.filter((x) => x > 0).length}/${pairs.length} seeds`);
    }
  }
  console.log(`\n(${((performance.now() - started) / 1000).toFixed(1)}s)`);
}

if ((process.argv[1] ?? '').split('\\').join('/').endsWith('tools/balance-sim.ts')) main();
