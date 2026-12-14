// The balance bot on the rebuilt core (rebuild step 5.1, docs/ARCHITECTURE.md Part 3). It began as a statement-for-
// statement port of playCompany in tools/balance-sim.ts; since V22 (M104, DESIGN §28) it runs a hosting company, as
// a person would: it hosts your friend's MMO, takes the offers it can serve, grows the cluster each client runs on
// for its busiest hour, and moves a client when its cluster can't hold it. It reads the World and Derived, asks
// check() what would be accepted, and acts through apply(). Nothing is copied: the core mutates the game it owns, so
// every read goes through g.world after an action.
import {
  BALANCE,
  DEFAULT_BUILD,
  INFRA_IDS,
  SCRIPT_IDS,
  UPGRADE_IDS,
  perkParent,
  type EntityKind,
  type LocationId,
  type PartSlot,
  type PerkId,
  type ScriptId,
  type ServerBuild,
  type ServerKind,
  type StudyId,
} from '../../content/index';
import { apply, check, clusterOf, createGame, derive, effectiveEra, entityAt, snapshot, tick, type Cluster, type Command, type Contract, type Entity, type Game, type Offer } from '../../core/index';
import { automationFee, automationLevel, levelPrice, scriptDef, scriptLearned, scriptOn } from '../../core/queries/automation';
import { portsOf } from '../../core/derived/topology';
import { CALLS } from '../../core/systems/story';
import { holidayAt, nextHoliday } from '../../core/queries/calendar';
import { allPlaces, allocate, anchorCap, anchorOf, effectivePay, placeFits, placeOf, placeOverhead, servingOrder, slotsUsed, type Place } from '../../core/queries/contracts';
import { defenceOf, filteredStrength, publicCompute } from '../../core/queries/ddos';
import { eraGoals, goalsMet, nextEra } from '../../core/queries/goals';
import { capacityOf, drawOf, serverWatts } from '../../core/queries/power';
import { priceOf, repairCostOf, upgradePrice } from '../../core/queries/prices';
import { hasTech, techDef, techRatio } from '../../core/queries/progression';
import { payroll, signingFee, staffCap } from '../../core/queries/research';
import { moveCost, siteEra } from '../../core/queries/progressionActs';
import { fillPlan, fitsIn, serviceRackCost } from '../../core/queries/servers';
import { heatHeadroom } from '../../core/queries/heat';
import { edgeNeedMult, moduleCost, openLocations, siteCompute, siteCostPerHour, siteOpenCost, sitePue, siteServiceCost } from '../../core/queries/sites';
import { entityWatts, placedStats, serverStats } from '../../core/queries/stats';
import { availability, partOpen } from '../../core/queries/availability';
import { perkReachable, salePoints } from '../../core/queries/company';
import type { BotOptions, Run } from './types';

const B = BALANCE;
const RESERVE = 300; // cash the bot always keeps
/** v0.9 (B12): plus this many hours of its current electricity bill, so a big company can't run dry. */
const RESERVE_HOURS = 24;
/** Grow a cluster whose clients are not short yet only with this many times the next server's price spare. */
const GROW_HEADROOM = 1.5;
/** The bot saves for its next upgrade only while it costs at most this share of lifetime earnings. */
const SAVE_SHARE = 0.1;
const HOT = B.heat.warn; // §13: add cooling whenever a rack tile goes over 35°C
/** V22: cool up to this many hot racks an hour, hottest first (a client economy grows faster than one cooler an hour). */
const COOL_PER_TICK = 3;
/** v0.8 (DESIGN §22.7): add a Battery Bank while peak draw covers one more battery's rate, with this many times its price spare. */
const BATTERY_HEADROOM = 4;
/** M108: no more Battery Banks than this: past it each one held a tile a rack needed and saved little (29 in a full room). */
const BATTERY_MAX = 8;
/** The kit waits for this era: bought at era 2 it took cash from growth when cash is tightest (B11). */
const ENERGY_FROM_ERA = 3;
/**
 * M94 (B17): Rooftop Solar's levels from the Network era. Research teaches solar in the Data Hall, where its
 * levels starve growth for a bill too small to pay them back (B11: the later ones never do).
 */
const SOLAR_FROM_ERA = 4;
/** Keep Firewalls covering this share of public compute, or the announced attack if bigger (DESIGN §15.2). */
const DEFEND_SHARE = 0.8;
/** v2.0: start saving for an era's move once spare cash reaches this share of its price. */
const SAVE_FROM = 0.25;
const UPGRADE_HEADROOM = 2; // B12: buy the cheapest open upgrade once cash − reserve ≥ 2 × its price
/** V22: plan every place for its clients' busiest hour (the evening, and a holiday from its warning) with this headroom. */
const HOST_HEADROOM = 1.15;
/** Servers added per tick, so one tick can't spend everything. */
const GROW_PER_TICK = 6;
/** V22: clients moved per tick, so one short evening can't reshuffle the whole floor. */
const MOVES_PER_TICK = 1;
/** V22: take an offer only if it fits the room there is plus this many servers bought now (two ticks of growth). */
const TAKE_SERVERS = 2 * GROW_PER_TICK;
const SERVER_PREFERENCE: ServerKind[] = ['blade', 'pro', 'basic', 'tower'];
/** v2.0 sites (DESIGN §25.5): service under this health; grow or open with this many times the price spare; at most SITE_MAX. */
const SITE_SERVICE_AT = 0.6;
/**
 * V22 (M105, DESIGN §28.3): the bot leaves a chore to its script once the script runs at this level (in Autonomy, at
 * any level). Below it a script runs too seldom to trust with the work: the bot keeps doing it by hand, and the
 * script takes what turns up between the bot's hours.
 */
const HANDOFF_LEVEL = 3;
/**
 * Buy a script level when its price is at most this many hours of client income, with LEVEL_HEADROOM × it spare. A
 * level pays back in time, not cash (only a few rules earn), so the bot buys it once it is cheap next to its income:
 * at 48 hours the Garage's levels took the cash its growth needed (M105).
 */
const LEVEL_PAYBACK_HOURS = 12;
const LEVEL_HEADROOM = 2;
/** V22 the course the bot steers by in Autonomy (DESIGN §28.5.1). */
const BOT_COURSE = 'growth';
const SITE_HEADROOM = 2;
const SITE_MAX = 3;
const SITE_GOAL_HEADROOM = 1.2;
/**
 * Service a rack once its most worn working server reaches this wear, with SERVICE_HEADROOM × the cost
 * spare (DESIGN §18.5). v2.1 (B15): the most worn, not the average, and upkeep is paid from spare cash even while
 * saving for a move.
 */
const SERVICE_AT = 0.5;
const SERVICE_HEADROOM = 2;
/** v3 (M96, B19): start a project on the globe only with this many times its price spare. */
const INFRA_HEADROOM = 1.1;
/** v3 (M94, B17): hire while the payroll, the new salary included, is at most this share of the hour's income. */
const HIRE_SHARE = 0.05;
/** Hire only with the signing fee and this many hours of the new salary spare. */
const HIRE_RESERVE_HOURS = 48;
/** M108: hours of client income that make a better server worth waiting for (kindFor). */
const BEST_SERVER_HOURS = 12;
/** Founder Skill Tree buying order (B4, DESIGN §17.4); a node's missing parents are bought on the way. */
const PERK_PRIORITY: PerkId[] = [
  'investors', 'fastTrack', 'ventureFund', 'office', 'autoMaint', 'hardened', 'seed', 'grid', 'greenEnergy', 'brand',
  'bulkDeals', 'slaGrace', 'siliconPartners', 'prefab', 'coolingResearch', 'insurance', 'goldenParachute', 'patents', 'headStart',
];
/** Parts the bot fits to a new rack, best first per slot (DESIGN §17.4). A GPU lets its cluster host AI training (§28.2.4). */
const PART_PREF: Record<PartSlot, string[]> = { cpu: ['manyCore', 'highClock'], mem: ['highMem'], accel: ['gpu'], psu: ['titanium'] };

/** Layout: columns with x % 3 === 1 are kept for cooling, the rest for racks and power. */
const coolingColumn = (x: number): boolean => x % 3 === 1;

/** The cheapest server a holder takes: the one the bot always buys when nothing better is affordable. */
const baseKind = (holder: EntityKind): ServerKind => (holder === 'rack' ? 'basic' : 'tower');

/** A client as the planner sees it: an active contract or an offer. */
type Need = Pick<Contract, 'type' | 'compute'>;

/** One place's plan: what it has, and what its clients need at their busiest hour (overhead included). */
interface PlaceVM {
  place: Place;
  capacity: number;
  demand: number;
  /** Its clients in serving order (oldest first). */
  clients: Contract[];
}

/**
 * Plays one company until it is sold, goes bankrupt or runs out of days. The game's World is the
 * company; founding the next one replaces it (company.found), so every read goes through g.world.
 */
export function playCompany(g: Game, seed: number, runNo: number, opts: BotOptions, sell: boolean): Run {
  const run: Run = { seed, run: runNo, tierAt: [], techAt: {}, points: 0, electricity: 0, gross: 0, upgradeSpend: 0, growthSpend: 0, siteElectricity: 0, anchorGross: 0, anchorPeak: 0, moves: 0, renewals: 0, completed: 0, scripts: { learnedAt: {}, levels: 0, levelSpend: 0, fees: 0, chores: [], byScripts: [], automationAtEnd: 0 }, shortHours: 0, strandedHours: 0, use: { installed: 0, used: 0 }, serviceSpend: 0, projectAt: [], research: { spend: 0, hired: 0, boosts: 0, staffAtEnd: 0, financeDone: 0, byResearch: 0 }, wornFailures: 0, heatFailures: 0, cancelled: 0, endReputation: 0, loans: 0, energySaved: 0, batteries: 0, solarLevel: 0, ddosAttacks: 0, ddosRepelled: 0, payPerCompute: [], endLifetime: 0 };
  const watch = opts.watch;
  const w = () => g.world;
  const mods = () => derive(g).mods;
  /** Every entity, lowest id first. */
  const ents = (): Entity[] => derive(g).entities;
  const lastEntity = (): Entity | undefined => ents().at(-1);
  const cablesOf = (id: number): number[] => derive(g).cablesOf.get(id) ?? [];
  const price = (item: EntityKind | ServerKind): number => priceOf(g, item, mods());
  let accepted = 0;
  /** Asks the core to do it; true when it was accepted. */
  const count = (c: Command): boolean => {
    const r = apply(g, c);
    if (!r.ok) return false;
    watch?.command?.(c, g);
    accepted += 1;
    return true;
  };
  const can = (c: Command): boolean => check(g, c) === null;
  /** Whether the bot leaves `id`'s chore to the script (HANDOFF_LEVEL). */
  const owns = (id: ScriptId): boolean => scriptOn(w(), id) && (w().automation.scripts[id].level >= HANDOFF_LEVEL || effectiveEra(w()) >= B.automation.alwaysOnEra);

  /** v2.0: cash put aside for the next era's move once its goals are met (DESIGN §25.1). */
  let saving = 0;
  /**
   * M108: the hour a short HQ cluster last found no way to grow (no slot its cooling can take, no floor, no power): until
   * it grows again the bot takes only offers that fit now. Before, it counted on servers it had nowhere to put, and the
   * late game's big clients went short and cancelled.
   */
  let stuck = false;
  const spare = (): number => w().cash - RESERVE - RESERVE_HOURS * w().energy.last.bill;
  const spareAfterSaving = (): number => spare() - saving;
  const afford = (cost: number): boolean => spareAfterSaving() >= cost;

  const holderKind = (): EntityKind => (availability(w(), 'rack').ok ? 'rack' : 'shelf');
  const fanKind = (): EntityKind => (availability(w(), 'fanWall').ok ? 'fanWall' : 'boxFan');
  const upgradeOpenForBot = (id: (typeof UPGRADE_IDS)[number]): boolean => !((opts.noEnergy || w().era < SOLAR_FROM_ERA) && id === 'solar');

  /** The parts a new rack gets: the best open one per slot (an empty rack refits for free). */
  const botBuild = (): ServerBuild => {
    const pick = (slot: PartSlot): string | undefined => PART_PREF[slot].find((id) => partOpen(w(), slot, id));
    return {
      cpu: (pick('cpu') ?? DEFAULT_BUILD.cpu) as ServerBuild['cpu'],
      mem: (pick('mem') ?? DEFAULT_BUILD.mem) as ServerBuild['mem'],
      accel: (pick('accel') ?? DEFAULT_BUILD.accel) as ServerBuild['accel'],
      psu: (pick('psu') ?? DEFAULT_BUILD.psu) as ServerBuild['psu'],
    };
  };
  const refit = (id: number): void => {
    const build = botBuild();
    if (build.cpu !== DEFAULT_BUILD.cpu || build.mem !== DEFAULT_BUILD.mem || build.accel !== DEFAULT_BUILD.accel || build.psu !== DEFAULT_BUILD.psu) count({ t: 'rack.build', rack: id, build });
  };

  const tempAt = (x: number, y: number): number => {
    const { cols, temps } = w().room;
    return temps[y * cols + x] ?? 0;
  };
  /** M108: whether a server of `kind` in rack `e` keeps its tile under the critical line once the heat settles. */
  const heatFits = (e: Entity, kind: ServerKind, less = 0): boolean => heatHeadroom(g, e, mods()) >= placedStats(kind, e, mods()).heat - less;
  /** M108: how hot a rack runs: its temperature now, or the one it settles at with what is in it, if higher. */
  const runsAt = (e: Entity): number => {
    const m = mods();
    return Math.max(tempAt(e.x, e.y), m.ambient + Math.max(0, B.heat.crit - m.ambient - heatHeadroom(g, e, m) * B.heat.mult));
  };

  const meanWear = (): number => {
    const all = ents().flatMap((e) => (e.slots ?? []).filter((x) => x !== null));
    return all.length ? all.reduce((a, x) => a + (x?.wear ?? 0), 0) / all.length : 0;
  };

  /** v0.9: the nearest free rack-column tile within `reach` of (x, y), for racks cabled to a hub (DESIGN §23.5). */
  const freeTileNear = (x: number, y: number, reach: number): { x: number; y: number } | null => {
    const { cols, rows } = w().room;
    for (let r = 1; r <= reach; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
          const tx = x + dx;
          const ty = y + dy;
          if (tx >= 0 && ty >= 0 && tx < cols && ty < rows && !coolingColumn(tx) && !entityAt(g, tx, ty)) return { x: tx, y: ty };
        }
    return null;
  };

  const freeTile = (want: 'rack' | 'cooling'): { x: number; y: number } | null => {
    const { cols, rows } = w().room;
    for (let x = 0; x < cols; x++) {
      if (coolingColumn(x) !== (want === 'cooling')) continue;
      for (let y = 0; y < rows; y++) if (!entityAt(g, x, y)) return { x, y };
    }
    return null;
  };

  /** True while the given era asks for more sites than the company has. */
  const siteGoalOf = (era: number): boolean => w().sites.length < ((B.progression.eras[era - 1]?.goals as { sites?: number } | undefined)?.sites ?? 0);

  /** The cheapest climate to run a site in. */
  const bestSiteLocation = (): LocationId | undefined => {
    const cost = (l: LocationId): number => sitePue(l) * B.locations[l].electricityMult;
    return [...openLocations(w())].sort((a, b) => cost(a) - cost(b))[0];
  };

  const place = (kind: EntityKind, want: 'rack' | 'cooling'): boolean => {
    if (!afford(price(kind))) return false;
    let tile = freeTile(want);
    if (!tile && count({ t: 'room.expand' })) tile = freeTile(want);
    if (!tile) return false;
    const ok = count({ t: 'place', kind, x: tile.x, y: tile.y });
    if (ok && kind === 'fanWall') {
      run.firstFan ??= w().tick;
      run.firstFanWall ??= w().tick;
    }
    if (ok && kind === 'pdu') run.firstPdu ??= w().tick;
    return ok;
  };

  /**
   * The draw with every server it owns running (V22, M104): what the next one must fit beside. The live draw reads
   * low while a blown fuse or an overload has servers off, and building on it kept the Basement dark.
   */
  const plannedDraw = (): number => {
    const m = mods();
    let draw = 0;
    for (const e of ents()) {
      draw += entityWatts(e.kind);
      for (const sv of e.slots ?? []) if (sv) draw += serverWatts(sv, e, m);
    }
    return draw;
  };
  /** Makes sure `watts` more fits: a Substation when learned and affordable, else a PDU. */
  const ensurePower = (watts: number): boolean => {
    if (plannedDraw() + watts <= capacityOf(g)) return true;
    if (availability(w(), 'substation').ok && afford(price('substation')) && place('substation', 'rack')) return true;
    return place('pdu', 'rack');
  };

  /** What the bot keeps aside for its next upgrade: the cheapest open one, while it is cheap (B12). */
  const nextUpgradeSaving = (): number => {
    const open = UPGRADE_IDS.filter((id) => {
      const r = check(g, { t: 'upgrade.buy', id });
      return r === null || r.code === 'noCash';
    }).filter(upgradeOpenForBot);
    const cheapest = Math.min(...open.map((id) => upgradePrice(w(), id, mods())));
    // Only save for upgrades that are cheap next to what the company has earned: big late ones would freeze growth.
    return Number.isFinite(cheapest) && cheapest <= SAVE_SHARE * w().lifetimeEarnings ? cheapest : 0;
  };

  /**
   * The best server for this holder kind that's open and affordable twice over, or worth waiting for: twice its price
   * within BEST_SERVER_HOURS of client income (the cheapest always qualifies). M108: a bot that spends as it earns never
   * had twice a Pro's price spare, and filled the late room with Rack Servers: four times the racks, heat and floor.
   */
  /** The best server learned for a holder: what a Provisioner past bestFrom buys. */
  const bestFor = (holder: EntityKind): ServerKind | undefined => SERVER_PREFERENCE.find((k) => B.holders[k] === holder && availability(w(), k).ok);
  const kindFor = (holder: EntityKind): ServerKind =>
    SERVER_PREFERENCE.find((k) => B.holders[k] === holder && availability(w(), k).ok && (k === baseKind(holder) || afford(2 * price(k)) || BEST_SERVER_HOURS * w().stats.income.contracts >= 2 * price(k))) ?? baseKind(holder);

  // ---- Hosting (V22, DESIGN §28.2) ----

  /** v1.0 (DESIGN §24.2): from the holiday warning to its end, plan for the holiday crowd. */
  const holidaySoon = (): boolean => holidayAt(w().tick) !== null || nextHoliday(w().tick).startsAt - w().tick <= B.calendar.warnDays * B.time.ticksPerDay;

  /** What a client needs at its busiest hour: its evening or night peak, a holiday from its warning, Edge Caches. */
  const peakNeed = (c: Need): number => {
    const T = B.clientTypes[c.type];
    let mult = Math.max(1, T.evening, T.night);
    if (T.holiday && holidaySoon()) mult *= B.calendar.holidayMult;
    if (T.edge) mult *= edgeNeedMult(w());
    return c.compute * mult;
  };
  /** The raw compute a client takes at a place at its busiest hour (the place's hop overhead included). */
  const rawNeedAt = (c: Need, p: Place): number => peakNeed(c) / (1 - placeOverhead(c.type, p));

  /** A cluster's compute from servers that work or will come back (not failed), with upgrades and parts. */
  const installedOf = (racks: readonly number[]): number => {
    const m = mods();
    let total = 0;
    for (const id of racks) {
      const e = w().entities[id];
      if (!e) continue;
      for (const sv of e.slots ?? []) if (sv && sv.status !== 'failed') total += placedStats(sv.kind, e, m).compute;
    }
    return total;
  };

  /** Every place, with what it has and what its clients need at their busiest hour. */
  const plan = (): PlaceVM[] => {
    const out = new Map<number, PlaceVM>();
    for (const p of allPlaces(g)) out.set(p.key, { place: p, capacity: p.kind === 'cluster' ? installedOf(p.cluster.racks) : siteCompute(p.site), demand: 0, clients: [] });
    for (const c of servingOrder(w().contracts.active)) {
      const p = placeOf(g, c.host);
      const vm = p ? out.get(p.key) : undefined;
      if (!p || !vm) continue;
      vm.demand += rawNeedAt(c, p);
      vm.clients.push(c);
    }
    return [...out.values()];
  };
  /** What a place has left at its clients' busiest hour, with the headroom. */
  const room = (vm: PlaceVM): number => vm.capacity - vm.demand * HOST_HEADROOM;

  /**
   * A new holder of its own (a cluster of one), refitted, with enough servers for `raw` compute (at least one): for a
   * client with nowhere to run, or one its cluster can't hold when there is no cable to lay. Its id, or null.
   */
  const newCluster = (raw: number, gpu: boolean): number | null => {
    const holder = holderKind();
    const kind = kindFor(holder);
    if (gpu && !partOpen(w(), 'accel', 'gpu')) return null;
    if (!afford(price(holder) + price(kind)) || !ensurePower(serverStats(kind, mods()).watts) || !place(holder, 'rack')) return null;
    const e = lastEntity();
    if (!e) return null;
    refit(e.id);
    // M121: the new holder's servers come in one bulk buy (DESIGN §31.3): as many as the client needs (at least one),
    // as far as the savings and the power feed go.
    const m = mods();
    const per = placedStats(kind, e, m).compute;
    const watts = placedStats(kind, e, m).watts;
    const scope = { rack: e.id };
    let n = Math.max(1, Math.min(B.entities[holder].slots, per > 0 ? Math.ceil((raw * HOST_HEADROOM) / per) : 1));
    while (n > 1 && !afford(fillPlan(g, scope, kind, n).cost)) n--;
    if (!afford(fillPlan(g, scope, kind, n).cost) || !ensurePower(watts)) return e.id;
    n = Math.min(n, Math.max(1, Math.floor((capacityOf(g) - plannedDraw()) / watts)));
    count({ t: 'server.fill', scope, kind, count: n });
    return e.id;
  };

  /**
   * One more server for a cluster (DESIGN §23.5): a free slot in it, else (out of floor) a bigger rack, else a new rack
   * cabled into it, around a Network Switch so its hops stay few. False when it can't grow.
   */
  const growCluster = (cl: Cluster, urgent: boolean): boolean => {
    // Non-urgent growth leaves the savings for the next upgrade and the next move alone (B12), like a player saving
    // up; a client already short gets its servers from the savings, before it walks (V22).
    const aside = urgent ? 0 : nextUpgradeSaving();
    const headroom = urgent ? 1 : GROW_HEADROOM;
    const afford = (cost: number): boolean => (urgent ? spare() >= cost : spareAfterSaving() >= cost);
    for (const id of cl.racks) {
      const e = w().entities[id];
      if (!e?.slots?.includes(null)) continue;
      // A rack already over the warning line gets no more heat, nor one its cooling can't take once it settles (the
      // Provisioner's rule, M108): the cluster grows elsewhere until it is cooled (V22).
      const kind = owns('provisioner') ? (bestFor(e.kind) ?? kindFor(e.kind)) : kindFor(e.kind);
      if (tempAt(e.x, e.y) > HOT || !heatFits(e, kind)) continue;
      // V22 (M105): an empty slot is the Provisioner's to fill once it owns them; the bot builds racks, not servers.
      if (owns('provisioner')) return false;
      if (!fitsIn(e, kind) || !afford(headroom * price(kind) + aside) || !ensurePower(serverStats(kind, mods()).watts)) return false;
      return count({ t: 'server.add', rack: e.id, kind });
    }
    if (!hasTech(w(), 'cables')) return false;
    const holder = holderKind();
    const kind = kindFor(holder);
    if (!afford(headroom * (price(kind) + price(holder)) + aside) || !ensurePower(serverStats(kind, mods()).watts)) return false;
    if (!freeTile('rack')) {
      // Out of floor: growing a rack is cheaper per slot than more room (DESIGN §14.1).
      const grow = cl.racks.find((id) => {
        const e = w().entities[id];
        return !!e && tempAt(e.x, e.y) <= HOT && heatFits(e, kind) && can({ t: 'rack.expand', rack: id });
      });
      if (grow !== undefined && count({ t: 'rack.expand', rack: grow })) {
        run.firstRackExpand ??= w().tick;
        return true;
      }
    }
    const reach = B.network.cable.maxTiles;
    const portsFree = (id: number): boolean => cablesOf(id).length < portsOf(w().entities[id]?.kind ?? 'rack');
    let hub = cl.switches.map((id) => w().entities[id]).find((e) => e && portsFree(e.id));
    if (!hub) {
      const anchor = w().entities[cl.switches[cl.switches.length - 1] ?? cl.racks[0] ?? -1];
      if (!anchor || !availability(w(), 'netSwitch').ok || !afford(price('netSwitch') + price(holder))) return false;
      const tile = freeTileNear(anchor.x, anchor.y, reach);
      if (!tile || !ensurePower(B.entities.netSwitch.watts) || !count({ t: 'place', kind: 'netSwitch', x: tile.x, y: tile.y })) return false;
      const sw = lastEntity();
      const into = [...cl.switches, ...cl.racks].find((id) => can({ t: 'link', a: id, b: sw?.id ?? -1 }));
      if (!sw || into === undefined || !count({ t: 'link', a: into, b: sw.id })) return false;
      hub = w().entities[sw.id];
    }
    if (!hub) return false;
    const hubAt = hub;
    // A cluster that hosts nobody joins first: its servers are already paid for.
    const busy = new Set(w().contracts.active.map((c) => placeOf(g, c.host)?.key));
    const idle = derive(g).clusters.find((c) => c.id !== cl.id && c.switches.length === 0 && c.racks.length === 1 && !busy.has(c.id) && installedOf(c.racks) > 0 && can({ t: 'link', a: hubAt.id, b: c.id }));
    if (idle) return count({ t: 'link', a: hub.id, b: idle.id });
    const tile = freeTileNear(hub.x, hub.y, reach);
    if (!tile || !count({ t: 'place', kind: holder, x: tile.x, y: tile.y })) return false;
    const rack = lastEntity();
    if (!rack) return false;
    refit(rack.id);
    count({ t: 'link', a: hub.id, b: rack.id });
    return count({ t: 'server.add', rack: rack.id, kind });
  };

  /**
   * M108: a cluster that can't grow any other way, with no empty slot, swaps its weakest server for the best one
   * learned, as a player rebuilding the room for Blades would: the old one sold for its refund, the new one in its
   * slot. Without it the late room kept its first Rack Servers for good and topped out near 4,500 compute.
   */
  const upgradeOne = (cl: Cluster, urgent: boolean): boolean => {
    const best = SERVER_PREFERENCE.find((k) => B.holders[k] === 'rack' && availability(w(), k).ok);
    if (!best) return false;
    const m = mods();
    let pick: { rack: Entity; slot: number; compute: number } | null = null;
    for (const id of cl.racks) {
      const e = w().entities[id];
      if (!e?.slots || e.kind !== 'rack') continue;
      if (e.slots.includes(null)) return false; // an empty slot comes first (the bot's, or the Provisioner's)
      if (tempAt(e.x, e.y) > HOT) continue;
      for (let i = 0; i < e.slots.length; i++) {
        const sv = e.slots[i];
        if (!sv || sv.kind === best || sv.status === 'failed') continue;
        const compute = placedStats(sv.kind, e, m).compute;
        if (!pick || compute < pick.compute) pick = { rack: e, slot: i, compute };
      }
    }
    if (!pick || placedStats(best, pick.rack, m).compute <= pick.compute) return false;
    // The swap's extra heat must fit too (M108).
    const old = pick.rack.slots?.[pick.slot];
    if (!old || !heatFits(pick.rack, best, placedStats(old.kind, pick.rack, m).heat)) return false;
    const cost = price(best);
    if (!(urgent ? spare() >= cost : spareAfterSaving() >= GROW_HEADROOM * cost) || !ensurePower(serverStats(best, m).watts)) return false;
    if (!count({ t: 'server.sell', rack: pick.rack.id, slot: pick.slot })) return false;
    return count({ t: 'server.add', rack: pick.rack.id, kind: best });
  };

  /**
   * Clients with nowhere to run get a place: Host all, or a new cluster when nothing can run them. Once the Scheduler
   * owns moves, it hosts them, and the bot only builds a cluster for a client no place can run (V22, M105).
   */
  const hostStranded = (): void => {
    const scheduled = owns('scheduler');
    if (!scheduled && can({ t: 'client.hostAll' })) count({ t: 'client.hostAll' });
    const stranded = w().contracts.active.find((c) => placeOf(g, c.host) === null && (!scheduled || !allPlaces(g).some((p) => placeFits(g, c.type, p))));
    if (!stranded) return;
    const id = newCluster(peakNeed(stranded), B.clientTypes[stranded.type].needsGpu);
    if (id !== null && can({ t: 'client.host', contract: stranded.id, host: id })) count({ t: 'client.host', contract: stranded.id, host: id });
  };

  /** The most profitable offer it can serve: room somewhere it can run at its busiest hour, or servers it can buy now. */
  /**
   * The extra compute your friend's MMO will take at its busiest hour `hours` from now, if fully served all that time
   * (it closes `growth` of the gap to its cap each hour), and the place it runs at. A player keeps room for it: it is
   * why you outgrow each room (DESIGN §28.2.2).
   */
  const anchorGrowth = (hours: number): { key: number | null; extra: number } => {
    const a = anchorOf(w());
    const p = a ? placeOf(g, a.host) : null;
    if (!a || !p) return { key: null, extra: 0 };
    const cap = anchorCap(w(), mods());
    const later = cap - (cap - a.compute) * (1 - B.contracts.anchor.growth) ** hours;
    return { key: p.key, extra: rawNeedAt({ type: a.type, compute: Math.max(0, later - a.compute) }, p) };
  };

  const takeOffer = (): void => {
    if (slotsUsed(w()) >= mods().slots) return;
    const places = plan();
    const holder = holderKind();
    const perServer = price(baseKind(holder)) + price(holder) / B.entities[holder].slots;
    const base = serverStats(baseKind(holder), mods());
    const byCash = Math.floor(Math.max(0, w().cash - RESERVE) / perServer);
    // Without a PDU to fit (the Basement's one circuit), only the servers the feed has room for.
    const byPower = availability(w(), 'pdu').ok ? byCash : Math.floor(Math.max(0, capacityOf(g) - plannedDraw()) / base.watts);
    const buyable = stuck ? 0 : Math.min(byCash, byPower, TAKE_SERVERS) * serverStats(kindFor(holder), mods()).compute;
    /** Its room at the best place it can run, and whether that place, with servers added, or a cluster of its own, fits it. */
    const fitOf = (o: Need & { duration: number }): { now: boolean; grown: boolean } => {
      const grows = anchorGrowth(o.duration);
      const need = peakNeed(o) * HOST_HEADROOM;
      const best = Math.max(...places.filter((vm) => placeFits(g, o.type, vm.place)).map((vm) => room(vm) - (vm.place.key === grows.key ? grows.extra * HOST_HEADROOM : 0)));
      // Somewhere it can run (servers added there), or a cluster of its own the bot can buy: a full place offers none.
      if (!Number.isFinite(best)) return { now: false, grown: !B.clientTypes[o.type].needsGpu && buyable >= need };
      return { now: best >= need, grown: Math.max(0, best) + buyable >= need };
    };
    // V22 (M105): renewals are the Account Manager's once it owns them; the Sales Desk takes offers that fit now, so
    // once it owns them the bot takes by hand only a client it must grow for, as a player would.
    const desk = owns('salesDesk');
    const manager = owns('accountManager');
    const mine = (o: Offer): boolean => {
      const fit = fitOf(o);
      if (o.renewal) return !manager && fit.grown;
      return fit.grown && !(desk && fit.now);
    };
    const best = [...w().contracts.offers].filter((o) => can({ t: 'offer.accept', offer: o.id }) && mine(o)).sort((a, b) => b.payPerTick * b.duration - a.payPerTick * a.duration)[0];
    if (best && count({ t: 'offer.accept', offer: best.id })) {
      run.payPerCompute.push(best.payPerTick / best.compute);
      if (best.renewal) run.renewals += 1;
    }
  };

  /** A place that can't hold its clients' busiest hour sends its newest client to the place with the most room for it. */
  const rebalance = (): void => {
    if (owns('scheduler')) return; // V22 (M105): moves are the Scheduler's
    let moves = 0;
    const places = plan();
    for (const from of places) {
      if (moves >= MOVES_PER_TICK) return;
      if (room(from) >= 0) continue;
      // Serving is oldest first, so the newest are the ones short. Your friend's MMO only moves somewhere bigger:
      // it grows into whatever it is given (DESIGN §28.2.2).
      for (const c of [...from.clients].reverse()) {
        const to = places
          .filter((vm) => vm !== from && placeFits(g, c.type, vm.place) && room(vm) >= rawNeedAt(c, vm.place) * HOST_HEADROOM && (!c.anchor || vm.capacity > from.capacity))
          .sort((a, b) => room(b) - room(a))[0];
        if (!to || !count({ t: 'client.host', contract: c.id, host: to.place.key })) continue;
        from.demand -= rawNeedAt(c, from.place);
        to.demand += rawNeedAt(c, to.place);
        moves += 1;
        run.moves += 1;
        break;
      }
    }
  };

  /** Grows every place that can't hold its clients' busiest hour, a few servers a tick; a short one first. */
  const grow = (): void => {
    const alloc = allocate(g);
    const shortNow = (vm: PlaceVM): boolean => vm.clients.some((c) => (alloc.fraction[c.id] ?? 0) < 1);
    let added = 0;
    stuck = false;
    for (const vm of plan().sort((a, b) => Number(shortNow(b)) - Number(shortNow(a)))) {
      if (room(vm) >= 0) continue;
      if (vm.place.kind === 'site') {
        // A remote site grows by modules (DESIGN §25.5), Site Ops' job once it owns them (V22, M105).
        if (owns('siteOps')) continue;
        const site = vm.place.site;
        const cost = moduleCost(site);
        const can = shortNow(vm) ? spare() >= cost : afford(SITE_HEADROOM * cost);
        if (can && count({ t: 'site.expand', site: site.id })) run.growthSpend += cost;
        continue;
      }
      let cl = vm.place.cluster;
      const first = cl.racks[0] ?? cl.id;
      const urgent = shortNow(vm);
      while (added < GROW_PER_TICK && installedOf(cl.racks) < vm.demand * HOST_HEADROOM) {
        if (!growCluster(cl, urgent) && !upgradeOne(cl, urgent)) {
          // Short, with cash for a server, and no slot left for the Provisioner to fill: HQ is out of floor, cooling or
          // power for now.
          const fillable = owns('provisioner') && cl.racks.some((id) => {
            const e = w().entities[id];
            const kind = e ? bestFor(e.kind) : undefined;
            return !!e && !!kind && !!e.slots?.includes(null) && heatFits(e, kind);
          });
          if (urgent && spare() >= price(kindFor(holderKind())) && !fillable) stuck = true;
          break;
        }
        added += 1;
        // Racks join as it grows, and a joining cluster with a lower id renames it: find it by a rack it had.
        cl = clusterOf(derive(g), first) ?? cl;
      }
      // No cable to lay (the Basement): a cluster that can't grow sends its newest client to a new holder.
      if (!hasTech(w(), 'cables') && room({ ...vm, capacity: installedOf(cl.racks) }) < 0 && vm.clients.length > 1) splitOff(vm);
    }
  };

  /** The newest client a whole new holder could carry moves to one (the Basement, where shelves can't be cabled). */
  const splitOff = (vm: PlaceVM): void => {
    const holder = holderKind();
    const full = B.entities[holder].slots * serverStats(kindFor(holder), mods()).compute;
    const c = [...vm.clients].reverse().find((x) => !x.anchor && peakNeed(x) * HOST_HEADROOM <= full);
    if (!c) return;
    const id = newCluster(peakNeed(c), false);
    if (id !== null && can({ t: 'client.host', contract: c.id, host: id }) && count({ t: 'client.host', contract: c.id, host: id })) run.moves += 1;
  };

  /** Swaps `old` for `next` on its tile, or leaves everything as it was if either half is refused. */
  const swap = (oldId: number, kind: EntityKind, x: number, y: number): boolean => {
    const before = snapshot(g);
    const marker = accepted;
    if (!count({ t: 'sell', id: oldId }) || !count({ t: 'place', kind, x, y })) {
      g.world = before.world;
      g.profile = before.profile;
      watch?.rolledBack?.(accepted - marker);
      accepted = marker;
      return false;
    }
    return true;
  };

  /** Whether the next era's automation goal is still short (DESIGN §28.3). */
  const automationShort = (): boolean => {
    const nx = nextEra(w());
    return nx !== null && eraGoals(g, nx).some((x) => x.kind === 'automation' && !x.met);
  };
  /**
   * V22 (M105): script levels, the cheapest first. While the next era's automation goal is short, and in Autonomy
   * (where lights out is the goal), any level the spare cash covers LEVEL_HEADROOM times; otherwise one whose price is
   * at most LEVEL_PAYBACK_HOURS of client income, from cash not put aside.
   */
  const buyLevels = (): void => {
    for (let guard = 0; guard < SCRIPT_IDS.length; guard++) {
      const next = SCRIPT_IDS.flatMap((id) => {
        const price = levelPrice(g, id);
        return price === null ? [] : [{ id, price }];
      }).sort((a, b) => a.price - b.price)[0];
      if (!next) return;
      const ok = automationShort() || effectiveEra(w()) >= B.automation.alwaysOnEra
        ? spare() >= LEVEL_HEADROOM * next.price
        : next.price <= LEVEL_PAYBACK_HOURS * w().stats.income.contracts && afford(LEVEL_HEADROOM * next.price);
      if (!ok || !count({ t: 'script.level', script: next.id })) return;
      run.growthSpend += next.price;
      run.scripts.levelSpend += next.price;
      run.scripts.levels += 1;
    }
  };

  const total = opts.days * B.time.ticksPerDay;
  for (let t = 0; t < total; t++) {
    // Tech can arrive in an action too: an era move grants every earlier era's tech (TE2), and Patents'.
    const techAtHourStart = [...w().progress.tech];
    {
      // Save for the move only once it is within reach: saving from far away starved growth. Once started it holds
      // until the move (M108: dropped whenever spending dipped under the line, it never got going in a busy Garage).
      const nx = nextEra(w());
      const reach = nx !== null && goalsMet(g, nx) && (saving > 0 || spare() >= SAVE_FROM * moveCost(nx, mods()));
      saving = reach && nx !== null ? moveCost(nx, mods()) : 0;
      // Likewise for a site the next era asks for (Global needs two).
      if (nx !== null && siteGoalOf(nx) && hasTech(w(), 'sites') && spare() >= SAVE_FROM * siteOpenCost(w())) saving = siteOpenCost(w());
    }
    // 0a. Sell the company (DESIGN §13.10).
    if (sell && w().lifetimeEarnings >= opts.rebirthAt && count({ t: 'company.sell' })) {
      run.soldAt = w().tick;
      run.points = salePoints(g);
      break;
    }

    // 0a2. Bank (DESIGN §19.3): with --loans, borrow whenever the bank will lend (BK2 repays from
    // earnings, so the only risk is cash flow).
    if (opts.loans && can({ t: 'loan.take' }) && count({ t: 'loan.take' })) run.loans += 1;

    // 0b. v2.0 eras (DESIGN §25.1): make the move as soon as the goals are met and cash covers it with the reserve.
    {
      const next = nextEra(w());
      const where = next !== null && siteEra(next) ? bestSiteLocation() : undefined;
      const advance: Command = where === undefined ? { t: 'era.advance' } : { t: 'era.advance', location: where };
      // The price before the move: what the move costs is what the company paid.
      const cost = next !== null ? moveCost(next, mods()) : 0;
      if (next !== null && can(advance) && spare() >= cost && count(advance)) {
        run.tierAt.push(w().tick);
        run.growthSpend += cost;
        saving = 0;
      }
    }
    // Fintech clients need a UPS in the room (DESIGN §28.2.4).
    if (availability(w(), 'ups').ok && !ents().some((e) => e.kind === 'ups') && ensurePower(B.entities.ups.watts)) place('ups', 'rack');

    // 0b2. DDoS defence: Firewalls until they cover most of the public compute or the announced attack.
    if (availability(w(), 'firewall').ok) {
      for (let guard = 0; guard < 10; guard++) {
        const m = mods();
        const incoming = w().ddos.incoming ? filteredStrength(w().ddos.incoming?.strength ?? 0, m) : 0;
        // Attacks land after Traffic Filtering and Hardened Network: defend what would get through.
        if (defenceOf(g) >= Math.max(incoming, DEFEND_SHARE * filteredStrength(publicCompute(g, m), m))) break;
        if (!ensurePower(B.entities.firewall.watts) || !place('firewall', 'rack')) break;
      }
    }

    // 0c. Upgrades: the cheapest open one while cash covers it twice over.
    for (let guard = 0; guard < UPGRADE_IDS.length; guard++) {
      const open = UPGRADE_IDS.filter((id) => can({ t: 'upgrade.buy', id }) && upgradeOpenForBot(id)).sort((a, b) => upgradePrice(w(), a, mods()) - upgradePrice(w(), b, mods()))[0];
      if (!open) break;
      const cost = upgradePrice(w(), open, mods());
      if (!afford(UPGRADE_HEADROOM * cost) || !count({ t: 'upgrade.buy', id: open })) break;
      run.upgradeSpend += cost;
    }

    // 0c2. Battery Banks (DESIGN §22.7): one more while the room's draw would keep it busy at peak, with
    // spare capacity added so it can charge at night.
    if (!opts.noEnergy && w().era >= ENERGY_FROM_ERA && availability(w(), 'battery').ok) {
      const owned = ents().filter((e) => e.kind === 'battery').length;
      const rateW = B.energy.battery.rateW;
      if (owned < BATTERY_MAX && drawOf(g) >= (owned + 1) * rateW && afford(BATTERY_HEADROOM * price('battery')) && ensurePower(rateW)) place('battery', 'rack');
    }

    // 0c2b. V22 scripts (DESIGN §28.3): switch each on once learned, and buy levels; in Autonomy pick the Growth course.
    for (const id of SCRIPT_IDS) if (scriptLearned(w(), id) && !scriptOn(w(), id)) count({ t: 'script.set', script: id, on: true });
    buyLevels();
    if (hasTech(w(), 'directives') && w().company.course === null) count({ t: 'course.set', course: BOT_COURSE });
    // V22 (M104): every call's default, the answer that stands when a busy player lets it (option 1 lets the MMO go).
    {
      const call = w().story.call;
      const rule = call ? CALLS.find((r) => r.id === call.id) : undefined;
      if (rule) count({ t: 'call.answer', choice: rule.fallback });
    }

    // 0c3. v2.0 remote sites (DESIGN §25.5): service worn sites, and open the next site in the cheapest climate when
    // cash allows. Clients move to a site, and a site grows, in the hosting step below.
    if (hasTech(w(), 'sites')) {
      for (const site of owns('siteOps') ? [] : [...w().sites]) {
        const serviceCost = siteServiceCost(site);
        if (site.health < SITE_SERVICE_AT && spare() >= SERVICE_HEADROOM * serviceCost && count({ t: 'site.service', site: site.id })) run.serviceSpend += serviceCost;
      }
      const loc = bestSiteLocation();
      // Save harder for a site the next era asks for (Global needs two).
      const nx = nextEra(w());
      const siteGoal = nx !== null && siteGoalOf(nx);
      const canOpen = siteGoal ? spare() >= SITE_GOAL_HEADROOM * siteOpenCost(w()) : afford(SITE_HEADROOM * siteOpenCost(w()));
      const openCost = siteOpenCost(w());
      if (loc && w().sites.length < SITE_MAX && canOpen && count({ t: 'site.open', location: loc })) run.growthSpend += openCost;
    }

    // 0d. Service racks whose most worn working server reaches SERVICE_AT, with cash for it twice over (Auto-service's
    // job once it owns it, V22).
    for (const e of owns('autoService') ? [] : [...ents()]) {
      const working = (e.slots ?? []).filter((x) => x !== null && x.status !== 'failed' && x.status !== 'repairing');
      if (!working.length || Math.max(...working.map((x) => x?.wear ?? 0)) < SERVICE_AT) continue;
      const cost = serviceRackCost(g, e.id);
      // M95 (DESIGN §27.8.3): a Quick tune where it serviced: the same service, plus the base bonus.
      if (spare() >= SERVICE_HEADROOM * cost && count({ t: 'rack.tune', rack: e.id, score: 0 })) run.serviceSpend += cost;
    }

    // 1. Repair failed servers (Auto-repair's job once it owns it, V22).
    for (const e of owns('autoRepair') ? [] : [...ents()]) {
      e.slots?.forEach((sv, i) => {
        if (sv?.status === 'failed' && spare() >= repairCostOf(sv.kind, mods())) count({ t: 'server.repair', rack: e.id, slot: i });
      });
    }

    // 1b. Cool the racks over 35°C, hottest first, before the hosting step grows anything (M108: growing first spent the
    // money a hot room needed): a fan wall in a neighbouring cooling column, else swap the
    // nearest fan wall for a CRAC (a Chiller once learned). A rack with nothing left to do near it is passed over,
    // so it can't hold up the others (V22). A rack at the critical line is failing servers: its cooling comes out of
    // the savings, as a player's would (M108: saving for the move left racks burning for hours).
    {
      const { cols, rows } = w().room;
      const coolOne = (hot: Entity): boolean => {
        const afford = (cost: number): boolean => (runsAt(hot) >= B.heat.crit ? spare() >= cost : spareAfterSaving() >= cost);
        const spots: { x: number; y: number }[] = [];
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const x = hot.x + dx;
            const y = hot.y + dy;
            if (x >= 0 && y >= 0 && x < cols && y < rows && coolingColumn(x) && !entityAt(g, x, y)) spots.push({ x, y });
          }
        const spot = spots[0];
        const big: EntityKind = availability(w(), 'chiller').ok ? 'chiller' : 'crac';
        const fan = fanKind();
        const near = (e: Entity): boolean => Math.abs(e.x - hot.x) <= 1 && Math.abs(e.y - hot.y) <= 1;
        // M108: a free spot gets the biggest cooler learned (it cools every tile in its radius, a Chiller a 7 × 7
        // block): fan walls first left the Network era's racks at 80°C and over.
        if (spot && availability(w(), big).ok && afford(price(big)) && ensurePower(B.entities[big].watts)) return count({ t: 'place', kind: big, x: spot.x, y: spot.y });
        if (spot && afford(price(fan)) && ensurePower(B.entities[fan].watts)) {
          if (!count({ t: 'place', kind: fan, x: spot.x, y: spot.y })) return false;
          run.firstFan ??= w().tick;
          if (fan === 'fanWall') run.firstFanWall ??= w().tick;
          return true;
        }
        if (!spot && fanKind() === 'fanWall' && ents().some((e) => e.kind === 'boxFan' && near(e))) {
          // v2.0: swap a Box Fan for a Fan Wall once the heat has taught you one.
          const box = ents().find((e) => e.kind === 'boxFan' && near(e));
          if (box && afford(price('fanWall')) && ensurePower(B.entities.fanWall.watts) && swap(box.id, 'fanWall', box.x, box.y)) {
            run.firstFanWall ??= w().tick;
            return true;
          }
          return false;
        }
        if (!spot && availability(w(), big).ok && ensurePower(B.entities[big].watts)) {
          const small = ents().find((e) => (e.kind === 'boxFan' || e.kind === 'fanWall' || (big === 'chiller' && e.kind === 'crac')) && near(e));
          return !!small && afford(price(big)) && swap(small.id, big, small.x, small.y);
        }
        return false;
      };
      const hot = ents()
        .filter((e) => e.slots && runsAt(e) > HOT)
        .sort((a, b) => runsAt(b) - runsAt(a) || a.id - b.id);
      let cooled = 0;
      for (const e of hot) {
        if (cooled >= COOL_PER_TICK) break;
        if (coolOne(e)) cooled += 1;
      }
    }

    // 2. V22 hosting (DESIGN §28.2): every client somewhere to run, the best offer it can serve, a client its place
    // can't hold moved to one that can, then the places still short grown.
    hostStranded();
    takeOffer();
    hostStranded();
    rebalance();
    grow();

    // v3 "98" Projects on the globe (M96, DESIGN §27.8.4, B19): the next one in order, when cash covers its price
    // with headroom, never while saving for an era move.
    {
      const next = INFRA_IDS.find((id) => !w().infra.built.includes(id));
      if (next && saving === 0 && w().infra.building === null && can({ t: 'infra.build', id: next })) {
        const cost = B.infra[next].price;
        if (spare() >= INFRA_HEADROOM * cost && count({ t: 'infra.build', id: next })) {
          run.growthSpend += cost;
          run.projectAt.push(w().tick);
        }
      }
    }

    // v3 "98" Research (M94, DESIGN §27.8.2, B17): hire the best skill per dollar while the payroll stays a small
    // share of the hour's income and cash covers the signing fee with a reserve; leave the queues on their idle
    // path; pull an all-nighter whenever the team can, as an attentive player would.
    {
      const r = w().research;
      const income = w().stats.income.contracts;
      if (r.staff.length < staffCap(w()) && r.candidates.length) {
        const best = [...r.candidates].sort((a, b) => b.skill / b.salary - a.skill / a.salary || a.id - b.id)[0];
        const fee = best ? signingFee(best.salary) : 0;
        if (best && payroll(w()) + best.salary <= HIRE_SHARE * income && afford(fee + HIRE_RESERVE_HOURS * best.salary) && count({ t: 'staff.hire', candidate: best.id })) {
          run.growthSpend += fee;
          run.research.spend += fee;
          run.research.hired += 1;
        }
      }
      // V22 (M105): an automation goal no level can close (no learned script can level up) is chased as a player
      // would: the open scripts of this era first in Operations, and everyone on that queue until one is learned.
      if (automationShort() && SCRIPT_IDS.every((id) => levelPrice(g, id) === null)) {
        const want: StudyId[] = SCRIPT_IDS.filter((id) => !scriptLearned(w(), id) && scriptDef(id).era <= effectiveEra(w()));
        if (want.length && r.queues.operations.join() !== want.join()) count({ t: 'research.queue', queue: 'operations', items: want });
        if (r.you !== 'operations') count({ t: 'staff.assign', staff: 'you', queue: 'operations' });
        for (const s of r.staff) if (s.queue !== 'operations') count({ t: 'staff.assign', staff: s.id, queue: 'operations' });
      }
      if (can({ t: 'research.boost' }) && count({ t: 'research.boost' })) run.research.boosts += 1;
      // Salaries are charged in the tick below, with the bills.
      run.growthSpend += payroll(w());
      run.research.spend += payroll(w());
    }

    // Play.
    if (w().speed === 0) count({ t: 'speed', speed: 1 });
    const lifetimeBefore = w().lifetimeEarnings;
    run.scripts.fees += automationFee(g); // charged in the tick, at the hour's level
    const events = tick(g);
    opts.events?.(events, g);
    for (const e of events) {
      if (e.t === 'server.failed' && e.cause === 'heat') run.heatFailures += 1;
      else if (e.t === 'contract.cancelled') run.cancelled += 1;
      else if (e.t === 'script.learned') run.scripts.learnedAt[e.script] ??= w().tick;
      else if (e.t === 'lights.out') run.scripts.lightsOutAt ??= w().tick;
    }
    // The day's tally for Hands-off was taken in the tick that ended the day (DESIGN §28.3): add it to its era's.
    const last = w().automation.last;
    if (w().tick % B.time.ticksPerDay === 0 && last) {
      const era = effectiveEra(w()) - 1;
      run.scripts.chores[era] = (run.scripts.chores[era] ?? 0) + last.chores;
      run.scripts.byScripts[era] = (run.scripts.byScripts[era] ?? 0) + last.byScripts;
    }
    watch?.tick?.(g);
    run.gross += w().lifetimeEarnings - lifetimeBefore;
    if (opts.trace && w().tick % B.time.ticksPerDay === 0) opts.trace(g);
    {
      const m = mods();
      const alloc = allocate(g, m);
      run.use.installed += alloc.available;
      run.use.used += alloc.load;
      if (alloc.servedIds.length < w().contracts.active.length) run.shortHours += 1;
      if (alloc.stranded.length > 0) run.strandedHours += 1;
      const anchor = anchorOf(w());
      if (anchor) {
        run.anchorGross += effectivePay(anchor, m, w()) * (alloc.fraction[anchor.id] ?? 0);
        run.anchorPeak = Math.max(run.anchorPeak, anchor.compute);
        if (anchor.host !== null) run.anchorHosted ??= w().tick;
      }
      for (const site of w().sites) run.siteElectricity += siteCostPerHour(w(), site, m); // part of energy.last.bill (AU2)
    }
    for (const id of w().progress.tech) {
      if (techAtHourStart.includes(id)) continue;
      run.techAt[id] ??= w().tick;
      // Learned with experience still short: research made the difference (an era move's gift has a ratio < 1).
      const def = techDef(id);
      if (def.exp !== 'kit' && w().progress.exp[def.exp] < def.need && techRatio(w(), id) >= 1) run.research.byResearch += 1;
    }
    run.electricity += w().energy.last.bill; // v0.8: the real bill after the tariff and batteries (DESIGN §22)
    if (run.firstServed === undefined && w().lifetimeEarnings > 0) run.firstServed = w().tick;
    if (run.at25k === undefined && w().lifetimeEarnings >= 25_000) run.at25k = w().tick;
    if (run.at1M === undefined && w().lifetimeEarnings >= B.economy.winLifetime) {
      run.at1M = w().tick;
      run.energySavedAt1M = w().energy.saved;
      run.electricityAt1M = run.electricity;
      run.siteElectricityAt1M = run.siteElectricity;
      run.at1MShares = {
        electricity: run.electricity / Math.max(1, run.gross),
        sites: run.siteElectricity / Math.max(1, run.gross),
        upgrades: run.upgradeSpend / Math.max(1, run.gross),
        growth: (run.upgradeSpend + run.growthSpend) / Math.max(1, run.gross),
        service: run.serviceSpend / Math.max(1, run.gross),
        research: run.research.spend / Math.max(1, run.gross),
        wornFailures: w().wear.failures,
        meanWear: meanWear(),
      };
      count({ t: 'keepPlaying' });
    }
    if (w().status === 'bankrupt') {
      run.bankruptAt = w().tick;
      break;
    }
  }
  const end = w();
  run.endLifetime = end.lifetimeEarnings;
  run.completed = end.contracts.completed;
  run.energySaved = end.energy.saved;
  run.batteries = ents().filter((e) => e.kind === 'battery').length;
  run.solarLevel = end.progress.upgrades.solar;
  run.wornFailures = end.wear.failures;
  run.endReputation = end.reputation;
  run.ddosAttacks = end.ddos.attacks;
  run.ddosRepelled = end.ddos.repelled;
  run.research.staffAtEnd = end.research.staff.length;
  run.scripts.automationAtEnd = automationLevel(end);
  run.research.financeDone = end.research.finance.length;
  return run;
}

/**
 * Between companies: buy the first affordable perk in priority order until the ◆ run out. Pay and
 * goal perks first, as a person would; "cheapest first" spent everything on small start bonuses.
 */
export function spendPoints(g: Game, opts: BotOptions): void {
  /** The node to buy for `id` now: itself, or the nearest missing ancestor. */
  const step = (id: PerkId): PerkId => {
    const parent = perkParent(id);
    return parent && !perkReachable(g, id) ? step(parent) : id;
  };
  for (;;) {
    const next = PERK_PRIORITY.map(step).find((id) => check(g, { t: 'perk.buy', id }) === null);
    if (!next) return;
    const c: Command = { t: 'perk.buy', id: next };
    if (!apply(g, c).ok) return;
    opts.watch?.command?.(c, g);
  }
}

/** Plays up to opts.runs companies on one profile. Deterministic per seed. */
export function runProfile(seed: number, opts: BotOptions): Run[] {
  const runs: Run[] = [];
  const g = createGame(seed, undefined, { location: opts.location ?? 'hometown' }); // your friend's MMO is waiting (DESIGN §28.2.2)
  for (let i = 1; i <= opts.runs; i++) {
    const last = i === opts.runs;
    const run = playCompany(g, seed, i, opts, !last);
    runs.push(run);
    if (last || run.soldAt === undefined) break;
    opts.watch?.sold?.(g);
    spendPoints(g, opts);
    const found: Command = { t: 'company.found', location: opts.location ?? 'hometown' };
    if (!apply(g, found).ok) break;
    opts.watch?.command?.(found, g);
    opts.watch?.founded?.(g);
  }
  return runs;
}

/** One company, never sold. */
export function runSeed(seed: number, days: number): Run {
  const first = runProfile(seed, { days, runs: 1, rebirthAt: Infinity })[0];
  if (!first) throw new Error('no run');
  return first;
}
