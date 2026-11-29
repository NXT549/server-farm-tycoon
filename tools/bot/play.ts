// The balance bot on the rebuilt core (rebuild step 5.1, docs/ARCHITECTURE.md Part 3). A statement-for-
// statement port of playCompany in tools/balance-sim.ts: the same decisions in the same order, so the
// golden traces hold. What changed is only how it talks to the game: it reads the World and Derived,
// asks check() what would be accepted, and acts through apply(). Nothing is copied: the core mutates the
// game it owns, so where the legacy bot kept a snapshot (a `for ... of s.sites` loop that went on reading
// the old site after an action replaced the state) this one reads the field it needs before acting.
import {
  AUTOPILOT_IDS,
  BALANCE,
  CAMPAIGN_IDS,
  DEFAULT_BUILD,
  INFRA_IDS,
  SIZE_IDS,
  UPGRADE_IDS,
  perkParent,
  type EntityKind,
  type Genre,
  type LocationId,
  type PartSlot,
  type PerkId,
  type Role,
  type ServerBuild,
  type ServerKind,
} from '../../content/index';
import { apply, check, createGame, derive, entityAt, mainClusterFor, snapshot, tick, type Command, type Entity, type Game, type LiveGame, type Project, type Task } from '../../core/index';
import { portsOf } from '../../core/derived/topology';
import { holidayAt, nextHoliday } from '../../core/queries/calendar';
import { allocate, roleCompute } from '../../core/queries/contracts';
import { defenceOf, filteredStrength, publicCompute } from '../../core/queries/ddos';
import { electricityRate } from '../../core/queries/energy';
import { eraGoals, goalsMet, nextEra } from '../../core/queries/goals';
import { rawClusterCompute } from '../../core/queries/network';
import { capacityOf, drawOf, serverWatts } from '../../core/queries/power';
import { priceOf, repairCostOf, upgradePrice } from '../../core/queries/prices';
import { hasTech, techDef, techRatio } from '../../core/queries/progression';
import { payroll, signingFee, staffCap } from '../../core/queries/research';
import { moveCost, siteEra } from '../../core/queries/progressionActs';
import { fitsIn, serviceRackCost } from '../../core/queries/servers';
import { moduleCost, openLocations, siteCostPerHour, siteOpenCost, sitePue, siteServiceCost } from '../../core/queries/sites';
import { placedStats, serverStats } from '../../core/queries/stats';
import { availability, partOpen } from '../../core/queries/availability';
import { perkReachable, salePoints } from '../../core/queries/company';
import { campaignCost, devRate, eventCost, expectedBar, expectedQuality, gameCapacity, gameDemand, hostCluster, hourlyPerPlayer, hypeAfter, liveTask, openGenres, progressOf, sizeOpen } from '../../core/queries/studio';
import type { BotOptions, Run } from './types';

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
/** The kit waits for this era: bought at era 2 it took cash from growth when cash is tightest (B11). */
const ENERGY_FROM_ERA = 3;
/**
 * M94 (B17): Rooftop Solar's levels from the Network era. Research teaches solar in the Data Hall, where its
 * levels starve growth for a bill too small to pay them back (B11: the later ones never do); before research
 * solar arrived with the Network era, so this keeps the bot's solar buying where it was.
 */
const SOLAR_FROM_ERA = 4;
/** Keep Firewalls covering this share of public compute, or the announced attack if bigger (DESIGN §15.2). */
const DEFEND_SHARE = 0.8;
/** v2.0: start saving for an era's move once spare cash reaches this share of its price. */
const SAVE_FROM = 0.25;
const UPGRADE_HEADROOM = 2; // B12: buy the cheapest open upgrade once cash − reserve ≥ 2 × its price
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
const BOT_COURSE = 'grow';
const SITE_HEADROOM = 2;
const SITE_MAX = 3;
const SITE_GOAL_HEADROOM = 1.2;
/**
 * Service a rack once its most worn working server reaches this wear, with SERVICE_HEADROOM × the cost
 * spare (DESIGN §18.5). v2.1 (B15): the most worn, not the average (an 8- or 12-slot rack's average
 * hid servers already failing), and upkeep is paid from spare cash even while saving for a move.
 */
const SERVICE_AT = 0.5;
const SERVICE_HEADROOM = 2;
/** v3 (M96, B19): start a project on the globe only with this many times its price spare. */
const INFRA_HEADROOM = 1.1;
/** v3 (M94, B17): hire while the payroll, the new salary included, is at most this share of the hour's income. */
const HIRE_SHARE = 0.05;
/** Hire only with the signing fee and this many hours of the new salary spare. */
const HIRE_RESERVE_HOURS = 48;
/** v1.0 (DESIGN §24.4): market a game once it is this many ticks from release; keep the hype's bar this far under the expected quality. */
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
/** Parts the bot fits to a new rack, best first per slot and role (DESIGN §17.4, §23.4). */
const PART_PREF: Record<PartSlot, Partial<Record<Role, string[]>>> = {
  cpu: { contracts: ['manyCore', 'highClock'], dev: ['manyCore', 'highClock'], live: ['manyCore', 'highClock'] },
  mem: { dev: ['highMem'], live: ['highMem'] },
  accel: { dev: ['gpu'] },
  psu: { contracts: ['titanium'], dev: ['titanium'], live: ['titanium'] },
};

/** Layout: columns with x % 3 === 1 are kept for cooling, the rest for racks and power. */
const coolingColumn = (x: number): boolean => x % 3 === 1;

/** The cheapest server a holder takes: the one the bot always buys when nothing better is affordable. */
const baseKind = (holder: EntityKind): ServerKind => (holder === 'rack' ? 'basic' : 'tower');

/**
 * Plays one company until it is sold, goes bankrupt or runs out of days. The game's World is the
 * company; founding the next one replaces it (company.found), so every read goes through g.world.
 */
export function playCompany(g: Game, seed: number, runNo: number, opts: BotOptions, sell: boolean): Run {
  const run: Run = { seed, run: runNo, tierAt: [], techAt: {}, points: 0, electricity: 0, gross: 0, upgradeSpend: 0, growthSpend: 0, siteElectricity: 0, gamesGross: 0, marketingSpend: 0, eventSpend: 0, events: 0, overhyped: 0, awardsWon: 0, awardsNominated: 0, awardsYears: 0, games: 0, dlcs: 0, updates: 0, retired: 0, fans: 0, use: { contracts: { installed: 0, used: 0 }, dev: { installed: 0, used: 0 }, live: { installed: 0, used: 0 } }, serviceSpend: 0, projectAt: [], research: { spend: 0, hired: 0, boosts: 0, staffAtEnd: 0, financeDone: 0, byResearch: 0 }, wornFailures: 0, loans: 0, energySaved: 0, batteries: 0, solarLevel: 0, ddosAttacks: 0, ddosRepelled: 0, payPerCompute: [], endLifetime: 0 };
  const watch = opts.watch;
  const w = () => g.world;
  const mods = () => derive(g).mods;
  /** Every entity, lowest id first: the order of the legacy state's entity list. */
  const ents = (): Entity[] => derive(g).entities;
  const lastEntity = (): Entity | undefined => ents().at(-1);
  const cablesOf = (id: number): number[] => derive(g).cablesOf.get(id) ?? [];
  const price = (item: EntityKind | ServerKind): number => priceOf(item, mods());
  /** Asks the core to do it; true when it was accepted. */
  const act = (c: Command): boolean => {
    const r = apply(g, c);
    if (r.ok) watch?.command?.(c, g);
    return r.ok;
  };
  const can = (c: Command): boolean => check(g, c) === null;
  const installedCommands = (): number => accepted;
  let accepted = 0;
  const count = (c: Command): boolean => {
    const ok = act(c);
    if (ok) accepted += 1;
    return ok;
  };
  void installedCommands;

  /** v2.0: cash put aside for the next era's move once its goals are met (DESIGN §25.1). */
  let saving = 0;
  const spare = (): number => w().cash - RESERVE - RESERVE_HOURS * w().energy.last.bill;
  const afford = (cost: number): boolean => spare() - saving >= cost;

  const holderKind = (): EntityKind => (availability(w(), 'rack').ok ? 'rack' : 'shelf');
  const fanKind = (): EntityKind => (availability(w(), 'fanWall').ok ? 'fanWall' : 'boxFan');
  const upgradeOpenForBot = (id: (typeof UPGRADE_IDS)[number]): boolean => !((opts.noEnergy || w().era < SOLAR_FROM_ERA) && id === 'solar');

  /** Compute the bot has bought on contract racks (servers that work or will come back), with upgrades. */
  const installedCompute = (): number => {
    const m = mods();
    let total = 0;
    for (const e of ents()) {
      if (!e.slots || e.task) continue;
      for (const sv of e.slots) if (sv && sv.status !== 'failed') total += placedStats(sv.kind, e, m).compute;
    }
    return total;
  };
  const demand = (): number => w().contracts.active.reduce((a, c) => a + c.compute, 0);

  const botBuild = (role: Role): ServerBuild => {
    const pick = (slot: PartSlot): string | undefined => (PART_PREF[slot][role] ?? []).find((id) => partOpen(w(), slot, id));
    return {
      cpu: (pick('cpu') ?? DEFAULT_BUILD.cpu) as ServerBuild['cpu'],
      mem: (pick('mem') ?? DEFAULT_BUILD.mem) as ServerBuild['mem'],
      accel: (pick('accel') ?? DEFAULT_BUILD.accel) as ServerBuild['accel'],
      psu: (pick('psu') ?? DEFAULT_BUILD.psu) as ServerBuild['psu'],
    };
  };

  /** The genre to make next: the trending one if it's open, else the open genre with the best audience × pay. */
  const chooseGenre = (): Genre => {
    const st = w().studio;
    const open = openGenres(w());
    // v1.0 (DESIGN §24.3): announced and hot rival games count against their genre, like reading the Market card.
    const rivals = (gn: Genre): number => st.rivals.games.filter((r) => r.genre === gn).reduce((m, r) => m * (1 - B.studio.rivals.steal * (r.quality / 100)), 1);
    if (open.includes(st.trend) && rivals(st.trend) === 1) return st.trend;
    const value = (gn: Genre): number => B.studio.genres[gn].audience * B.studio.genres[gn].payPerCompute * rivals(gn) * (gn === st.trend ? B.studio.live.trendMult : 1);
    return [...open].sort((a, b) => value(b) - value(a))[0] ?? 'puzzle';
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

  const eveningDemandOf = (gm: LiveGame): number => gameDemand(gm, B.studio.live.eveningFrom);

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

  /** A contract rack with a free slot: an existing one, a grown one when the room is full, or a new one. */
  const rackFor = (): Entity | undefined => {
    const holder = holderKind();
    const free = ents().find((e) => e.kind === holder && e.slots?.includes(null) && !e.task);
    if (free) return free;
    if (!freeTile('rack')) {
      // Out of floor: growing a rack of this job is cheaper per slot than more room (DESIGN §14.1).
      const grow = ents().find((e) => e.slots && !e.task && can({ t: 'rack.expand', rack: e.id }));
      if (grow && count({ t: 'rack.expand', rack: grow.id })) {
        run.firstRackExpand ??= w().tick;
        return w().entities[grow.id];
      }
    }
    if (!place(holder, 'rack')) return undefined;
    const rack = lastEntity();
    // An empty rack refits for free: give it the parts contracts want (DESIGN §17.4).
    if (rack) count({ t: 'rack.build', rack: rack.id, build: botBuild('contracts') });
    return rack ? w().entities[rack.id] : undefined;
  };

  /** Makes sure `watts` more fits: a Substation when licensed and affordable, else a PDU. */
  const ensurePower = (watts: number): boolean => {
    if (drawOf(g) + watts <= capacityOf(g)) return true;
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

  /** The best server for this holder kind that's open and affordable twice over (the cheapest always qualifies). */
  const kindFor = (holder: EntityKind): ServerKind =>
    SERVER_PREFERENCE.find((k) => B.holders[k] === holder && availability(w(), k).ok && (k === baseKind(holder) || afford(2 * price(k)))) ?? baseKind(holder);

  /**
   * v0.9: one more server for `task`'s cluster (DESIGN §23.5): a free slot in it, else a new rack
   * cabled onto it (or put on the task when the task has no cluster yet). A rack that can't be cabled
   * in stays on contracts, which still helps.
   */
  const growTask = (task: Task, role: Role, urgent = false): boolean => {
    const holder = holderKind();
    const kind = kindFor(holder);
    const main = mainClusterFor(derive(g), task);
    // Idle contract racks come first: they're already paid for (DESIGN §23.5).
    const spareCompute = installedCompute() - demand();
    const idle = derive(g).clusters.filter((c) => c.switches.length === 0 && c.racks.length === 1 && !w().entities[c.id]?.task && rawClusterCompute(g, c, mods()) > 0 && rawClusterCompute(g, c, mods()) <= spareCompute);
    const first0 = idle[0];
    if (!main && first0) return count({ t: 'cluster.task', rack: first0.id, task });
    // Non-urgent growth leaves the savings for the next upgrade alone (B12), like a player saving up.
    const aside = urgent ? 0 : nextUpgradeSaving();
    if (!afford((main && !urgent ? GROW_HEADROOM : 1) * (price(kind) + price(holder)) + aside)) return false;
    if (!ensurePower(serverStats(kind, mods()).watts)) return false;
    const free = main?.racks.map((id) => w().entities[id]).find((e) => e?.slots?.includes(null) && fitsIn(e, kind));
    if (free) return count({ t: 'server.add', rack: free.id, kind });
    if (!main) {
      if (!place(holder, 'rack')) return false;
      const first = lastEntity();
      if (!first) return false;
      count({ t: 'rack.build', rack: first.id, build: botBuild(role) });
      count({ t: 'cluster.task', rack: first.id, task });
      return count({ t: 'server.add', rack: first.id, kind });
    }
    // A star around Network Switches keeps the cluster's diameter, and its overhead, small.
    const reach = B.network.cable.maxTiles;
    const portsFree = (id: number): boolean => cablesOf(id).length < portsOf(w().entities[id]?.kind ?? 'rack');
    let hub = main.switches.map((id) => w().entities[id]).find((e) => e && portsFree(e.id));
    if (!hub) {
      const anchor = w().entities[main.switches[main.switches.length - 1] ?? main.racks[0] ?? -1];
      if (!anchor || !availability(w(), 'netSwitch').ok || !afford(price('netSwitch') + price(holder))) return false;
      const tile = freeTileNear(anchor.x, anchor.y, reach);
      if (!tile || !ensurePower(B.entities.netSwitch.watts) || !count({ t: 'place', kind: 'netSwitch', x: tile.x, y: tile.y })) return false;
      const sw = lastEntity();
      const into = [...main.switches, ...main.racks].find((id) => can({ t: 'link', a: id, b: sw?.id ?? -1 }));
      if (!sw || into === undefined || !count({ t: 'link', a: into, b: sw.id })) return false;
      hub = w().entities[sw.id];
    }
    if (!hub) return false;
    const hubAt = hub;
    const near = idle.map((c) => w().entities[c.id]).find((r) => r && can({ t: 'link', a: hubAt.id, b: r.id }));
    if (near) return count({ t: 'link', a: hub.id, b: near.id });
    const tile = freeTileNear(hub.x, hub.y, reach);
    if (!tile || !count({ t: 'place', kind: holder, x: tile.x, y: tile.y })) return false;
    const rack = lastEntity();
    if (!rack) return false;
    count({ t: 'rack.build', rack: rack.id, build: botBuild(role) });
    count({ t: 'link', a: hub.id, b: rack.id });
    return count({ t: 'server.add', rack: rack.id, kind });
  };

  /** Grows `task`'s cluster until `enough()` or the cash runs out, a few servers a tick. */
  const growUntil = (task: Task, role: Role, enough: () => boolean, urgent = false): void => {
    for (let i = 0; i < GROW_PER_TICK && !enough(); i++) if (!growTask(task, role, urgent)) break;
  };

  const devCompute = (p: Project): number => devRate(g, p, mods());
  const capacity = (gm: LiveGame): number => gameCapacity(g, gm, mods());
  /** v1.0 (DESIGN §24.2): from the holiday warning to its end, plan for the holiday crowd. */
  const holidaySoon = (): boolean => holidayAt(w().tick) !== null || nextHoliday(w().tick).startsAt - w().tick <= B.calendar.warnDays * B.time.ticksPerDay;
  const eveningDemand = (gm: LiveGame): number => gameDemand(gm, B.studio.live.eveningFrom) * (holidaySoon() && !holidayAt(w().tick) ? B.studio.holiday.mult : 1);

  /** The studio's turn (DESIGN §23.5): start, build, release, scale, refresh and retire. */
  const playStudio = (): void => {
    const st = () => w().studio;
    // Start the next game when nothing is in development and cash allows.
    // v2.2 (B16): while the next era still wants releases, one more game than usual (a person would start one).
    const nextGoals = nextEra(w());
    const wantsReleases = nextGoals !== null && eraGoals(g, nextGoals).some((x) => x.kind === 'releases' && !x.met);
    if (!st().projects.some((p) => p.kind === 'game') && st().games.length < w().era + 1 + (wantsReleases ? 1 : 0)) {
      // A faded game that has had its DLCs gets a sequel; otherwise a new game in the best genre.
      const tired = [...st().games].filter((gm) => gm.dlcs >= MAX_DLCS && gm.freshness < FADE_AT && !st().games.some((x) => x.sequelOf === gm.id)).sort((a, b) => b.peak - a.peak)[0];
      const genre = tired?.genre ?? chooseGenre();
      const size = [...SIZE_IDS].reverse().find((z) => sizeOpen(w(), z) && afford((st().games.length ? GAME_HEADROOM : 1) * B.studio.sizes[z].cost)) ?? null; // the first game starts as soon as its budget is there
      const start: Command = { t: 'game.start', genre, size: size ?? 'small', model: 'f2p', ...(tired ? { sequelOf: tired.id } : {}) };
      if (size && can(start)) count(start);
    }
    // Content for fading or badly rated games.
    for (const gm of [...st().games]) {
      const D = B.studio.dlc;
      const dlcCost = B.studio.sizes[gm.size].cost * D.costFrac;
      const dlcSales = gm.players * D.attach * hourlyPerPlayerOf(gm) * D.priceHours * D.fatigue ** gm.dlcs;
      // v2.0: an MMO expansion grows the world for good, so it's worth shipping before the game fades.
      const grows = B.studio.genres[gm.genre].dlcAudience > 0 && gm.launchTicks === 0 && gm.served >= 1 && gm.freshness < 1;
      const nx = nextEra(w());
      const wantsPlayers = nx !== null && eraGoals(g, nx).some((x) => x.kind === 'peakPlayers' && !x.met);
      const dlcCap = B.studio.genres[gm.genre].dlcAudience > 0 && wantsPlayers ? MAX_DLCS_GROWING : MAX_DLCS;
      if ((gm.freshness < FADE_AT || grows) && gm.dlcs < dlcCap && (grows || dlcSales >= DLC_PAYBACK * dlcCost) && can({ t: 'content.start', game: gm.id, kind: 'dlc' })) {
        if (afford(GAME_HEADROOM * dlcCost) && count({ t: 'content.start', game: gm.id, kind: 'dlc' })) run.dlcs += 1;
      } else if (gm.quality < UPDATE_BELOW && gm.updates < MAX_UPDATES && can({ t: 'content.start', game: gm.id, kind: 'update' })) {
        if (count({ t: 'content.start', game: gm.id, kind: 'update' })) run.updates += 1;
      }
    }
    // Build each project on its own dev cluster; release once polished.
    for (const p of [...st().projects]) {
      const task: Task = { kind: 'dev', id: p.id };
      growUntil(task, 'dev', () => devCompute(p) * DEV_TICKS >= p.need);
      // v1.0: market it in the last stretch, never promising more than the polished game will deliver.
      const rate = devCompute(p);
      if (p.kind === 'game' && rate > 0 && (RELEASE_AT * p.need - p.work) / rate <= MARKET_LEAD) {
        const q = expectedQuality(w(), { ...p, work: Math.max(p.work, RELEASE_AT * p.need) }, mods());
        for (const id of CAMPAIGN_IDS) {
          const live = st().projects.find((x) => x.id === p.id);
          if (!live || !can({ t: 'project.market', project: p.id, campaign: id })) continue;
          const cost = campaignCost(p.size, id);
          if (expectedBar(hypeAfter(live.hype, id)) > q - HYPE_MARGIN || !afford(LIVE_OPS_HEADROOM * cost)) continue;
          if (count({ t: 'project.market', project: p.id, campaign: id })) run.marketingSpend += cost;
        }
      }
      const prog = progressOf(p);
      if (prog >= RELEASE_AT || (prog >= 1 && w().tick - p.startedAt > DEV_TICKS + DEV_PATIENCE)) {
        if (count({ t: 'project.release', project: p.id }) && p.kind === 'game') {
          run.games += 1;
          run.firstRelease ??= w().tick;
          if (st().games.find((gm) => gm.title === p.title)?.overhyped) run.overhyped += 1;
        }
      }
    }
    // Scale every live game's cluster to its evening crowd; retire dead games.
    for (const gm of [...st().games]) {
      const hostNow = hostCluster(g, gm);
      const hostWatts = hostNow
        ? hostNow.racks.reduce((a, id) => {
            const r = w().entities[id];
            return a + (r?.slots ?? []).reduce((acc, x) => acc + (x && (x.status === 'online' || x.status === 'restarting') ? serverWatts(x, r ?? { task: undefined }, mods()) : 0), 0);
          }, 0)
        : 0;
      const unprofitable = gm.launchTicks === 0 && gm.lastRevenue < RETIRE_MARGIN * hostWatts * electricityRate(mods());
      // v2.0: never the company's first MMO while it still has players to lose (DESIGN §25.3).
      const keep = gm.id === w().company.flagship && gm.players >= 30;
      if (unprofitable && !keep && (gm.dlcs >= MAX_DLCS || gm.freshness < FADE_AT) && count({ t: 'game.retire', game: gm.id })) {
        run.retired += 1;
        continue;
      }
      const game = (): LiveGame => st().games.find((x) => x.id === gm.id) ?? gm;
      if (!hostCluster(g, gm)) growTask(liveTask(gm), 'live');
      // v1.0 live events: on a well-rated, fully served game, with cash to spare (the crowd needs servers too).
      const cur = game();
      if (cur.launchTicks === 0 && cur.served >= 1 && cur.sentiment >= EVENT_MIN_SENTIMENT && can({ t: 'event.start', game: cur.id }) && afford(LIVE_OPS_HEADROOM * eventCost(cur))) {
        const cost = eventCost(cur);
        if (count({ t: 'event.start', game: cur.id })) {
          run.eventSpend += cost;
          run.events += 1;
        }
      }
      // A lagging game grows without the usual headroom: lag costs players and rating every hour.
      growUntil(liveTask(gm), 'live', () => capacity(game()) >= LIVE_HEADROOM * eveningDemand(game()), game().served < 1);
      // After launch day, hand a leaf rack back to contracts when the cluster is far bigger than its crowd.
      const host = hostCluster(g, gm);
      if (host && host.racks.length > 1 && game().launchTicks === 0 && game().viralTicks === 0 && capacity(game()) > SHRINK_ABOVE * eveningDemand(game())) {
        const leaf = host.racks.map((id) => w().entities[id]).find((r) => r && cablesOf(r.id).length === 1);
        const cable = leaf ? cablesOf(leaf.id)[0] : undefined;
        if (leaf && cable !== undefined && count({ t: 'cut', cable })) count({ t: 'cluster.task', rack: leaf.id, task: null });
      }
    }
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

  const total = opts.days * B.time.ticksPerDay;
  for (let t = 0; t < total; t++) {
    // Tech can arrive in an action too: an era move grants every earlier era's tech (TE2), and Patents'.
    const techAtHourStart = [...w().progress.tech];
    {
      // Save for the move only once it is within reach: saving from far away starved growth.
      const nx = nextEra(w());
      saving = nx !== null && goalsMet(g, nx) && spare() >= SAVE_FROM * moveCost(nx, mods()) ? moveCost(nx, mods()) : 0;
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
    if (availability(w(), 'ups').ok && !ents().some((e) => e.kind === 'ups') && ensurePower(B.entities.ups.watts)) place('ups', 'rack');

    // 0b2. DDoS defence: Firewalls until they cover most of the public compute or the announced attack.
    if (availability(w(), 'firewall').ok) {
      for (let guard = 0; guard < 10; guard++) {
        const m = mods();
        const incoming = w().ddos.incoming ? filteredStrength(w().ddos.incoming?.strength ?? 0, m) : 0;
        if (defenceOf(g) >= Math.max(incoming, DEFEND_SHARE * publicCompute(g, m))) break;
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
      if (drawOf(g) >= (owned + 1) * rateW && afford(BATTERY_HEADROOM * price('battery')) && ensurePower(rateW)) place('battery', 'rack');
    }

    // 0c2b. v2.0 autopilots (DESIGN §25.6): switch each on once learned; in Autonomy pick the Grow course.
    for (const id of AUTOPILOT_IDS) if (hasTech(w(), id) && !w().company.autopilots[id]) count({ t: 'autopilot.set', id, on: true });
    if (hasTech(w(), 'directives') && w().company.course === null) count({ t: 'course.set', course: BOT_COURSE });
    if (w().story.call) count({ t: 'call.answer', choice: 1 }); // the safe answer: the bot never takes a risk on a story card

    // 0c3. v2.0 remote sites (DESIGN §25.5): host the game short of servers, service worn sites, grow
    // a site whose game still lags, and open the next site in the cheapest climate when cash allows.
    if (hasTech(w(), 'sites')) {
      const m = mods();
      const short = (gm: LiveGame): number => eveningDemandOf(gm) * LIVE_HEADROOM - gameCapacity(g, gm, m);
      for (const site of [...w().sites]) {
        // The legacy loop walks a snapshot of the sites: after it re-hosts one, `hosted` below is still the
        // game that site had when the loop reached it. The host is read once, here, to keep that decision.
        const hostBefore = site.host;
        const modulesBefore = site.modules;
        const serviceCost = siteServiceCost(site);
        if (site.health < SITE_SERVICE_AT && spare() >= SERVICE_HEADROOM * serviceCost && count({ t: 'site.service', site: site.id })) run.serviceSpend += serviceCost;
        const games = w().studio.games;
        const want = [...games].sort((a, b) => short(b) - short(a))[0];
        const current = games.find((gm) => gm.id === hostBefore);
        if (want && (!current || short(current) < 0) && short(want) > 0 && hostBefore !== want.id) count({ t: 'site.host', site: site.id, game: want.id });
        const hosted = w().studio.games.find((gm) => gm.id === hostBefore);
        const module = moduleCost({ modules: modulesBefore });
        if (hosted && short(hosted) > 0 && afford(SITE_HEADROOM * module) && count({ t: 'site.expand', site: site.id })) run.growthSpend += module;
      }
      const loc = bestSiteLocation();
      // Save harder for a site the next era asks for (Global needs two).
      const nx = nextEra(w());
      const siteGoal = nx !== null && siteGoalOf(nx);
      const canOpen = siteGoal ? spare() >= SITE_GOAL_HEADROOM * siteOpenCost(w()) : afford(SITE_HEADROOM * siteOpenCost(w()));
      const openCost = siteOpenCost(w());
      if (loc && w().sites.length < SITE_MAX && canOpen && count({ t: 'site.open', location: loc })) run.growthSpend += openCost;
    }

    // 0d. Service racks whose most worn working server reaches SERVICE_AT, with cash for it twice over.
    for (const e of [...ents()]) {
      const working = (e.slots ?? []).filter((x) => x !== null && x.status !== 'failed' && x.status !== 'repairing');
      if (!working.length || Math.max(...working.map((x) => x?.wear ?? 0)) < SERVICE_AT) continue;
      const cost = serviceRackCost(g, e.id);
      // M95 (DESIGN §27.8.3): a Quick tune where it serviced: the same service, plus the base bonus.
      if (spare() >= SERVICE_HEADROOM * cost && count({ t: 'rack.tune', rack: e.id, score: 0 })) run.serviceSpend += cost;
    }

    // 1. Repair failed servers.
    for (const e of [...ents()]) {
      e.slots?.forEach((sv, i) => {
        if (sv?.status === 'failed' && spare() >= repairCostOf(sv.kind, mods())) count({ t: 'server.repair', rack: e.id, slot: i });
      });
    }

    // 1a. Sell one idle contract rack a tick when contracts need far less compute (retired games leave racks behind).
    {
      const spareCompute = installedCompute() - demand();
      if (spareCompute > IDLE_SELL_ABOVE * demand() + IDLE_FLOOR) {
        const idleRack = ents().find((e) => e.slots && !e.task && cablesOf(e.id).length === 0 && e.slots.some((x) => x) && rawClusterCompute(g, { racks: [e.id] }, mods()) <= spareCompute - IDLE_FLOOR);
        if (idleRack) count({ t: 'sell', id: idleRack.id });
      }
    }

    // 1b. The studio comes first (DESIGN §23.5): contracts get what it leaves.
    playStudio();

    // 2. Accept the most profitable offer it can serve with spare compute plus what it can afford now.
    if (w().contracts.active.length < mods().slots) {
      const spareCompute = installedCompute() - demand();
      const holder = holderKind();
      const perServer = price(baseKind(holder)) + price(holder) / B.entities[holder].slots;
      const buyable = Math.floor(Math.max(0, w().cash - RESERVE) / perServer) * serverStats(baseKind(holder), mods()).compute;
      const best = [...w().contracts.offers].filter((o) => o.compute <= spareCompute + buyable).sort((a, b) => b.payPerTick * b.duration - a.payPerTick * a.duration)[0];
      if (best && count({ t: 'offer.accept', offer: best.id })) run.payPerCompute.push(best.payPerTick / best.compute);
    }

    // 3. Buy servers until installed compute covers demand: the best kind it can afford twice over.
    for (let guard = 0; guard < 20 && installedCompute() < demand(); guard++) {
      const kind = kindFor(holderKind());
      if (!afford(price(kind))) break;
      if (!ensurePower(serverStats(kind, mods()).watts)) break;
      const rack = rackFor();
      if (!rack || !count({ t: 'server.add', rack: rack.id, kind })) break;
    }

    // 4. Cool any rack tile over 35°C: a fan wall in a neighbouring cooling column, else swap the
    // nearest fan wall for a CRAC (a Chiller once licensed, from era 5).
    {
      const { cols, rows, temps } = w().room;
      const hot = ents().find((e) => e.slots && (temps[e.y * cols + e.x] ?? 0) > HOT);
      if (hot) {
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
        if (spot && afford(price(fan)) && ensurePower(B.entities[fan].watts)) {
          if (count({ t: 'place', kind: fan, x: spot.x, y: spot.y })) {
            run.firstFan ??= w().tick;
            if (fan === 'fanWall') run.firstFanWall ??= w().tick;
          }
        } else if (!spot && fanKind() === 'fanWall' && ents().some((e) => e.kind === 'boxFan' && near(e))) {
          // v2.0: swap a Box Fan for a Fan Wall once the heat has taught you one.
          const box = ents().find((e) => e.kind === 'boxFan' && near(e));
          if (box && afford(price('fanWall')) && ensurePower(B.entities.fanWall.watts) && swap(box.id, 'fanWall', box.x, box.y)) run.firstFanWall ??= w().tick;
        } else if (!spot && availability(w(), big).ok && ensurePower(B.entities[big].watts)) {
          const small = ents().find((e) => (e.kind === 'boxFan' || e.kind === 'fanWall' || (big === 'chiller' && e.kind === 'crac')) && near(e));
          if (small && afford(price(big))) swap(small.id, big, small.x, small.y);
        }
      }
    }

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
      const income = w().stats.income.contracts + w().stats.income.games;
      if (r.staff.length < staffCap(w()) && r.candidates.length) {
        const best = [...r.candidates].sort((a, b) => b.skill / b.salary - a.skill / a.salary || a.id - b.id)[0];
        const fee = best ? signingFee(best.salary) : 0;
        if (best && payroll(w()) + best.salary <= HIRE_SHARE * income && afford(fee + HIRE_RESERVE_HOURS * best.salary) && count({ t: 'staff.hire', candidate: best.id })) {
          run.growthSpend += fee;
          run.research.spend += fee;
          run.research.hired += 1;
        }
      }
      if (can({ t: 'research.boost' }) && count({ t: 'research.boost' })) run.research.boosts += 1;
      // Salaries are charged in the tick below, with the bills.
      run.growthSpend += payroll(w());
      run.research.spend += payroll(w());
    }

    // Play.
    if (w().speed === 0) act({ t: 'speed', speed: 1 });
    const lifetimeBefore = w().lifetimeEarnings;
    tick(g);
    watch?.tick?.(g);
    run.gross += w().lifetimeEarnings - lifetimeBefore;
    run.gamesGross += w().stats.income.games;
    if (opts.trace && w().tick % B.time.ticksPerDay === 0) opts.trace(g);
    {
      const m = mods();
      for (const role of ['contracts', 'dev', 'live'] as const) run.use[role].installed += roleCompute(g, role, m);
      run.use.contracts.used += allocate(g, m).used;
      for (const gm of w().studio.games) run.use.live.used += Math.min(gameDemand(gm, w().tick), gameCapacity(g, gm, m));
      for (const p of w().studio.projects) run.use.dev.used += devRate(g, p, m);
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
      act({ t: 'keepPlaying' });
    }
    if (w().status === 'bankrupt') {
      run.bankruptAt = w().tick;
      break;
    }
  }
  const end = w();
  run.endLifetime = end.lifetimeEarnings;
  run.fans = end.studio.fans;
  run.awardsYears = end.studio.awards.filter((a) => a.result !== 'none').length;
  run.awardsWon = end.studio.awards.filter((a) => a.result === 'won').length;
  run.awardsNominated = end.studio.awards.filter((a) => a.result === 'nominated').length;
  run.energySaved = end.energy.saved;
  run.batteries = ents().filter((e) => e.kind === 'battery').length;
  run.solarLevel = end.progress.upgrades.solar;
  run.wornFailures = end.wear.failures;
  run.ddosAttacks = end.ddos.attacks;
  run.ddosRepelled = end.ddos.repelled;
  run.research.staffAtEnd = end.research.staff.length;
  run.research.financeDone = end.research.finance.length;
  return run;

  /** hourlyPerPlayer for a game's genre as free-to-play, as the legacy bot priced its DLC. */
  function hourlyPerPlayerOf(gm: LiveGame): number {
    return hourlyPerPlayer({ genre: gm.genre, model: 'f2p' }, mods());
  }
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
  const g = createGame(seed, undefined, { location: opts.location ?? 'hometown' }); // the MMO is waiting (DESIGN §25.3)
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
