// Headless balance simulator (spec §13, DESIGN §10, §13.10). A simple bot plays each seed and we
// report when it reaches the pacing milestones. v0.2: it buys licences and upgrades, and with
// --runs N it sells the company at --rebirthAt, buys perks and founds the next one. v0.3 (M20): it
// defends against DDoS and expands racks when the room is full. v0.9 (DESIGN §23.5): it runs a game
// studio: builds a cabled dev cluster per project, releases, scales each game's cluster to its
// players, ships DLC and updates when games fade, and retires dead ones; contracts fill the gaps.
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
  linkNodes,
  releaseProject,
  retireGame,
  setClusterTask,
  startContent,
  startContentError,
  startGame,
  startGameError,
  setRackBuild,
  partOpen,
  type ActionResult,
} from '../src/actions';
import { BALANCE } from '../src/balance';
import { contractSlots } from '../src/sim/contracts';
import { perkParent, perkReachable } from '../src/sim/skilltree';
import { linkError, mainClusterFor } from '../src/sim/network';
import { devRate, gameCapacity, gameDemand, hostCluster, liveTask, openGenres, progressOf, sizeOpen } from '../src/sim/studio';
import { mods, placedStats, priceOf, serverStats, upgradePrice } from '../src/sim/modifiers';
import { availability, buyLicenceError } from '../src/sim/progression';
import { capacityOf, drawOf } from '../src/sim/power';
import { tick } from '../src/sim/tick';
import {
  createInitialState,
  DEFAULT_BUILD,
  entityAt,
  findEntity,
  SIZE_IDS,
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
/** Retire a game once it's below this share of its peak and has had its DLCs. */
const RETIRE_AT = 0.12;
const RETIRE_AFTER_DLCS = 2;
/** Servers added per task per tick, so one tick can't spend everything. */
const GROW_PER_TICK = 6;
const SERVER_PREFERENCE: ServerKind[] = ['blade', 'pro', 'basic'];
/** Service a rack once its working servers average this wear, with SERVICE_HEADROOM × the cost spare (DESIGN §18.5). */
const SERVICE_AT = 0.5;
const SERVICE_HEADROOM = 2;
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
  /** v0.9 game revenue, games released, DLCs and updates shipped, games retired, fans at the end. */
  gamesGross: number;
  games: number;
  dlcs: number;
  updates: number;
  retired: number;
  fans: number;
  firstRelease?: number;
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
  if (open.includes(s.studio.trend)) return s.studio.trend;
  const value = (g: Genre) => B.studio.genres[g].audience * B.studio.genres[g].payPerCompute;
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
  const run: Run = { seed, run: runNo, tierAt: [], licenceAt: {}, points: 0, electricity: 0, gross: 0, upgradeSpend: 0, gamesGross: 0, games: 0, dlcs: 0, updates: 0, retired: 0, fans: 0, serviceSpend: 0, wornFailures: 0, loans: 0, energySaved: 0, batteries: 0, solarLevel: 0, ddosAttacks: 0, ddosRepelled: 0, payPerCompute: [], endLifetime: 0 };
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
  /** A contract rack with a free slot: an existing one, a grown one when the room is full, or a new one. */
  const rackFor = (): GameState['entities'][number] | undefined => {
    const free = s.entities.find((e) => e.slots?.includes(null) && !e.task);
    if (free) return free;
    if (!freeTile(s, 'rack')) {
      // Out of floor: growing a rack of this job is cheaper per slot than more room (DESIGN §14.1).
      const grow = s.entities.find((e) => e.slots && !e.task && !expandRackError(s, e.id));
      if (grow && apply(expandRack(s, grow.id))) {
        run.firstRackExpand ??= s.tick;
        return s.entities.find((e) => e.id === grow.id);
      }
    }
    if (!place('rack', 'rack')) return undefined;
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
  const growTask = (task: Task, role: Role): boolean => {
    const kind = SERVER_PREFERENCE.find((k) => availability(s, k).ok && (k === 'basic' || afford(2 * priceOf(s, k)))) ?? 'basic';
    if (!afford(priceOf(s, kind) + priceOf(s, 'rack'))) return false;
    if (!ensurePower(serverStats(s, kind).watts)) return false;
    const main = mainClusterFor(s, task);
    const free = main?.racks.map((id) => findEntity(s, id)).find((e) => e?.slots?.includes(null));
    if (free) return apply(addServer(s, free.id, kind));
    if (!place('rack', 'rack')) return false;
    const rack = s.entities[s.entities.length - 1];
    if (!rack) return false;
    apply(setRackBuild(s, rack.id, botBuild(s, role)));
    if (!main) apply(setClusterTask(s, rack.id, task));
    else {
      const nodes = [...main.racks, ...main.switches];
      const target = nodes.find((id) => !linkError(s, id, rack.id));
      if (target !== undefined) apply(linkNodes(s, target, rack.id));
    }
    return apply(addServer(s, rack.id, kind));
  };
  /** Grows `task`'s cluster until `enough()` or the cash runs out, a few servers a tick. */
  const growUntil = (task: Task, role: Role, enough: () => boolean): void => {
    for (let i = 0; i < GROW_PER_TICK && !enough(); i++) if (!growTask(task, role)) break;
  };
  const devCompute = (p: Project) => devRate(s, p, mods(s));
  const capacity = (g: LiveGame) => gameCapacity(s, g, mods(s));
  const eveningDemand = (g: LiveGame) => gameDemand(g, B.studio.live.eveningFrom);
  /** The studio's turn (DESIGN §23.5): start, build, release, scale, refresh and retire. */
  const playStudio = (): void => {
    const st = () => s.studio;
    // Start the next game when nothing is in development and cash allows.
    if (!st().projects.some((p) => p.kind === 'game') && st().games.length < s.tier + 1) {
      const genre = chooseGenre(s);
      const size = [...SIZE_IDS].reverse().find((z) => sizeOpen(s, z) && afford((st().games.length ? GAME_HEADROOM : 1) * B.studio.sizes[z].cost)) ?? null; // the first game starts as soon as its budget is there
      if (size && !startGameError(s, { genre, size, model: 'f2p' })) apply(startGame(s, { genre, size, model: 'f2p' }));
    }
    // Content for fading or badly rated games.
    for (const g of st().games) {
      if (g.freshness < FADE_AT && !startContentError(s, g.id, 'dlc')) {
        const cost = B.studio.sizes[g.size].cost * B.studio.dlc.costFrac;
        if (afford(GAME_HEADROOM * cost) && apply(startContent(s, g.id, 'dlc'))) run.dlcs += 1;
      } else if (g.sentiment < g.quality - 15 && !startContentError(s, g.id, 'update')) {
        if (apply(startContent(s, g.id, 'update'))) run.updates += 1;
      }
    }
    // Build each project on its own dev cluster; release once polished.
    for (const p of [...st().projects]) {
      const task: Task = { kind: 'dev', id: p.id };
      growUntil(task, 'dev', () => devCompute(p) * DEV_TICKS >= p.need);
      const prog = progressOf(p);
      if (prog >= RELEASE_AT || (prog >= 1 && s.tick - p.startedAt > DEV_TICKS + DEV_PATIENCE)) {
        if (apply(releaseProject(s, p.id)) && p.kind === 'game') {
          run.games += 1;
          run.firstRelease ??= s.tick;
        }
      }
    }
    // Scale every live game's cluster to its evening crowd; retire dead games.
    for (const g of [...st().games]) {
      if (g.players < RETIRE_AT * g.peak && g.dlcs >= RETIRE_AFTER_DLCS && apply(retireGame(s, g.id))) {
        run.retired += 1;
        continue;
      }
      const game = () => s.studio.games.find((x) => x.id === g.id) ?? g;
      if (!hostCluster(s, g)) growTask(liveTask(g), 'live');
      growUntil(liveTask(g), 'live', () => capacity(game()) >= LIVE_HEADROOM * eveningDemand(game()));
    }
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
        if (defenceOf(s) >= Math.max(incoming, DEFEND_SHARE * publicCompute(s, m))) break;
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

    // 1b. The studio comes first (DESIGN §23.5): contracts get what it leaves.
    playStudio();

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
    run.gamesGross += s.income.games;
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
  run.fans = s.studio.fans;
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
  console.log(`  game income share      ${median(firsts.map((r) => (100 * r.gamesGross) / Math.max(1, r.gross)))?.toFixed(1)}%   (DESIGN §23.5: games lead from Tier 3)`);
  console.log(`  first release          ${fmt.min(median(pick(firsts, (r) => r.firstRelease)))}   games ${median(firsts.map((r) => r.games))}, DLCs ${median(firsts.map((r) => r.dlcs))}, updates ${median(firsts.map((r) => r.updates))}, retired ${median(firsts.map((r) => r.retired))}, fans ${Math.round(median(firsts.map((r) => r.fans)) ?? 0)}`);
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
