// Headless balance simulator (spec §13, DESIGN §10, §13.10). A simple bot plays each seed and we
// report when it reaches the pacing milestones. v0.2: it buys upgrades (v2.0: it moves through the eras
// when their goals are met, and tech comes by itself), and with
// --runs N it sells the company at --rebirthAt, buys perks and founds the next one. v0.3 (M20): it
// defends against DDoS and expands racks when the room is full. v0.9 (DESIGN §23.5): it runs a game
// studio: builds a cabled dev cluster per project, releases, scales each game's cluster to its
// players, ships DLC and updates when games fade, and retires dead ones; contracts fill the gaps.
// v1.0 (DESIGN §24.4): it markets games close to release without overpromising, runs live events,
// plans capacity for holidays and steers clear of hot rival genres.
// Usage: npm run sim [-- --seeds 20 --days 2000 --runs 3 --rebirthAt 300000]
// Imports only the pure core: no DOM, no randomness outside the seeded RNG.
import { defenceOf, filteredStrength, publicCompute } from '../src/sim/ddos';
import * as actions from '../src/actions';
import { fitsIn, buyPerkError, buyUpgradeError, expandRackError, salePoints, repairCost, takeLoanError, serviceRackCost, marketProjectError, startEventError, startContentError, startGameError, partOpen, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { allocate, contractSlots, roleCompute } from '../src/sim/contracts';
import { perkParent, perkReachable } from '../src/sim/skilltree';
import { cablesOf, clusters, linkError, mainClusterFor, portsOf, rawClusterCompute } from '../src/sim/network';
import { campaignCost, foundStudio, devRate, eventCost, expectedBar, expectedQuality, hourlyPerPlayer, hypeAfter, gameCapacity, gameDemand, hostCluster, liveTask, openGenres, progressOf, sizeOpen } from '../src/sim/studio';
import { mods, placedStats, priceOf, serverStats, upgradePrice } from '../src/sim/modifiers';
import { advanceEraError, availability, goalsMet, moveCost, nextTier, siteEra, techReady, tierGoals } from '../src/sim/progression';
import { moduleCost, openLocations, siteCostPerHour, siteOpenCost, sitePue, siteServiceCost } from '../src/sim/sites';
import { capacityOf, drawOf, serverWatts } from '../src/sim/power';
import { electricityRate } from '../src/sim/energy';
import { tick as simTick } from '../src/sim/tick';
import { holidayAt, nextHoliday } from '../src/sim/calendar';
import {
  createInitialState,
  DEFAULT_BUILD,
  entityAt,
  findEntity,
  SIZE_IDS,
  CAMPAIGN_IDS,
  type AccelId,
  type CpuId,
  type MemId,
  type PartSlot,
  type PsuId,
  type ServerBuild,
  UPGRADE_IDS,
  type EntityKind,
  type GameState,
  type Genre,
  type LiveGame,
  type Project,
  type Role,
  type Task,
  type TechId,
  type Course,
  TECH_IDS,
  AUTOPILOT_IDS,
  type LocationId,
  LOCATION_IDS,
  type PerkId,
  type ServerKind,
} from '../src/state';


/**
 * Rebuild step 0.3 (docs/ARCHITECTURE.md): a listener for every action the bot calls and every tick it
 * plays, so tools/golden-record.ts can log a trace without a second copy of the bot. Off by default;
 * the bot's own behaviour never depends on it.
 */
export interface BotHook {
  action(name: string, before: GameState, args: readonly unknown[], result: ActionResult): void;
  tick(before: GameState, after: GameState): void;
}
let hook: BotHook | null = null;
export function setBotHook(h: BotHook | null): void {
  hook = h;
}
function hooked<A extends unknown[]>(name: string, fn: (s: GameState, ...args: A) => ActionResult): (s: GameState, ...args: A) => ActionResult {
  return (s, ...args) => {
    const r = fn(s, ...args);
    hook?.action(name, s, args, r);
    return r;
  };
}
const acceptOffer = hooked('acceptOffer', actions.acceptOffer);
const addServer = hooked('addServer', actions.addServer);
const advanceEra = hooked('advanceEra', actions.advanceEra);
const answerCall = hooked('answerCall', actions.answerCall);
const setAutopilot = hooked('setAutopilot', actions.setAutopilot);
const setCourse = hooked('setCourse', actions.setCourse);
const expandSite = hooked('expandSite', actions.expandSite);
const openSite = hooked('openSite', actions.openSite);
const serviceSite = hooked('serviceSite', actions.serviceSite);
const setSiteHost = hooked('setSiteHost', actions.setSiteHost);
const buyPerk = hooked('buyPerk', actions.buyPerk);
const buyUpgrade = hooked('buyUpgrade', actions.buyUpgrade);
const expandRack = hooked('expandRack', actions.expandRack);
const expandRoom = hooked('expandRoom', actions.expandRoom);
const foundCompany = hooked('foundCompany', actions.foundCompany);
const placeEntity = hooked('placeEntity', actions.placeEntity);
const repairServer = hooked('repairServer', actions.repairServer);
const sellCompany = hooked('sellCompany', actions.sellCompany);
const sellEntity = hooked('sellEntity', actions.sellEntity);
const takeLoan = hooked('takeLoan', actions.takeLoan);
const serviceRack = hooked('serviceRack', actions.serviceRack);
const cutCable = hooked('cutCable', actions.cutCable);
const linkNodes = hooked('linkNodes', actions.linkNodes);
const releaseProject = hooked('releaseProject', actions.releaseProject);
const retireGame = hooked('retireGame', actions.retireGame);
const marketProject = hooked('marketProject', actions.marketProject);
const startEvent = hooked('startEvent', actions.startEvent);
const setClusterTask = hooked('setClusterTask', actions.setClusterTask);
const startContent = hooked('startContent', actions.startContent);
const startGame = hooked('startGame', actions.startGame);
const setRackBuild = hooked('setRackBuild', actions.setRackBuild);
function tick(s: GameState): ReturnType<typeof simTick> {
  const r = simTick(s);
  hook?.tick(s, r.state);
  return r;
}

const B = BALANCE;
const RESERVE = 300; // cash the bot always keeps
/** v0.9 (B12): plus this many hours of its current electricity bill, so a big studio can't run dry. */
const RESERVE_HOURS = 24;
/** Grow a studio cluster only with this many times the next server's price spare. */
const GROW_HEADROOM = 1.5;
/** The bot saves for its next upgrade only while it costs at most this share of lifetime earnings. */
const SAVE_SHARE = 0.1;
/** Patch a game while its quality is below this, at most MAX_UPDATES times (each update adds quality for good). */
const UPDATE_BELOW = 60;
const MAX_UPDATES = 3;
/** Shrink a live cluster after launch day once its capacity exceeds this many times its evening demand. */
const SHRINK_ABOVE = 2.2;
const HOT = B.heat.warn; // §13: add cooling whenever a rack tile goes over 35°C
/** v0.8 (DESIGN §22.7): add a Battery Bank while peak draw covers one more battery's rate, with this many times its price spare. */
const BATTERY_HEADROOM = 4;
/** The kit waits for this tier: bought at Tier 2 it took cash from growth when cash is tightest (B11). */
const ENERGY_FROM_TIER = 3;
/** Keep Firewalls covering this share of public compute, or the announced attack if bigger (DESIGN §15.2). */
const DEFEND_SHARE = 0.8;
/** v2.0: start saving for an era's move once spare cash reaches this share of its price. */
const SAVE_FROM = 0.25;
const UPGRADE_HEADROOM = 2; // B12 (was 3: with the studio spending first, the bot almost never bought upgrades). buy the cheapest open upgrade once cash − reserve ≥ 3 × its price (M20's 1.5 chased a share diluted by post-$1M income)
/** v0.9 studio (DESIGN §23.5): a dev cluster should finish its project in about this many ticks. */
const DEV_TICKS = 36;
/** Release once polished this far (or once it's been in development DEV_PATIENCE ticks past 100%). */
const RELEASE_AT = 1.2;
const DEV_PATIENCE = 48;
/** Keep a game's capacity this far above its evening demand. */
const LIVE_HEADROOM = 1.15;
/** Start a game only with this many times its budget spare; ship a DLC once freshness falls below FADE_AT. */
const GAME_HEADROOM = 2;
const FADE_AT = 0.5;
/** At most this many DLCs per game, each only when its expected sales cover DLC_PAYBACK × its budget (DLC fatigue, B12). */
const MAX_DLCS = 4;
/** v2.1 (B15): an MMO's expansions grow its world for good, so while the next era still wants more peak players it gets up to this many (a person would ship a fifth before getting stuck below that goal). */
const MAX_DLCS_GROWING = 8;
const DLC_PAYBACK = 1;
/** Retire a game once it's below this share of its peak and has had its DLCs. */
/** Retire a game once it earns less than its servers' electricity (after launch day). */
const RETIRE_MARGIN = 1;
/** Sell an idle contract rack while spare contract compute exceeds this many times contract demand (plus a floor). */
const IDLE_SELL_ABOVE = 2;
const IDLE_FLOOR = 40;
/** Servers added per task per tick, so one tick can't spend everything. */
const GROW_PER_TICK = 6;
const SERVER_PREFERENCE: ServerKind[] = ['blade', 'pro', 'basic', 'tower'];

/** v2.0 sites (DESIGN §25.5): service under this health; grow or open with this many times the price spare; at most SITE_MAX. */
const SITE_SERVICE_AT = 0.6;
/** v2.0 the course the bot steers by in Autonomy (DESIGN §25.6). */
const BOT_COURSE: Course = 'grow';
const SITE_HEADROOM = 2;
const SITE_MAX = 3;
const SITE_GOAL_HEADROOM = 1.2;

/** The cheapest climate to run a site in. */
/** True while the given era asks for more sites than the company has. */
function siteGoalOf(s: GameState, era: number): boolean {
  return s.sites.length < ((B.progression.eras[era - 1]?.goals as { sites?: number } | undefined)?.sites ?? 0);
}

function bestSiteLocation(s: GameState): LocationId | undefined {
  const cost = (l: LocationId) => sitePue(l) * B.locations[l].electricityMult;
  return [...openLocations(s)].sort((a, b) => cost(a) - cost(b))[0];
}

/** A game's evening demand (the bot sizes capacity for the evening crowd). */
function eveningDemandOf(g: LiveGame): number {
  return gameDemand(g, B.studio.live.eveningFrom);
}

/** v2.0 (DESIGN §25.4): what holds servers now: a rack once the Garage's kit is in, else a wire shelf. */
function holderKind(s: GameState): EntityKind {
  return availability(s, 'rack').ok ? 'rack' : 'shelf';
}

/** The cheapest server a holder takes: the one the bot always buys when nothing better is affordable. */
function baseKind(holder: EntityKind): ServerKind {
  return holder === 'rack' ? 'basic' : 'tower';
}

/** v2.0: the small fan of the era: a Fan Wall once learned, else a Box Fan. */
function fanKind(s: GameState): EntityKind {
  return availability(s, 'fanWall').ok ? 'fanWall' : 'boxFan';
}
/**
 * Service a rack once its most worn working server reaches this wear, with SERVICE_HEADROOM × the cost
 * spare (DESIGN §18.5). v2.1 (B15): the most worn, not the average (an 8- or 12-slot rack's average
 * hid servers already failing), and upkeep is paid from spare cash even while saving for a move.
 */
const SERVICE_AT = 0.5;
const SERVICE_HEADROOM = 2;
/** v1.0 (DESIGN §24.4): market a game once it is this many ticks from release; keep the hype's bar this far under the expected quality (the review roll is ±8). */
const MARKET_LEAD = 24;
const HYPE_MARGIN = 8;
/** Run a campaign or a live event only with this many times its price spare. */
const LIVE_OPS_HEADROOM = 3;
/** Live events only on a game rated at least this. */
const EVENT_MIN_SENTIMENT = 55;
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
  /** v2.0 tick each tech was learned (DESIGN §25.2). */
  techAt: Partial<Record<TechId, number>>;
  firstServed?: number;
  /** The first fan of any kind (in v2.0 a Basement Box Fan), and the first Fan Wall. */
  firstFan?: number;
  firstFanWall?: number;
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
  /** v2.1 (B15): era moves, sites opened and modules added. With upgrades, v2.0's money sink. */
  growthSpend: number;
  /** v2.1: the remote sites' part of the electricity bill (the rest is HQ's). */
  siteElectricity: number;
  siteElectricityAt1M?: number;
  /** Electricity, gross and upgrade spend up to $1M lifetime: the shares the targets mean (DESIGN §13.10). */
  at1MShares?: { electricity: number; sites: number; upgrades: number; growth: number; service: number; wornFailures: number; meanWear: number };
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
  /** v0.9 game revenue, games released, DLCs and updates shipped, games retired, fans at the end. */
  gamesGross: number;
  /** v1.0 marketing and live-event spend, events run, overhyped launches, Game of the Year wins and nominations. */
  marketingSpend: number;
  eventSpend: number;
  events: number;
  overhyped: number;
  awardsWon: number;
  awardsNominated: number;
  awardsYears: number;
  games: number;
  dlcs: number;
  updates: number;
  retired: number;
  fans: number;
  firstRelease?: number;
  /** Compute-hours by role over the run: installed (online) and used (contracts served, players served, dev work). */
  use: Record<Role, { installed: number; used: number }>;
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
  /** Called once a day with the state, for debugging a seed. */
  trace?: (s: GameState) => void;
}

function strArg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
}

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
}

/** Compute the bot has bought on contract racks (servers that work or will come back), with upgrades. */
function installedCompute(s: GameState): number {
  const m = mods(s);
  let total = 0;
  for (const e of s.entities) {
    if (!e.slots || e.task) continue;
    for (const sv of e.slots) if (sv && sv.status !== 'failed') total += placedStats(s, sv.kind, e, m).compute;
  }
  return total;
}

/** Parts the bot fits to a new rack, best first per slot and role (DESIGN §17.4, §23.4). */
const PART_PREF: Record<PartSlot, Partial<Record<Role, string[]>>> = {
  cpu: { contracts: ['manyCore', 'highClock'], dev: ['manyCore', 'highClock'], live: ['manyCore', 'highClock'] },
  mem: { dev: ['highMem'], live: ['highMem'] },
  accel: { dev: ['gpu'] },
  psu: { contracts: ['titanium'], dev: ['titanium'], live: ['titanium'] },
};

function botBuild(s: GameState, role: Role): ServerBuild {
  const pick = (slot: PartSlot) => (PART_PREF[slot][role] ?? []).find((id) => partOpen(s, slot, id));
  return {
    cpu: (pick('cpu') ?? DEFAULT_BUILD.cpu) as CpuId,
    mem: (pick('mem') ?? DEFAULT_BUILD.mem) as MemId,
    accel: (pick('accel') ?? DEFAULT_BUILD.accel) as AccelId,
    psu: (pick('psu') ?? DEFAULT_BUILD.psu) as PsuId,
  };
}

/** The genre to make next: the trending one if it's open, else the open genre with the best audience × pay. */
function chooseGenre(s: GameState): Genre {
  const open = openGenres(s);
  // v1.0 (DESIGN §24.3): announced and hot rival games count against their genre, like reading the Market card.
  const rivals = (g: Genre) => s.studio.rivals.games.filter((r) => r.genre === g).reduce((m, r) => m * (1 - B.studio.rivals.steal * (r.quality / 100)), 1);
  if (open.includes(s.studio.trend) && rivals(s.studio.trend) === 1) return s.studio.trend;
  const value = (g: Genre) => B.studio.genres[g].audience * B.studio.genres[g].payPerCompute * rivals(g) * (g === s.studio.trend ? B.studio.live.trendMult : 1);
  return [...open].sort((a, b) => value(b) - value(a))[0] ?? 'puzzle';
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

/** v0.9: the nearest free rack-column tile within `reach` of (x, y), for racks cabled to a hub (DESIGN §23.5). */
function freeTileNear(s: GameState, x: number, y: number, reach: number): { x: number; y: number } | null {
  for (let r = 1; r <= reach; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const tx = x + dx;
        const ty = y + dy;
        if (tx >= 0 && ty >= 0 && tx < s.roomCols && ty < s.roomRows && !coolingColumn(tx) && !entityAt(s, tx, ty)) return { x: tx, y: ty };
      }
  return null;
}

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
  const run: Run = { seed, run: runNo, tierAt: [], techAt: {}, points: 0, electricity: 0, gross: 0, upgradeSpend: 0, growthSpend: 0, siteElectricity: 0, gamesGross: 0, marketingSpend: 0, eventSpend: 0, events: 0, overhyped: 0, awardsWon: 0, awardsNominated: 0, awardsYears: 0, games: 0, dlcs: 0, updates: 0, retired: 0, fans: 0, use: { contracts: { installed: 0, used: 0 }, dev: { installed: 0, used: 0 }, live: { installed: 0, used: 0 } }, serviceSpend: 0, wornFailures: 0, loans: 0, energySaved: 0, batteries: 0, solarLevel: 0, ddosAttacks: 0, ddosRepelled: 0, payPerCompute: [], endLifetime: 0 };
  const apply = (r: ActionResult): boolean => {
    if (r.ok) s = r.state;
    return r.ok;
  };
  /** v2.0: cash put aside for the next era's move once its goals are met (DESIGN §25.1). */
  let saving = 0;
  const spare = () => s.cash - RESERVE - RESERVE_HOURS * s.energy.lastBill;
  const afford = (cost: number) => spare() - saving >= cost;
  const place = (kind: EntityKind, want: 'rack' | 'cooling'): boolean => {
    if (!afford(priceOf(s, kind))) return false;
    let tile = freeTile(s, want);
    if (!tile && apply(expandRoom(s))) tile = freeTile(s, want);
    if (!tile) return false;
    const ok = apply(placeEntity(s, kind, tile.x, tile.y));
    if (ok && kind === 'fanWall') {
      run.firstFan ??= s.tick;
      run.firstFanWall ??= s.tick;
    }
    if (ok && kind === 'pdu') run.firstPdu ??= s.tick;
    return ok;
  };
  /** Makes sure `watts` more fits: a Substation when licensed and affordable, else a PDU. */
  /** A contract rack with a free slot: an existing one, a grown one when the room is full, or a new one. */
  const rackFor = (): GameState['entities'][number] | undefined => {
    const holder = holderKind(s);
    const free = s.entities.find((e) => e.kind === holder && e.slots?.includes(null) && !e.task);
    if (free) return free;
    if (!freeTile(s, 'rack')) {
      // Out of floor: growing a rack of this job is cheaper per slot than more room (DESIGN §14.1).
      const grow = s.entities.find((e) => e.slots && !e.task && !expandRackError(s, e.id));
      if (grow && apply(expandRack(s, grow.id))) {
        run.firstRackExpand ??= s.tick;
        return s.entities.find((e) => e.id === grow.id);
      }
    }
    if (!place(holder, 'rack')) return undefined;
    const rack = s.entities[s.entities.length - 1];
    // An empty rack refits for free: give it the parts contracts want (DESIGN §17.4).
    if (rack) apply(setRackBuild(s, rack.id, botBuild(s, 'contracts')));
    return s.entities.find((e) => e.id === rack?.id);
  };
  const ensurePower = (watts: number): boolean => {
    if (drawOf(s) + watts <= capacityOf(s)) return true;
    if (availability(s, 'substation').ok && afford(priceOf(s, 'substation')) && place('substation', 'rack')) return true;
    return place('pdu', 'rack');
  };
  /**
   * v0.9: one more server for `task`'s cluster (DESIGN §23.5): a free slot in it, else a new rack
   * cabled onto it (or put on the task when the task has no cluster yet). A rack that can't be cabled
   * in stays on contracts, which still helps.
   */
  /** What the bot keeps aside for its next upgrade: the cheapest open one, while it is cheap (B12). */
  const nextUpgradeSaving = (): number => {
    const open = UPGRADE_IDS.filter((id) => !buyUpgradeError(s, id) || buyUpgradeError(s, id)?.startsWith('Not enough cash')).filter((id) => upgradeOpenForBot(id));
    const cheapest = Math.min(...open.map((id) => upgradePrice(s, id)));
    // Only save for upgrades that are cheap next to what the company has earned: big late ones would freeze growth.
    return Number.isFinite(cheapest) && cheapest <= SAVE_SHARE * s.lifetimeEarnings ? cheapest : 0;
  };
  const upgradeOpenForBot = (id: (typeof UPGRADE_IDS)[number]) => !((opts.noEnergy || s.tier < ENERGY_FROM_TIER) && id === 'solar');
  /** The best server for this holder kind that's open and affordable twice over (the cheapest always qualifies). */
  const kindFor = (holder: EntityKind): ServerKind => SERVER_PREFERENCE.find((k) => B.holders[k] === holder && availability(s, k).ok && (k === baseKind(holder) || afford(2 * priceOf(s, k)))) ?? baseKind(holder);
  const growTask = (task: Task, role: Role, urgent = false): boolean => {
    const holder = holderKind(s);
    const kind = kindFor(holder);
    const main = mainClusterFor(s, task);
    // Idle contract racks come first: they're already paid for (DESIGN §23.5).
    const spare = installedCompute(s) - demand(s);
    const idle = clusters(s).filter((c) => c.switches.length === 0 && c.racks.length === 1 && !findEntity(s, c.id)?.task && rawClusterCompute(s, c) > 0 && rawClusterCompute(s, c) <= spare);
    if (!main && idle[0]) return apply(setClusterTask(s, idle[0].id, task));
    // Non-urgent growth leaves the savings for the next upgrade alone (B12), like a player saving up.
    const saving = urgent ? 0 : nextUpgradeSaving();
    if (!afford((main && !urgent ? GROW_HEADROOM : 1) * (priceOf(s, kind) + priceOf(s, holder)) + saving)) return false;
    if (!ensurePower(serverStats(s, kind).watts)) return false;
    const free = main?.racks.map((id) => findEntity(s, id)).find((e) => e?.slots?.includes(null) && fitsIn(e, kind));
    if (free) return apply(addServer(s, free.id, kind));
    if (!main) {
      if (!place(holder, 'rack')) return false;
      const first = s.entities[s.entities.length - 1];
      if (!first) return false;
      apply(setRackBuild(s, first.id, botBuild(s, role)));
      apply(setClusterTask(s, first.id, task));
      return apply(addServer(s, first.id, kind));
    }
    // A star around Network Switches keeps the cluster's diameter, and its overhead, small.
    const reach = B.network.cable.maxTiles;
    const portsFree = (id: number) => cablesOf(s, id).length < portsOf(findEntity(s, id)?.kind ?? 'rack');
    let hub = main.switches.map((id) => findEntity(s, id)).find((e) => e && portsFree(e.id));
    if (!hub) {
      const anchor = findEntity(s, main.switches[main.switches.length - 1] ?? main.racks[0] ?? -1);
      if (!anchor || !availability(s, 'netSwitch').ok || !afford(priceOf(s, 'netSwitch') + priceOf(s, holder))) return false;
      const tile = freeTileNear(s, anchor.x, anchor.y, reach);
      if (!tile || !ensurePower(B.entities.netSwitch.watts) || !apply(placeEntity(s, 'netSwitch', tile.x, tile.y))) return false;
      const sw = s.entities[s.entities.length - 1];
      const into = [...main.switches, ...main.racks].find((id) => !linkError(s, id, sw?.id ?? -1));
      if (!sw || into === undefined || !apply(linkNodes(s, into, sw.id))) return false;
      hub = sw;
    }
    const hubAt = hub;
    const near = idle.map((c) => findEntity(s, c.id)).find((r) => r && !linkError(s, hubAt.id, r.id));
    if (near) return apply(linkNodes(s, hub.id, near.id));
    const tile = freeTileNear(s, hub.x, hub.y, reach);
    if (!tile || !apply(placeEntity(s, holder, tile.x, tile.y))) return false;
    const rack = s.entities[s.entities.length - 1];
    if (!rack) return false;
    apply(setRackBuild(s, rack.id, botBuild(s, role)));
    apply(linkNodes(s, hub.id, rack.id));
    return apply(addServer(s, rack.id, kind));
  };
  /** Grows `task`'s cluster until `enough()` or the cash runs out, a few servers a tick. */
  const growUntil = (task: Task, role: Role, enough: () => boolean, urgent = false): void => {
    for (let i = 0; i < GROW_PER_TICK && !enough(); i++) if (!growTask(task, role, urgent)) break;
  };
  const devCompute = (p: Project) => devRate(s, p, mods(s));
  const capacity = (g: LiveGame) => gameCapacity(s, g, mods(s));
  /** v1.0 (DESIGN §24.2): from the holiday warning to its end, plan for the holiday crowd. */
  const holidaySoon = () => holidayAt(s.tick) !== null || nextHoliday(s.tick).startsAt - s.tick <= B.calendar.warnDays * B.time.ticksPerDay;
  const eveningDemand = (g: LiveGame) => gameDemand(g, B.studio.live.eveningFrom) * (holidaySoon() && !holidayAt(s.tick) ? B.studio.holiday.mult : 1);
  /** The studio's turn (DESIGN §23.5): start, build, release, scale, refresh and retire. */
  const playStudio = (): void => {
    const st = () => s.studio;
    // Start the next game when nothing is in development and cash allows.
    // v2.2 (B16): while the next era still wants releases, one more game than usual (a person would start one).
    const nextEra = nextTier(s);
    const wantsReleases = nextEra !== null && tierGoals(s, nextEra).some((x) => x.kind === 'releases' && !x.met);
    if (!st().projects.some((p) => p.kind === 'game') && st().games.length < s.tier + 1 + (wantsReleases ? 1 : 0)) {
      // A faded game that has had its DLCs gets a sequel; otherwise a new game in the best genre.
      const tired = [...st().games].filter((g) => g.dlcs >= MAX_DLCS && g.freshness < FADE_AT && !st().games.some((x) => x.sequelOf === g.id)).sort((a, b) => b.peak - a.peak)[0];
      const genre = tired?.genre ?? chooseGenre(s);
      const size = [...SIZE_IDS].reverse().find((z) => sizeOpen(s, z) && afford((st().games.length ? GAME_HEADROOM : 1) * B.studio.sizes[z].cost)) ?? null; // the first game starts as soon as its budget is there
      const spec = { genre, size: size ?? 'small', model: 'f2p' as const, ...(tired ? { sequelOf: tired.id } : {}) };
      if (size && !startGameError(s, spec)) apply(startGame(s, spec));
    }
    // Content for fading or badly rated games.
    for (const g of st().games) {
      const D = B.studio.dlc;
      const dlcCost = B.studio.sizes[g.size].cost * D.costFrac;
      const dlcSales = g.players * D.attach * hourlyPerPlayer({ genre: g.genre, model: 'f2p' }, mods(s)) * D.priceHours * D.fatigue ** g.dlcs;
      // v2.0: an MMO expansion grows the world for good, so it's worth shipping before the game fades.
      const grows = B.studio.genres[g.genre].dlcAudience > 0 && g.launchTicks === 0 && g.served >= 1 && g.freshness < 1;
      const nx = nextTier(s);
      const wantsPlayers = nx !== null && tierGoals(s, nx).some((x) => x.kind === 'peakPlayers' && !x.met);
      const dlcCap = B.studio.genres[g.genre].dlcAudience > 0 && wantsPlayers ? MAX_DLCS_GROWING : MAX_DLCS;
      if ((g.freshness < FADE_AT || grows) && g.dlcs < dlcCap && (grows || dlcSales >= DLC_PAYBACK * dlcCost) && !startContentError(s, g.id, 'dlc')) {
        if (afford(GAME_HEADROOM * dlcCost) && apply(startContent(s, g.id, 'dlc'))) run.dlcs += 1;
      } else if (g.quality < UPDATE_BELOW && g.updates < MAX_UPDATES && !startContentError(s, g.id, 'update')) {
        if (apply(startContent(s, g.id, 'update'))) run.updates += 1;
      }
    }
    // Build each project on its own dev cluster; release once polished.
    for (const p of [...st().projects]) {
      const task: Task = { kind: 'dev', id: p.id };
      growUntil(task, 'dev', () => devCompute(p) * DEV_TICKS >= p.need);
      // v1.0: market it in the last stretch, never promising more than the polished game will deliver.
      const rate = devCompute(p);
      if (p.kind === 'game' && rate > 0 && (RELEASE_AT * p.need - p.work) / rate <= MARKET_LEAD) {
        const q = expectedQuality(s, { ...p, work: Math.max(p.work, RELEASE_AT * p.need) });
        for (const id of CAMPAIGN_IDS) {
          const live = s.studio.projects.find((x) => x.id === p.id);
          if (!live || marketProjectError(s, p.id, id)) continue;
          const cost = campaignCost(p.size, id);
          if (expectedBar(hypeAfter(live.hype, id)) > q - HYPE_MARGIN || !afford(LIVE_OPS_HEADROOM * cost)) continue;
          if (apply(marketProject(s, p.id, id))) run.marketingSpend += cost;
        }
      }
      const prog = progressOf(p);
      if (prog >= RELEASE_AT || (prog >= 1 && s.tick - p.startedAt > DEV_TICKS + DEV_PATIENCE)) {
        if (apply(releaseProject(s, p.id)) && p.kind === 'game') {
          run.games += 1;
          run.firstRelease ??= s.tick;
          if (s.studio.games.find((g) => g.title === p.title)?.overhyped) run.overhyped += 1;
        }
      }
    }
    // Scale every live game's cluster to its evening crowd; retire dead games.
    for (const g of [...st().games]) {
      const hostNow = hostCluster(s, g);
      const hostWatts = hostNow ? hostNow.racks.reduce((a, id) => { const r = findEntity(s, id); return a + (r?.slots ?? []).reduce((w, x) => w + (x && (x.status === 'online' || x.status === 'restarting') ? serverWatts(s, x, r ?? { task: undefined }) : 0), 0); }, 0) : 0;
      const unprofitable = g.launchTicks === 0 && g.lastRevenue < RETIRE_MARGIN * hostWatts * electricityRate(mods(s));
      // v2.0: never the company's first MMO while it still has players to lose (DESIGN §25.3).
      const keep = g.id === s.company.flagship && g.players >= 30;
      if (unprofitable && !keep && (g.dlcs >= MAX_DLCS || g.freshness < FADE_AT) && apply(retireGame(s, g.id))) {
        run.retired += 1;
        continue;
      }
      const game = () => s.studio.games.find((x) => x.id === g.id) ?? g;
      if (!hostCluster(s, g)) growTask(liveTask(g), 'live');
      // v1.0 live events: on a well-rated, fully served game, with cash to spare (the crowd needs servers too).
      const cur = game();
      if (cur.launchTicks === 0 && cur.served >= 1 && cur.sentiment >= EVENT_MIN_SENTIMENT && !startEventError(s, cur.id) && afford(LIVE_OPS_HEADROOM * eventCost(cur))) {
        const cost = eventCost(cur);
        if (apply(startEvent(s, cur.id))) {
          run.eventSpend += cost;
          run.events += 1;
        }
      }
      // A lagging game grows without the usual headroom: lag costs players and rating every hour.
      growUntil(liveTask(g), 'live', () => capacity(game()) >= LIVE_HEADROOM * eveningDemand(game()), game().served < 1);
      // After launch day, hand a leaf rack back to contracts when the cluster is far bigger than its crowd.
      const host = hostCluster(s, g);
      if (host && host.racks.length > 1 && game().launchTicks === 0 && game().viralTicks === 0 && capacity(game()) > SHRINK_ABOVE * eveningDemand(game())) {
        const leaf = host.racks.map((id) => findEntity(s, id)).find((r) => r && cablesOf(s, r.id).length === 1);
        const cable = leaf ? cablesOf(s, leaf.id)[0] : undefined;
        if (leaf && cable && apply(cutCable(s, cable.id))) apply(setClusterTask(s, leaf.id, null));
      }
    }
  };

  const total = opts.days * B.time.ticksPerDay;
  for (let t = 0; t < total; t++) {
    // Tech can arrive in an action too: an era move grants every earlier era's tech (TE2), and Patents'.
    const hourStart = s;
    {
      // Save for the move only once it is within reach: saving from far away starved growth.
      const nx = nextTier(s);
      saving = nx !== null && goalsMet(s, nx) && spare() >= SAVE_FROM * moveCost(nx) ? moveCost(nx) : 0;
      // Likewise for a site the next era asks for (Global needs two).
      if (nx !== null && siteGoalOf(s, nx) && techReady(s, 'sites') && spare() >= SAVE_FROM * siteOpenCost(s)) saving = siteOpenCost(s);
    }
    // 0a. Sell the company (DESIGN §13.10).
    if (sell && s.lifetimeEarnings >= opts.rebirthAt && apply(sellCompany(s))) {
      run.soldAt = s.tick;
      run.points = salePoints(s);
      break;
    }

    // 0a2. Bank (DESIGN §19.3): with --loans, borrow whenever the bank will lend (BK2 repays from
    // earnings, so the only risk is cash flow).
    if (opts.loans && !takeLoanError(s) && apply(takeLoan(s))) run.loans += 1;

    // 0b. v2.0 eras (DESIGN §25.1): make the move as soon as the goals are met and cash covers it with the reserve.
    {
      const next = nextTier(s);
      const where = next !== null && siteEra(next) ? bestSiteLocation(s) : undefined;
      if (next !== null && !advanceEraError(s, where) && spare() >= moveCost(next) && apply(advanceEra(s, where))) {
        run.tierAt.push(s.tick);
        run.growthSpend += moveCost(next);
        saving = 0;
      }
    }
    if (availability(s, 'ups').ok && !s.entities.some((e) => e.kind === 'ups') && ensurePower(B.entities.ups.watts)) place('ups', 'rack');

    // 0b2. DDoS defence: Firewalls until they cover most of the public compute or the announced attack.
    if (availability(s, 'firewall').ok) {
      for (let guard = 0; guard < 10; guard++) {
        const m = mods(s);
        const incoming = s.ddos.incoming ? filteredStrength(s.ddos.incoming.strength, m) : 0;
        if (defenceOf(s) >= Math.max(incoming, DEFEND_SHARE * publicCompute(s, m))) break;
        if (!ensurePower(B.entities.firewall.watts) || !place('firewall', 'rack')) break;
      }
    }

    // 0c. Upgrades: the cheapest open one while cash covers it UPGRADE_HEADROOM times over.
    for (let guard = 0; guard < UPGRADE_IDS.length; guard++) {
      const open = UPGRADE_IDS.filter((id) => !buyUpgradeError(s, id) && upgradeOpenForBot(id)).sort((a, b) => upgradePrice(s, a) - upgradePrice(s, b))[0];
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

    // 0c2b. v2.0 autopilots (DESIGN §25.6): switch each on once learned; in Autonomy pick the Grow course.
    for (const id of AUTOPILOT_IDS) if (techReady(s, id) && !s.company.autopilots[id]) apply(setAutopilot(s, id, true));
    if (techReady(s, 'directives') && s.company.course === null) apply(setCourse(s, BOT_COURSE));
    if (s.story.call) apply(answerCall(s, 1)); // the safe answer: the bot never takes a risk on a story card

    // 0c3. v2.0 remote sites (DESIGN §25.5): host the game short of servers, service worn sites, grow
    // a site whose game still lags, and open the next site in the cheapest climate when cash allows.
    if (techReady(s, 'sites')) {
      const m = mods(s);
      const short = (g: LiveGame) => eveningDemandOf(g) * LIVE_HEADROOM - gameCapacity(s, g, m);
      for (const site of s.sites) {
        const serviceCost = siteServiceCost(site);
        if (site.health < SITE_SERVICE_AT && spare() >= SERVICE_HEADROOM * serviceCost && apply(serviceSite(s, site.id))) run.serviceSpend += serviceCost;
        const want = [...s.studio.games].sort((a, b) => short(b) - short(a))[0];
        const current = s.studio.games.find((g) => g.id === site.host);
        if (want && (!current || short(current) < 0) && short(want) > 0 && site.host !== want.id) apply(setSiteHost(s, site.id, want.id));
        const hosted = s.studio.games.find((g) => g.id === site.host);
        const module = moduleCost(site);
        if (hosted && short(hosted) > 0 && afford(SITE_HEADROOM * module) && apply(expandSite(s, site.id))) run.growthSpend += module;
      }
      const loc = bestSiteLocation(s);
      // Save harder for a site the next era asks for (Global needs two).
      const nx = nextTier(s);
      const siteGoal = nx !== null && siteGoalOf(s, nx);
      const canOpen = siteGoal ? spare() >= SITE_GOAL_HEADROOM * siteOpenCost(s) : afford(SITE_HEADROOM * siteOpenCost(s));
      const openCost = siteOpenCost(s);
      if (loc && s.sites.length < SITE_MAX && canOpen && apply(openSite(s, loc))) run.growthSpend += openCost;
    }

    // 0d. Service racks whose most worn working server reaches SERVICE_AT, with cash for it twice over.
    for (const e of s.entities) {
      const working = (e.slots ?? []).filter((x) => x !== null && x.status !== 'failed' && x.status !== 'repairing');
      if (!working.length || Math.max(...working.map((x) => x?.wear ?? 0)) < SERVICE_AT) continue;
      const cost = serviceRackCost(s, e.id);
      if (spare() >= SERVICE_HEADROOM * cost && apply(serviceRack(s, e.id))) run.serviceSpend += cost;
    }

    // 1. Repair failed servers.
    for (const e of s.entities) {
      e.slots?.forEach((sv, i) => {
        if (sv?.status === 'failed' && spare() >= repairCost(s, sv.kind)) apply(repairServer(s, e.id, i));
      });
    }

    // 1a. Sell one idle contract rack a tick when contracts need far less compute (retired games leave racks behind).
    {
      const spare = installedCompute(s) - demand(s);
      if (spare > IDLE_SELL_ABOVE * demand(s) + IDLE_FLOOR) {
        const idleRack = s.entities.find((e) => e.slots && !e.task && cablesOf(s, e.id).length === 0 && e.slots.some((x) => x) && rawClusterCompute(s, { id: e.id, racks: [e.id], switches: [], diameter: 0 }) <= spare - IDLE_FLOOR);
        if (idleRack) apply(sellEntity(s, idleRack.id));
      }
    }

    // 1b. The studio comes first (DESIGN §23.5): contracts get what it leaves.
    playStudio();

    // 2. Accept the most profitable offer it can serve with spare compute plus what it can afford now.
    if (s.contracts.length < contractSlots(s)) {
      const spare = installedCompute(s) - demand(s);
      const holder = holderKind(s);
      const perServer = priceOf(s, baseKind(holder)) + priceOf(s, holder) / B.entities[holder].slots;
      const buyable = Math.floor(Math.max(0, s.cash - RESERVE) / perServer) * serverStats(s, baseKind(holder)).compute;
      const best = [...s.offers]
        .filter((o) => o.compute <= spare + buyable)
        .sort((a, b) => b.payPerTick * b.duration - a.payPerTick * a.duration)[0];
      if (best && apply(acceptOffer(s, best.id))) run.payPerCompute.push(best.payPerTick / best.compute);
    }

    // 3. Buy servers until installed compute covers demand: the best kind it can afford twice over.
    for (let guard = 0; guard < 20 && installedCompute(s) < demand(s); guard++) {
      const kind = kindFor(holderKind(s));
      if (!afford(priceOf(s, kind))) break;
      if (!ensurePower(serverStats(s, kind).watts)) break;
      const rack = rackFor();
      if (!rack || !apply(addServer(s, rack.id, kind))) break;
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
      const fan = fanKind(s);
      if (spot && afford(priceOf(s, fan)) && ensurePower(B.entities[fan].watts)) {
        if (apply(placeEntity(s, fan, spot.x, spot.y))) {
          run.firstFan ??= s.tick;
          if (fan === 'fanWall') run.firstFanWall ??= s.tick;
        }
      } else if (!spot && fanKind(s) === 'fanWall' && s.entities.some((e) => e.kind === 'boxFan' && Math.abs(e.x - hot.x) <= 1 && Math.abs(e.y - hot.y) <= 1)) {
        // v2.0: swap a Box Fan for a Fan Wall once the heat has taught you one.
        const box = s.entities.find((e) => e.kind === 'boxFan' && Math.abs(e.x - hot.x) <= 1 && Math.abs(e.y - hot.y) <= 1);
        if (box && afford(priceOf(s, 'fanWall')) && ensurePower(B.entities.fanWall.watts)) {
          const before = s;
          if (!apply(sellEntity(s, box.id)) || !apply(placeEntity(s, 'fanWall', box.x, box.y))) s = before;
          else run.firstFanWall ??= s.tick;
        }
      } else if (!spot && availability(s, big).ok && ensurePower(B.entities[big].watts)) {
        const small = s.entities.find(
          (e) => (e.kind === 'boxFan' || e.kind === 'fanWall' || (big === 'chiller' && e.kind === 'crac')) && Math.abs(e.x - hot.x) <= 1 && Math.abs(e.y - hot.y) <= 1,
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
    run.gamesGross += s.income.games;
    if (opts.trace && s.tick % B.time.ticksPerDay === 0) opts.trace(s);
    {
      const m = mods(s);
      for (const role of ['contracts', 'dev', 'live'] as const) run.use[role].installed += roleCompute(s, role, m);
      run.use.contracts.used += allocate(s, m).used;
      for (const g of s.studio.games) run.use.live.used += Math.min(gameDemand(g, s.tick), gameCapacity(s, g, m));
      for (const p of s.studio.projects) run.use.dev.used += devRate(s, p, m);
      for (const site of s.sites) run.siteElectricity += siteCostPerHour(s, site, m); // part of energy.lastBill (AU2)
    }
    for (const id of s.tech) if (!hourStart.tech.includes(id)) run.techAt[id] ??= s.tick;
    run.electricity += s.energy.lastBill; // v0.8: the real bill after the tariff and batteries (DESIGN §22)
    if (run.firstServed === undefined && s.lifetimeEarnings > 0) run.firstServed = s.tick;
    if (run.at25k === undefined && s.lifetimeEarnings >= 25_000) run.at25k = s.tick;
    if (run.at1M === undefined && s.lifetimeEarnings >= B.economy.winLifetime) {
      run.at1M = s.tick;
      run.energySavedAt1M = s.energy.saved;
      run.electricityAt1M = run.electricity;
      run.siteElectricityAt1M = run.siteElectricity;
      run.at1MShares = {
        electricity: run.electricity / Math.max(1, run.gross),
        sites: run.siteElectricity / Math.max(1, run.gross),
        upgrades: run.upgradeSpend / Math.max(1, run.gross),
        growth: (run.upgradeSpend + run.growthSpend) / Math.max(1, run.gross),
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
  run.fans = s.studio.fans;
  run.awardsYears = s.studio.awards.filter((a) => a.result !== 'none').length;
  run.awardsWon = s.studio.awards.filter((a) => a.result === 'won').length;
  run.awardsNominated = s.studio.awards.filter((a) => a.result === 'nominated').length;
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
  let s = foundStudio(createInitialState(seed, undefined, [], opts.location ?? 'hometown')); // v2.0: the MMO is waiting (DESIGN §25.3)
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
  console.log('\nRun 1 medians vs targets (DESIGN §25.12; the bot plays ~1.3–1.5× faster than a person)');
  console.log(`  first contract served  ${fmt.min(median(pick(firsts, (r) => r.firstServed)))}   (target < 1m)`);
  console.log(`  first fan              ${fmt.day(median(pick(firsts, (r) => r.firstFan)))}   (target D2–3, spec §13: a Box Fan in the Basement)`);
  console.log(`  first fan wall         ${fmt.min(median(pick(firsts, (r) => r.firstFanWall)))}   (learned from hot hours, usable from the Garage, BS1)`);
  const afterGarage = (at?: number, r?: Run) => (at === undefined || r?.tierAt[0] === undefined ? undefined : at - r.tierAt[0]);
  console.log(`  first PDU              ${fmt.min(median(pick(firsts, (r) => r.firstPdu)))}, ${fmt.min(median(pick(firsts, (r) => afterGarage(r.firstPdu, r))))} after the Garage   (target within ~5m of the Garage: PDUs are Garage tech, B15)`);
  const targets = ['8–12m', '30–40m', '55–70m', '75–90m', '110–125m (B16)'];
  for (let i = 0; i < B.progression.eras.length - 1; i++) {
    const at = pick(firsts, (r) => r.tierAt[i]);
    console.log(`  Era ${i + 2} ${B.progression.eras[i + 1]?.name.padEnd(10)}     ${fmt.min(median(at))}   (target ${targets[i] ?? '—'})  reached by ${at.length}/${firsts.length}`);
  }
  for (const id of TECH_IDS) if (B.tech[id].exp !== 'kit') console.log(`  tech ${id.padEnd(14)}    ${fmt.min(median(pick(firsts, (r) => r.techAt[id])))}  learned by ${pick(firsts, (r) => r.techAt[id]).length}/${firsts.length}`);
  console.log(`  $1M lifetime           ${fmt.hr(median(pick(firsts, (r) => r.at1M)))}   (target ~1.8–2.2h; a person 2.5–3h)  reached by ${pick(firsts, (r) => r.at1M).length}/${firsts.length}`);
  const toM = firsts.filter((r) => r.at1MShares);
  console.log(`  electricity share      ${median(toM.map((r) => 100 * (r.at1MShares?.electricity ?? 0)))?.toFixed(1)}% to $1M (sites ${median(toM.map((r) => 100 * (r.at1MShares?.sites ?? 0)))?.toFixed(1)}%), ${median(firsts.map((r) => (100 * r.electricity) / Math.max(1, r.gross)))?.toFixed(1)}% whole run   (target 10–20%)`);
  console.log(`  growth spend share     ${median(toM.map((r) => 100 * (r.at1MShares?.growth ?? 0)))?.toFixed(1)}% to $1M: upgrades ${median(toM.map((r) => 100 * (r.at1MShares?.upgrades ?? 0)))?.toFixed(1)}%, the rest era moves and sites   (target 40–55% to $1M, B8 → B15)`);
  console.log(`  service spend share    ${median(toM.map((r) => 100 * (r.at1MShares?.service ?? 0)))?.toFixed(1)}% to $1M   (target 2–5%, B9)`);
  console.log(`  worn-out failures      ${median(toM.map((r) => r.at1MShares?.wornFailures ?? 0))} by $1M, ${median(firsts.map((r) => r.wornFailures))} whole run   (target: rare for a player who services)`);
  console.log(`  mean server wear       ${median(toM.map((r) => r.at1MShares?.meanWear ?? 0))?.toFixed(2)} at $1M`);
  const util = (role: Role) => median(firsts.map((r) => (100 * r.use[role].used) / Math.max(1, r.use[role].installed)))?.toFixed(0);
  const share = (role: Role) => median(firsts.map((r) => (100 * r.use[role].installed) / Math.max(1, r.use.contracts.installed + r.use.dev.installed + r.use.live.installed)))?.toFixed(0);
  console.log(`  compute use            contracts ${share('contracts')}% of compute, ${util('contracts')}% busy · dev ${share('dev')}%, ${util('dev')}% busy · live ${share('live')}%, ${util('live')}% busy`);
  console.log(`  game income share      ${median(firsts.map((r) => (100 * r.gamesGross) / Math.max(1, r.gross)))?.toFixed(1)}%   (DESIGN §23.5: games lead from Tier 3)`);
  console.log(`  first release          ${fmt.min(median(pick(firsts, (r) => r.firstRelease)))}   games ${median(firsts.map((r) => r.games))}, DLCs ${median(firsts.map((r) => r.dlcs))}, updates ${median(firsts.map((r) => r.updates))}, retired ${median(firsts.map((r) => r.retired))}, fans ${Math.round(median(firsts.map((r) => r.fans)) ?? 0)}`);
  console.log(`  live ops               marketing ${median(firsts.map((r) => (100 * r.marketingSpend) / Math.max(1, r.gross)))?.toFixed(1)}% of gross, events ${median(firsts.map((r) => (100 * r.eventSpend) / Math.max(1, r.gross)))?.toFixed(1)}% (${median(firsts.map((r) => r.events))} run), overhyped launches ${median(firsts.map((r) => r.overhyped))}, Game of the Year ${median(firsts.map((r) => r.awardsWon))} won / ${median(firsts.map((r) => r.awardsNominated))} nominated of ${median(firsts.map((r) => r.awardsYears))} entered   (DESIGN §24.4)`);
  console.log(`  first rack expansion   ${fmt.min(median(pick(firsts, (r) => r.firstRackExpand)))}   (only when out of floor; with Blades the bot rarely is)  by ${pick(firsts, (r) => r.firstRackExpand).length}/${firsts.length}`);
  console.log(`  DDoS repelled          ${median(firsts.map((r) => (100 * r.ddosRepelled) / Math.max(1, r.ddosAttacks)))?.toFixed(0)}% of ${median(firsts.map((r) => r.ddosAttacks))} attacks`);
  const saved = toM.filter((r) => r.energySavedAt1M !== undefined);
  // Solar and batteries only cut HQ's bill, so measure them against HQ's (v2.1).
  console.log(`  energy saved           ${median(saved.map((r) => (100 * (r.energySavedAt1M ?? 0)) / Math.max(1, (r.electricityAt1M ?? 0) - (r.siteElectricityAt1M ?? 0) + (r.energySavedAt1M ?? 0))))?.toFixed(1)}% of HQ's bill to $1M, ${median(firsts.map((r) => (100 * r.energySaved) / Math.max(1, r.electricity - r.siteElectricity + r.energySaved)))?.toFixed(1)}% whole run; ${median(firsts.map((r) => r.batteries))} batteries, solar level ${median(firsts.map((r) => r.solarLevel))} at the end   (target 15–30%, B11)`);
  if (opts.loans) console.log(`  loans taken            ${median(firsts.map((r) => r.loans))} per company`);
  console.log(`  bankruptcies           ${profiles.flat().filter((r) => r.bankruptAt !== undefined).length}/${profiles.flat().length} runs`);

  if (opts.runs > 1) {
    console.log('\nRebirth');
    const sold = firsts.filter((r) => r.soldAt !== undefined);
    console.log(`  ◆ from the first sale  ${median(sold.map((r) => r.points)) ?? '—'}   (target 6–10)  sold ${sold.length}/${firsts.length}`);
    for (let k = 2; k <= opts.runs; k++) {
      const pairs = profiles.map((p) => [p[k - 2], p[k - 1]] as const).filter(([a, b]) => a?.tierAt[2] !== undefined && b?.tierAt[2] !== undefined);
      const speedups = pairs.map(([a, b]) => 100 * (1 - b!.tierAt[2]! / a!.tierAt[2]!));
      console.log(`  run ${k} vs run ${k - 1}: Network era ${median(speedups)?.toFixed(0) ?? '—'}% faster (target 30–40% for run 2), faster on ${speedups.filter((x) => x > 0).length}/${pairs.length} seeds`);
    }
  }
  console.log(`\n(${((performance.now() - started) / 1000).toFixed(1)}s)`);
}

if ((process.argv[1] ?? '').split('\\').join('/').endsWith('tools/balance-sim.ts')) main();
