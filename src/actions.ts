// Pure player/debug actions (DESIGN §5, decision A1). Each clones once, validates, and returns
// a new state or a reason. Never mutate the input state.
import { BALANCE } from './balance';
import { BUILD_DEFS, CAMPAIGN_LABEL, GENRE_LABEL, PERK_LABEL, SERVER_LABEL, SIZE_LABEL, dlcName, generateGameTitle, sequelTitle } from './entities';
import { campaignCost, campaignOpen, devTask, eventCost, eventTitle, foundStudio, genreOpen, hypeAfter, liveTask, releasable, shipProject, sizeOpen } from './sim/studio';
import { formatMoney } from './format';
import { clampRep, contractSlots } from './sim/contracts';
import { warnDdos } from './sim/ddos';
import { triggerEvent } from './sim/events';
import { MAX_TIER, ambientOf, buildPrice, effectivePay, effectiveTier, mods, partDef, partPrice, perkPrice, placedStats, priceOf, repairCostOf, serverPriceIn, serviceCostOf, tierDef, upgradePrice } from './sim/modifiers';
import { rngInt } from './rng';
import { addExp, advanceEraError, availability, enterNextEra, eraLabel, lockText, siteEra, techReady, tierUpText, upgradeTech } from './sim/progression';
import { addSite, moduleCost, openLocations, siteOpenCost, siteServiceCost } from './sim/sites';
import { resolveCall } from './sim/story';
import { TECH_LABEL } from './entities';
import { perkParent, perkReachable } from './sim/skilltree';
import { capacityOf, drawOf, syncPower } from './sim/power';
import { batteryCapacity } from './sim/energy';
import { cableLength, cableCost, cableRefund, cablesOf, clusterOf, clusters, clusterTask, linkError, mainClusterFor, sameTask, type Cluster } from './sim/network';
import { TUTORIAL_STEPS } from './tutorial';
import { PART_SLOTS, entityAt, findEntity, hasUps, inRoom, rackBuild, type Entity, type PartSlot, type ServerBuild, type EntityKind, type EventKind, type Contract, type GameState, type ItemKind, type Server, type ServerKind, type PerkId, type SimEvent, type TipId, type Speed, type Tier, type UpgradeId, type LocationId, type Task, type Genre, type GameSize, type BizModel, type LiveGame, type CampaignId, type AutopilotId, type Course, AUTOPILOT_IDS, COURSE_IDS, CAMPAIGN_IDS, GENRE_IDS, SIZE_IDS, MODEL_IDS, LOCATION_IDS, UPGRADE_IDS, createInitialState } from './state';

export type ActionResult = { ok: true; state: GameState; warning?: string; notice?: string } | { ok: false; reason: string };

function draft(s: GameState): GameState {
  return structuredClone(s);
}

function fail(reason: string): ActionResult {
  return { ok: false, reason };
}

/** 50% of the item's current effective price, so a discount can't be bought low and sold high (DESIGN §13.4). */
export function refundOf(s: GameState, item: ItemKind): number {
  return Math.round(priceOf(s, item) * BALANCE.sellRefund);
}

export function setSpeed(s: GameState, speed: Speed): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const d = draft(s);
  d.speed = speed;
  if (speed > 0) d.flags.hints.unpaused = true;
  return { ok: true, state: d };
}

// ---- Placement (spec §4, §5) ----

/** Why `kind` can't be placed at (x, y), or null if it can. Read-only; also drives the ghost colour. */
export function placementError(s: GameState, kind: EntityKind, x: number, y: number): string | null {
  const avail = availability(s, kind);
  if (!avail.ok) return `${BUILD_DEFS[kind].label}: ${lockText(avail)}`;
  if (!inRoom(s, x, y)) return "Can't build there";
  if (entityAt(s, x, y)) return 'Tile is occupied';
  const cost = priceOf(s, kind);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

export function placeEntity(s: GameState, kind: EntityKind, x: number, y: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = placementError(s, kind, x, y);
  if (err) return fail(err);
  const d = draft(s);
  const def = BALANCE.entities[kind];
  d.cash -= priceOf(s, kind);
  const id = d.nextId++;
  d.entities.push(def.slots > 0 ? { id, kind, x, y, slots: new Array(def.slots).fill(null) } : { id, kind, x, y });
  if (kind === 'battery') addExp(d, 'batteries', 1); // teaches Rooftop Solar (DESIGN §25.2)
  syncPower(d);
  // Cooling never trips, so warn when it pushes draw over capacity (decision P2).
  if (def.watts > 0 && d.power.overloaded) {
    return { ok: true, state: d, warning: 'Power draw is now over capacity: servers will trip' };
  }
  return { ok: true, state: d };
}

/** Refund for selling an entity, including any servers in a rack. */
export function sellValue(s: GameState, id: number): number {
  const e = findEntity(s, id);
  if (!e) return 0;
  let value = refundOf(s, e.kind);
  for (const c of cablesOf(s, id)) value += cableRefund(s, c); // v0.9: its cables come out too
  for (const server of e.slots ?? []) if (server) value += serverRefund(s, server.kind, e);
  // Size steps bought (DESIGN §14.1): 50% of their current price too.
  if (e.slots) for (const step of BALANCE.racks.sizes) if (e.slots.length >= step.slots) value += Math.round(rackStepPrice(s, step.cost) * BALANCE.sellRefund);
  return value;
}

export function sellEntity(s: GameState, id: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  if (!findEntity(s, id)) return fail('Nothing to sell');
  const d = draft(s);
  d.cash += sellValue(s, id);
  d.entities = d.entities.filter((e) => e.id !== id);
  d.cables = d.cables.filter((c) => c.a !== id && c.b !== id);
  d.energy.stored = Math.min(d.energy.stored, batteryCapacity(d)); // the sold battery's share is lost (DESIGN §22.2)
  syncPower(d);
  return { ok: true, state: d };
}

// ---- v0.9 cables and clusters (DESIGN §23.1, decision NW1) ----

/** Puts every rack of `cluster` on `task` (null = contracts); racks that change reboot like a job change. */
function assignCluster(d: GameState, cluster: Cluster, task: Task | null): void {
  for (const id of cluster.racks) {
    const rack = findEntity(d, id);
    if (!rack?.slots || sameTask(rack.task, task)) continue;
    if (task) rack.task = { ...task };
    else delete rack.task;
    for (const server of rack.slots) {
      if (server && (server.status === 'online' || server.status === 'restarting')) {
        server.status = 'restarting';
        server.timer = BALANCE.power.restartDelay;
      }
    }
  }
}

export { linkError };

/**
 * Lays a cable from `aId` to `bId`. When it joins two clusters, the merged one keeps the task of the
 * cluster with more racks (ties: the cable's start), so linking a spare rack into a live cluster never
 * stops the game.
 */
export function linkNodes(s: GameState, aId: number, bId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = linkError(s, aId, bId);
  if (err) return fail(err);
  const before = clusters(s);
  const ca = clusterOf(s, aId, before);
  const cb = clusterOf(s, bId, before);
  const d = draft(s);
  const a = findEntity(d, aId);
  const b = findEntity(d, bId);
  if (!a || !b) return fail('Cables connect racks and Network Switches');
  d.cash -= cableCost(s, cableLength(a, b));
  d.cables.push({ id: d.nextId++, a: aId, b: bId });
  const winner = !cb || (ca && ca.racks.length >= cb.racks.length) ? ca : cb;
  const merged = clusterOf(d, aId);
  if (merged && winner) assignCluster(d, merged, clusterTask(s, winner));
  syncPower(d);
  return { ok: true, state: d };
}

/** Cuts a cable for half its price back. Both halves keep their task. */
export function cutCable(s: GameState, cableId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const cable = s.cables.find((c) => c.id === cableId);
  if (!cable) return fail('No such cable');
  const d = draft(s);
  d.cash += cableRefund(s, cable);
  d.cables = d.cables.filter((c) => c.id !== cableId);
  return { ok: true, state: d };
}

// ---- v0.9 Game Studio (DESIGN §23.2) ----

export interface NewGameSpec {
  genre: Genre;
  size: GameSize;
  model: BizModel;
  /** A sequel to this live or past game. */
  sequelOf?: number;
}

/** What starting a game of `size` costs (Bulk Purchasing doesn't apply: it's the dev budget). */
export function projectCost(size: GameSize): number {
  return BALANCE.studio.sizes[size].cost;
}

/** Why a new game can't start, or null. Read-only; drives the Studio tab's Start button. */
export function startGameError(s: GameState, spec: NewGameSpec): string | null {
  const ST = BALANCE.studio;
  if (!GENRE_IDS.includes(spec.genre) || !SIZE_IDS.includes(spec.size) || !MODEL_IDS.includes(spec.model)) return 'Unknown game';
  if (!genreOpen(s, spec.genre)) return `${GENRE_LABEL[spec.genre]} games open at ${eraLabel(ST.genres[spec.genre].tier as Tier)}`;
  if (!sizeOpen(s, spec.size)) return `${SIZE_LABEL[spec.size]} games open at ${eraLabel(ST.sizes[spec.size].tier as Tier)}`;
  if (s.studio.projects.length >= ST.maxProjects) return `The studio can run ${ST.maxProjects} projects at once`;
  // v2.0 (DESIGN §25.3): one game at a time until the Data Hall.
  if (effectiveTier(s) < ST.secondGameEra && (s.studio.games.length > 0 || s.studio.projects.some((p) => p.kind === 'game'))) return `One game at a time until the ${tierDef(ST.secondGameEra as Tier).name}: keep your MMO alive`;
  if (spec.sequelOf !== undefined && !s.studio.games.some((g) => g.id === spec.sequelOf) && !s.studio.past.some((g) => g.id === spec.sequelOf)) return 'No such game to follow up';
  const cost = projectCost(spec.size);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/** Starts a new game project: pays its budget and names it (a sequel keeps the original's genre and name). */
export function startGame(s: GameState, spec: NewGameSpec): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = startGameError(s, spec);
  if (err) return fail(err);
  const d = draft(s);
  const original = spec.sequelOf !== undefined ? [...d.studio.games, ...d.studio.past].find((g) => g.id === spec.sequelOf) : undefined;
  const genre = original?.genre ?? spec.genre;
  d.cash -= projectCost(spec.size);
  d.studio.projects.push({
    id: d.nextId++,
    kind: 'game',
    title: original ? sequelTitle(original.title) : generateGameTitle(d.studio.rng, genre),
    genre,
    size: spec.size,
    model: spec.model,
    ...(original ? { sequelOf: original.id } : {}),
    work: 0,
    need: BALANCE.studio.sizes[spec.size].work,
    startedAt: d.tick,
    hype: original ? BALANCE.studio.marketing.sequelHype : 0, // the original's fans are waiting (DESIGN §24.1)
    campaigns: [],
  });
  return { ok: true, state: d };
}

/** Why a campaign can't run for a project, or null (DESIGN §24.1). */
export function marketProjectError(s: GameState, projectId: number, id: CampaignId): string | null {
  const p = s.studio.projects.find((x) => x.id === projectId);
  if (!p) return 'No such project';
  if (!CAMPAIGN_IDS.includes(id)) return 'Unknown campaign';
  if (p.kind !== 'game') return 'Only new games can be marketed';
  if (!campaignOpen(s, id)) return `${CAMPAIGN_LABEL[id]} opens at ${eraLabel(BALANCE.studio.marketing.campaigns[id].tier as Tier)}`;
  if (p.campaigns.includes(id)) return `Already ran a ${CAMPAIGN_LABEL[id].toLowerCase()} for it`;
  const cost = campaignCost(p.size, id);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/** Runs a marketing campaign for a game in development: pays for it and builds hype. */
export function marketProject(s: GameState, projectId: number, id: CampaignId): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = marketProjectError(s, projectId, id);
  if (err) return fail(err);
  const d = draft(s);
  const p = d.studio.projects.find((x) => x.id === projectId);
  if (!p) return fail('No such project');
  d.cash -= campaignCost(p.size, id);
  p.hype = hypeAfter(p.hype, id);
  p.campaigns.push(id);
  return { ok: true, state: d };
}

/** Why a rack's cluster can't take `task`, or null (null task = back to contracts). */
export function setClusterTaskError(s: GameState, rackId: number, task: Task | null): string | null {
  const rack = findEntity(s, rackId);
  if (!rack?.slots) return 'Select a rack first';
  const all = clusters(s);
  const cluster = clusterOf(s, rackId, all);
  if (!cluster) return 'Select a rack first';
  if (sameTask(clusterTask(s, cluster), task)) return 'The cluster already does that';
  if (task?.kind === 'dev' && !s.studio.projects.some((p) => p.id === task.id)) return 'No such project';
  if (task?.kind === 'live' && !s.studio.games.some((g) => g.id === task.id)) return 'No such game';
  if (task) {
    const other = mainClusterFor(s, task, all);
    if (other && other.id !== cluster.id) return `Cluster #${other.id} is already on it: link this rack to it with a cable (K)`;
  }
  return null;
}

/** Puts a rack's whole cluster on a task, or back on contracts (null). Changed racks reboot. */
export function setClusterTask(s: GameState, rackId: number, task: Task | null): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = setClusterTaskError(s, rackId, task);
  if (err) return fail(err);
  const d = draft(s);
  const cluster = clusterOf(d, rackId);
  if (cluster) assignCluster(d, cluster, task);
  syncPower(d);
  return { ok: true, state: d };
}

/** Every rack working on `task` goes back to contracts (its project shipped or was dropped). */
function releaseRacks(d: GameState, task: Task): void {
  for (const c of clusters(d)) if (sameTask(clusterTask(d, c), task)) assignCluster(d, c, null);
}

export function releaseProjectError(s: GameState, projectId: number): string | null {
  const p = s.studio.projects.find((x) => x.id === projectId);
  if (!p) return 'No such project';
  if (!releasable(p)) return `Not ready: at least ${Math.round(BALANCE.studio.quality.rushFrom * 100)}% done`;
  if (p.kind !== 'game' && !s.studio.games.some((g) => g.id === p.gameId)) return 'Its game is no longer live';
  return null;
}

/**
 * Ships a project (DESIGN §23.2–23.3): rolls its quality on the studio stream. A game goes live;
 * DLC and updates refresh their game. The dev cluster goes back to contracts.
 */
export function releaseProject(s: GameState, projectId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = releaseProjectError(s, projectId);
  if (err) return fail(err);
  const d = draft(s);
  const p = d.studio.projects.find((x) => x.id === projectId);
  if (!p) return fail('No such project');
  const events: SimEvent[] = [];
  const game = shipProject(d, p, events);
  d.studio.projects = d.studio.projects.filter((x) => x.id !== projectId);
  // A new game launches on the servers that built it; content's dev cluster goes back to contracts.
  if (game) {
    // The build servers become the game's servers with no reboot: they're already running it.
    for (const e of d.entities) if (e.slots && sameTask(e.task, devTask(p))) e.task = liveTask(game);
  } else releaseRacks(d, devTask(p));
  syncPower(d);
  // The launch toast, plus the reviews' verdict on the hype (DESIGN §24.1): a warning when overhyped.
  const toasts = events.flatMap((e) => (e.type === 'toast' ? [e] : []));
  const info = toasts.filter((t) => t.level === 'info').map((t) => t.text);
  const warn = toasts.find((t) => t.level !== 'info')?.text;
  return { ok: true, state: d, ...(info.length ? { notice: info.join(' · ') } : {}), ...(warn ? { warning: warn } : {}) };
}

/** What a DLC or update for `game` needs: work and budget as shares of its size (DESIGN §23.3). */
export function contentSpec(game: Pick<LiveGame, 'size'>, kind: 'dlc' | 'update'): { need: number; cost: number } {
  const size = BALANCE.studio.sizes[game.size];
  const frac = BALANCE.studio[kind];
  return { need: Math.round(size.work * frac.workFrac), cost: Math.round(size.cost * frac.costFrac) };
}

export function startContentError(s: GameState, gameId: number, kind: 'dlc' | 'update'): string | null {
  const game = s.studio.games.find((g) => g.id === gameId);
  if (!game) return 'No such game';
  if (s.studio.projects.length >= BALANCE.studio.maxProjects) return `The studio can run ${BALANCE.studio.maxProjects} projects at once`;
  if (s.studio.projects.some((p) => p.gameId === gameId && p.kind === kind)) return `${kind === 'dlc' ? 'A DLC' : 'An update'} for it is already in the works`;
  const { cost } = contentSpec(game, kind);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/** Starts a DLC (paid, brings players back) or a free update (fixes the rating) for a live game. */
export function startContent(s: GameState, gameId: number, kind: 'dlc' | 'update'): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = startContentError(s, gameId, kind);
  if (err) return fail(err);
  const d = draft(s);
  const game = d.studio.games.find((g) => g.id === gameId);
  if (!game) return fail('No such game');
  const { need, cost } = contentSpec(game, kind);
  d.cash -= cost;
  const n = kind === 'dlc' ? game.dlcs + 1 : game.updates + 1;
  d.studio.projects.push({
    id: d.nextId++,
    kind,
    title: kind === 'dlc' ? `${game.title}: ${dlcName(d.studio.rng)}` : `${game.title} update 1.${n}`,
    genre: game.genre,
    size: game.size,
    model: game.model,
    gameId,
    work: 0,
    need,
    startedAt: d.tick,
    hype: 0,
    campaigns: [],
  });
  return { ok: true, state: d };
}

/** Why a live event can't start for a game, or null (DESIGN §24.2). */
export function startEventError(s: GameState, gameId: number): string | null {
  const E = BALANCE.studio.event;
  const game = s.studio.games.find((g) => g.id === gameId);
  if (!game) return 'No such game';
  if (effectiveTier(s) < E.tier) return `Live events open at ${eraLabel(E.tier as Tier)}`;
  if (game.eventTicks > 0) return 'An event is already running';
  if (s.tick < game.eventReadyAt) return `The next event can start in ${Math.ceil((game.eventReadyAt - s.tick) / BALANCE.time.ticksPerDay)}d`;
  const cost = eventCost(game);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/** Starts a live event on a game: pays for it; for a few days players flock in and spend more. */
export function startEvent(s: GameState, gameId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = startEventError(s, gameId);
  if (err) return fail(err);
  const d = draft(s);
  const game = d.studio.games.find((g) => g.id === gameId);
  if (!game) return fail('No such game');
  const E = BALANCE.studio.event;
  const day = BALANCE.time.ticksPerDay;
  d.cash -= eventCost(game);
  game.eventTicks = E.days * day;
  game.eventReadyAt = d.tick + E.cooldownDays * day;
  game.events += 1;
  addExp(d, 'events', 1); // teaches the Live-ops Director (DESIGN §25.6)
  return { ok: true, state: d, notice: `🎉 ${eventTitle(s, game)} starts in ${game.title}: ×${E.mult} players for ${E.days} days. Make room on its cluster` };
}

/** Retires a game (DESIGN §23.3): its players go, its cluster returns to contracts, its unfinished content is dropped. */
export function retireGame(s: GameState, gameId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const game = s.studio.games.find((g) => g.id === gameId);
  if (!game) return fail('No such game');
  const d = draft(s);
  retireOnDraft(d, gameId);
  return { ok: true, state: d };
}

/**
 * Takes a live game off the market on a draft: it moves to the past, its DLCs and updates in progress
 * go with it, and every cluster and site on it or on them is freed. Shared by Retire and the Founder's
 * Calls that sell or switch off your MMO (DESIGN §25.7). Returns false if there is no such game.
 */
export function retireOnDraft(d: GameState, gameId: number): boolean {
  const game = d.studio.games.find((g) => g.id === gameId);
  if (!game) return false;
  d.studio.games = d.studio.games.filter((g) => g.id !== gameId);
  d.studio.past.push({ id: game.id, title: game.title, genre: game.genre, quality: game.quality, peak: game.peak, revenue: game.revenue });
  for (const p of d.studio.projects.filter((x) => x.gameId === gameId)) releaseRacks(d, devTask(p));
  d.studio.projects = d.studio.projects.filter((x) => x.gameId !== gameId);
  releaseRacks(d, liveTask(game));
  for (const site of d.sites) if (site.host === gameId) site.host = null;
  syncPower(d);
  return true;
}

/** Drops a project: the budget is spent, the dev cluster goes back to contracts. */
export function cancelProject(s: GameState, projectId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const p = s.studio.projects.find((x) => x.id === projectId);
  if (!p) return fail('No such project');
  const d = draft(s);
  d.studio.projects = d.studio.projects.filter((x) => x.id !== projectId);
  releaseRacks(d, devTask(p));
  syncPower(d);
  return { ok: true, state: d };
}

// ---- Servers (spec §5, §6.1) ----

/** Refund for one server: 50% of its chassis and of its rack's parts (DESIGN §17.1). */
export function serverRefund(s: GameState, kind: ServerKind, rack: Pick<Entity, 'build'>): number {
  return refundOf(s, kind) + Math.round(buildPrice(s, kind, rackBuild(rack)) * BALANCE.sellRefund);
}

/** Why a `kind` server can't be added to this rack, or null. Read-only; drives button state. */
export function addServerError(s: GameState, rackId: number, kind: ServerKind): string | null {
  const rack = findEntity(s, rackId);
  if (!rack?.slots) return 'Select a rack first';
  const avail = availability(s, kind);
  if (!avail.ok) return `${SERVER_LABEL[kind]}: ${lockText(avail)}`;
  if (!fitsIn(rack, kind)) return holderError(kind);
  if (!rack.slots.includes(null)) return `This ${BUILD_DEFS[rack.kind].label.toLowerCase()} is full`;
  const cost = serverPriceIn(s, kind, rack);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

export function addServer(s: GameState, rackId: number, kind: ServerKind, slot?: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = addServerError(s, rackId, kind);
  if (err) return fail(err);
  const d = draft(s);
  const rack = findEntity(d, rackId);
  if (!rack?.slots) return fail('Select a rack first');
  const index = slot ?? rack.slots.indexOf(null);
  if (index < 0 || index >= rack.slots.length || rack.slots[index] !== null) return fail('That slot is taken');
  d.cash -= serverPriceIn(s, kind, rack);
  // Online right away if the watts fit, otherwise tripped until capacity frees up (decision N1).
  const fits = drawOf(d) + placedStats(s, kind, rack).watts <= capacityOf(d);
  rack.slots[index] = { id: d.nextId++, kind, status: fits ? 'online' : 'tripped', timer: 0, wear: 0 };
  d.flags.hints.placedServer = true;
  syncPower(d);
  if (!fits) return { ok: true, state: d, warning: 'Not enough power: the server is waiting for capacity (add a PDU)' };
  return { ok: true, state: d };
}

/** v2.0 (DESIGN §25.4): towers go on wire shelves, rack servers in racks. */
export function fitsIn(holder: Pick<Entity, 'kind'>, kind: ServerKind): boolean {
  return BALANCE.holders[kind] === holder.kind;
}

function holderError(kind: ServerKind): string {
  return BALANCE.holders[kind] === 'shelf' ? `A ${SERVER_LABEL[kind]} goes on a Wire Shelf` : `A ${SERVER_LABEL[kind]} goes in a Server Rack`;
}

/** Why the rack can't be filled with `kind`, or null (DESIGN §16.1). */
export function fillRackError(s: GameState, rackId: number, kind: ServerKind): string | null {
  const rack = findEntity(s, rackId);
  if (!rack?.slots) return 'Select a rack first';
  const avail = availability(s, kind);
  if (!avail.ok) return `${SERVER_LABEL[kind]}: ${lockText(avail)}`;
  if (!fitsIn(rack, kind)) return holderError(kind);
  if (!rack.slots.includes(null)) return `This ${BUILD_DEFS[rack.kind].label.toLowerCase()} is full`;
  const cost = serverPriceIn(s, kind, rack);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/** Servers fillRack would add now, and what they'd cost. */
export function fillRackPlan(s: GameState, rackId: number, kind: ServerKind): { count: number; cost: number } {
  const rack = findEntity(s, rackId);
  const empty = rack?.slots?.filter((x) => x === null).length ?? 0;
  const price = rack ? serverPriceIn(s, kind, rack) : priceOf(s, kind);
  const count = price > 0 ? Math.min(empty, Math.floor(Math.max(0, s.cash) / price)) : empty;
  return { count, cost: count * price };
}

/**
 * Fills a rack's empty slots with one kind, left to right, while cash lasts (DESIGN §16.1). Each
 * server comes online if its watts fit, else it waits tripped, exactly like addServer (decision N1).
 */
export function fillRack(s: GameState, rackId: number, kind: ServerKind): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = fillRackError(s, rackId, kind);
  if (err) return fail(err);
  const d = draft(s);
  const rack = findEntity(d, rackId);
  if (!rack?.slots) return fail('Select a rack first');
  const price = serverPriceIn(s, kind, rack);
  const watts = placedStats(s, kind, rack).watts;
  let waiting = 0;
  for (let i = 0; i < rack.slots.length && d.cash >= price; i++) {
    if (rack.slots[i] !== null) continue;
    const fits = drawOf(d) + watts <= capacityOf(d);
    rack.slots[i] = { id: d.nextId++, kind, status: fits ? 'online' : 'tripped', timer: 0, wear: 0 };
    d.cash -= price;
    if (!fits) waiting++;
  }
  d.flags.hints.placedServer = true;
  syncPower(d);
  if (waiting) return { ok: true, state: d, warning: `${waiting} server${waiting > 1 ? 's are' : ' is'} waiting for power (add a PDU)` };
  return { ok: true, state: d };
}

export function sellServer(s: GameState, rackId: number, slot: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const server = findEntity(s, rackId)?.slots?.[slot];
  if (!server) return fail('That slot is empty');
  const d = draft(s);
  const rack = findEntity(d, rackId);
  if (!rack?.slots) return fail('That slot is empty');
  rack.slots[slot] = null;
  d.cash += serverRefund(s, server.kind, rack);
  syncPower(d);
  return { ok: true, state: d };
}

// ---- Bigger racks and rack jobs (DESIGN §14.1, §14.2) ----

function rackStepPrice(s: GameState, cost: number): number {
  return Math.round(cost * mods(s).priceMult);
}

/** The next size step for this rack, or null at the largest size. */
export function nextRackSize(s: GameState, rackId: number): (typeof BALANCE.racks.sizes)[number] | null {
  const rack = findEntity(s, rackId);
  const slots = rack?.slots;
  if (!slots || rack.kind !== 'rack') return null; // shelves don't grow
  return BALANCE.racks.sizes.find((step) => step.slots > slots.length) ?? null;
}

export function expandRackPrice(s: GameState, rackId: number): number | null {
  const step = nextRackSize(s, rackId);
  return step ? rackStepPrice(s, step.cost) : null;
}

/** Why the rack can't grow, or null. Read-only; drives the Info panel button. */
export function expandRackError(s: GameState, rackId: number): string | null {
  const rack = findEntity(s, rackId);
  if (!rack?.slots) return 'Select a rack first';
  const step = nextRackSize(s, rackId);
  if (!step) return 'This rack is at its largest size';
  if (effectiveTier(s) < step.tier) return `Reach ${eraLabel(step.tier as Tier)} for ${step.slots}-slot racks`;
  const price = rackStepPrice(s, step.cost);
  if (s.cash < price) return `Not enough cash (${formatMoney(price)} needed)`;
  return null;
}

/** Grows a rack to its next size (4 → 8 → 12 slots). Servers stay where they are. */
export function expandRack(s: GameState, rackId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = expandRackError(s, rackId);
  if (err) return fail(err);
  const step = nextRackSize(s, rackId);
  if (!step) return fail('This rack is at its largest size');
  const d = draft(s);
  const rack = findEntity(d, rackId);
  if (!rack?.slots) return fail('Select a rack first');
  d.cash -= rackStepPrice(s, step.cost);
  while (rack.slots.length < step.slots) rack.slots.push(null);
  return { ok: true, state: d };
}

// ---- Server builds (DESIGN §17.1, decision SB1) ----

/** Whether a part is open at the company's tier. */
export function partOpen(s: GameState, slot: PartSlot, id: string): boolean {
  return effectiveTier(s) >= partDef(slot, id).tier;
}

/**
 * What refitting this rack to `build` costs: for every server, each new part's price minus 50% of
 * the part it replaces. Negative when the refit sells parts back.
 */
export function refitCost(s: GameState, rackId: number, build: ServerBuild): number {
  const rack = findEntity(s, rackId);
  if (!rack?.slots) return 0;
  const old = rackBuild(rack);
  let cost = 0;
  for (const server of rack.slots) {
    if (!server) continue;
    for (const slot of PART_SLOTS) {
      if (old[slot] === build[slot]) continue;
      cost += partPrice(s, server.kind, slot, build[slot]) - Math.round(partPrice(s, server.kind, slot, old[slot]) * BALANCE.sellRefund);
    }
  }
  return cost;
}

/** Why the rack can't take `build`, or null. */
export function setRackBuildError(s: GameState, rackId: number, build: ServerBuild): string | null {
  const rack = findEntity(s, rackId);
  if (!rack?.slots) return 'Select a rack first';
  if (rack.kind !== 'rack') return 'Parts fit rack servers only';
  const old = rackBuild(rack);
  if (PART_SLOTS.every((slot) => old[slot] === build[slot])) return 'The rack already has that build';
  for (const slot of PART_SLOTS) {
    if (old[slot] === build[slot]) continue;
    const def = partDef(slot, build[slot]);
    if (!partOpen(s, slot, build[slot])) return `Reach ${eraLabel(def.tier as Tier)} first`;
  }
  const cost = refitCost(s, rackId, build);
  if (cost > 0 && s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/**
 * Gives a rack a new build and refits its servers (DESIGN §17.1). Running servers reboot, like a job
 * switch. An empty rack changes for free; new servers then come with the parts.
 */
export function setRackBuild(s: GameState, rackId: number, build: ServerBuild): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = setRackBuildError(s, rackId, build);
  if (err) return fail(err);
  const d = draft(s);
  const rack = findEntity(d, rackId);
  if (!rack?.slots) return fail('Select a rack first');
  d.cash -= refitCost(s, rackId, build);
  rack.build = { ...build };
  for (const server of rack.slots) {
    if (server && (server.status === 'online' || server.status === 'restarting')) {
      server.status = 'restarting';
      server.timer = BALANCE.power.restartDelay;
    }
  }
  syncPower(d);
  if (d.power.overloaded) return { ok: true, state: d, warning: 'The new parts push power draw over capacity: servers will trip' };
  return { ok: true, state: d };
}

// ---- Contracts (spec §7) ----

export function acceptOfferError(s: GameState, offerId: number): string | null {
  const offer = s.offers.find((o) => o.id === offerId);
  if (!offer) return 'That offer has expired';
  if (BALANCE.clientTypes[offer.type].needsUps && !hasUps(s)) return 'Fintech clients need a UPS in your room';
  const slots = contractSlots(s);
  if (s.contracts.length >= slots) return `No free contract slots (${s.contracts.length} / ${slots})`;
  return null;
}

export function acceptOffer(s: GameState, offerId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = acceptOfferError(s, offerId);
  if (err) return fail(err);
  const d = draft(s);
  const offer = d.offers.find((o) => o.id === offerId);
  if (!offer) return fail('That offer has expired');
  d.offers = d.offers.filter((o) => o.id !== offerId);
  d.contracts.push({
    ...offer,
    remaining: offer.duration,
    satisfaction: BALANCE.contracts.startSatisfaction,
    acceptedAtTick: d.tick,
    spikeTicks: 0,
  });
  d.flags.hints.accepted = true;
  return { ok: true, state: d };
}

/** Uses effective pay, like the client-cancel penalty (DESIGN §13.4). */
export function cancelPenalty(s: GameState, c: Pick<Contract, 'payPerTick'>): number {
  return BALANCE.contracts.cancelPenaltyTicks * effectivePay(s, c);
}

/** Manual cancel: same cash penalty as a client cancelling, but only −4 rep (§7). */
export function cancelContract(s: GameState, contractId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const c = s.contracts.find((x) => x.id === contractId);
  if (!c) return fail('No such contract');
  const d = draft(s);
  d.contracts = d.contracts.filter((x) => x.id !== contractId);
  d.cash -= cancelPenalty(s, c);
  d.reputation = clampRep(d.reputation - BALANCE.contracts.repManualCancel);
  return { ok: true, state: d };
}

/** §6.3 repair: 25% of the server's price, takes 3 ticks (On-call Techs lower both). */
export function repairCost(s: GameState, kind: ServerKind): number {
  return repairCostOf(s, kind);
}

export function repairServer(s: GameState, rackId: number, slot: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const server = findEntity(s, rackId)?.slots?.[slot];
  if (!server || server.status !== 'failed') return fail('Only failed servers can be repaired');
  const cost = repairCost(s, server.kind);
  if (s.cash < cost) return fail(`Not enough cash (${formatMoney(cost)} needed)`);
  const d = draft(s);
  const target = findEntity(d, rackId)?.slots?.[slot];
  if (!target) return fail('Only failed servers can be repaired');
  d.cash -= cost;
  target.status = 'repairing';
  target.timer = mods(s).repairTicks;
  addExp(d, 'fixes', 1); // teaches Self-healing (DESIGN §25.6)
  return { ok: true, state: d };
}

/** Every failed server, lowest id first, with its rack and slot (DESIGN §16.1). */
export function failedServers(s: GameState): { rackId: number; slot: number; kind: ServerKind; id: number }[] {
  const out: { rackId: number; slot: number; kind: ServerKind; id: number }[] = [];
  for (const e of s.entities) e.slots?.forEach((x, slot) => x?.status === 'failed' && out.push({ rackId: e.id, slot, kind: x.kind, id: x.id }));
  return out.sort((a, b) => a.id - b.id);
}

/** Total cost to repair every failed server. */
export function repairAllCost(s: GameState): number {
  return failedServers(s).reduce((a, f) => a + repairCost(s, f.kind), 0);
}

/** Repairs failed servers lowest id first while cash lasts (DESIGN §16.1). */
export function repairAll(s: GameState): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const failed = failedServers(s);
  const first = failed[0];
  if (!first) return fail('No failed servers');
  const d = draft(s);
  const ticks = mods(s).repairTicks;
  let repaired = 0;
  for (const f of failed) {
    const cost = repairCost(s, f.kind);
    if (d.cash < cost) continue;
    const target = findEntity(d, f.rackId)?.slots?.[f.slot];
    if (!target) continue;
    d.cash -= cost;
    target.status = 'repairing';
    target.timer = ticks;
    repaired++;
  }
  addExp(d, 'fixes', repaired);
  if (!repaired) return fail(`Not enough cash (${formatMoney(repairCost(s, first.kind))} needed)`);
  if (repaired < failed.length) return { ok: true, state: d, warning: `Repaired ${repaired} of ${failed.length}: not enough cash for the rest` };
  return { ok: true, state: d };
}

// ---- Servicing worn servers (v0.6, DESIGN §18.2) ----

/** Servers in the rack that a service would touch: working (not failed or repairing) with some wear. */
function serviceable(rack: Entity): Server[] {
  return (rack.slots ?? []).filter((x): x is Server => x !== null && x.wear > 0 && x.status !== 'failed' && x.status !== 'repairing');
}

/** Cost to service every worn server in the rack. */
export function serviceRackCost(s: GameState, rackId: number): number {
  const rack = findEntity(s, rackId);
  if (!rack) return 0;
  const m = mods(s);
  return serviceable(rack).reduce((a, x) => a + serviceCostOf(s, x.kind, x.wear, m), 0);
}

export function serviceRackError(s: GameState, rackId: number): string | null {
  const rack = findEntity(s, rackId);
  if (!rack?.slots) return 'Select a rack first';
  if (!serviceable(rack).length) return 'Nothing to service: no worn servers';
  const cost = serviceRackCost(s, rackId);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/** Resets the wear of every working server in the rack. Instant: no downtime. */
export function serviceRack(s: GameState, rackId: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = serviceRackError(s, rackId);
  if (err) return fail(err);
  const d = draft(s);
  const rack = findEntity(d, rackId);
  if (!rack) return fail('Select a rack first');
  d.cash -= serviceRackCost(s, rackId);
  for (const x of serviceable(rack)) {
    x.wear = 0;
    d.meta.serviced += 1;
    addExp(d, 'fixes', 1);
  }
  return { ok: true, state: d };
}

/** Highest wear in the rack among the servers a service would touch (0 if none). */
export function rackWear(rack: Entity): number {
  return serviceable(rack).reduce((a, x) => Math.max(a, x.wear), 0);
}

/** Racks worth servicing (some server at or above the worn line), most worn first. */
export function wornRacks(s: GameState): Entity[] {
  return s.entities.filter((e) => rackWear(e) >= BALANCE.wear.failFrom).sort((a, b) => rackWear(b) - rackWear(a) || a.id - b.id);
}

/** Total cost to service every worn rack. */
export function serviceAllCost(s: GameState): number {
  return wornRacks(s).reduce((a, e) => a + serviceRackCost(s, e.id), 0);
}

/** Services worn racks, most worn first, while cash lasts (mirrors repairAll). */
export function serviceAll(s: GameState): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const racks = wornRacks(s);
  const first = racks[0];
  if (!first) return fail('No worn racks');
  let state = s;
  let done = 0;
  for (const rack of racks) {
    const r = serviceRack(state, rack.id);
    if (!r.ok) continue;
    state = r.state;
    done++;
  }
  if (!done) return fail(`Not enough cash (${formatMoney(serviceRackCost(s, first.id))} needed)`);
  if (done < racks.length) return { ok: true, state, warning: `Serviced ${done} of ${racks.length} racks: not enough cash for the rest` };
  return { ok: true, state };
}

// ---- Bank (v0.7, DESIGN §19.2) ----

/** The largest loan the company's tier allows. */
export function loanAmount(s: GameState): number {
  const tier = effectiveTier(s);
  return BALANCE.bank.loans.reduce((a, l) => (l.tier <= tier ? Math.max(a, l.amount) : a), 0);
}

/** Total to repay for a loan of `amount`. */
export function loanOwed(amount: number): number {
  return Math.round(amount * (1 + BALANCE.bank.fee));
}

export function takeLoanError(s: GameState): string | null {
  if (s.flags.gameOver || s.flags.betweenRuns) return s.flags.gameOver ? 'Game over' : 'The company has been sold';
  if (s.bank.loan) return 'Repay your current loan first';
  if (loanAmount(s) <= 0) return 'No loan available';
  return null;
}

export function takeLoan(s: GameState): ActionResult {
  const err = takeLoanError(s);
  if (err) return fail(err);
  const amount = loanAmount(s);
  const d = draft(s);
  d.cash += amount;
  d.bank.loan = { amount, owed: loanOwed(amount) };
  return { ok: true, state: d };
}

/** Pays off the whole remaining balance now (no discount: the fee is the price of the money). */
export function repayLoan(s: GameState): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const loan = s.bank.loan;
  if (!loan) return fail('No loan to repay');
  if (s.cash < loan.owed) return fail(`Not enough cash (${formatMoney(loan.owed)} needed)`);
  const d = draft(s);
  d.cash -= loan.owed;
  d.bank.loan = null;
  d.bank.repaid += 1;
  return { ok: true, state: d };
}

// ---- Room expansion (spec §4) ----

export function expandCost(s: GameState): number {
  const r = BALANCE.room;
  return Math.round(r.expandBaseCost * r.expandMult ** s.expansions);
}

/** Why the room can't grow (ignoring cash), or null. The tier's room cap never shrinks a room (DESIGN §13.2). */
export function expandBlock(s: GameState): string | null {
  if (s.roomCols + BALANCE.room.expandCols <= mods(s).roomMaxCols) return null;
  const tier = expandTierBlocked(s);
  return tier !== null ? `Reach ${eraLabel(tier)} to expand further` : 'The room is already at its maximum size';
}

/** The tier whose room cap would allow the next expansion, if the current cap is what blocks it. */
export function expandTierBlocked(s: GameState): Tier | null {
  const next = s.roomCols + BALANCE.room.expandCols;
  if (next <= mods(s).roomMaxCols) return null;
  for (let t = s.tier + 1; t <= MAX_TIER; t++) if (next <= tierDef(t as Tier).roomMaxCols) return t as Tier;
  return null;
}

export function canExpand(s: GameState): boolean {
  return expandBlock(s) === null;
}

export function expandRoom(s: GameState): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const block = expandBlock(s);
  if (block) return fail(block);
  const cost = expandCost(s);
  if (s.cash < cost) return fail(`Not enough cash (${formatMoney(cost)} needed)`);
  const d = draft(s);
  d.cash -= cost;
  const oldCols = d.roomCols;
  const newCols = oldCols + BALANCE.room.expandCols;
  // Temps are row-major, so re-lay them out at the new width; new floor starts at ambient.
  const ambient = ambientOf(s); // v0.7: new floor starts at the location's air temperature
  const temps = new Array<number>(newCols * d.roomRows).fill(ambient);
  for (let y = 0; y < d.roomRows; y++) {
    for (let x = 0; x < oldCols; x++) temps[y * newCols + x] = s.temps[y * oldCols + x] ?? ambient;
  }
  d.temps = temps;
  d.roomCols = newCols;
  d.expansions += 1;
  return { ok: true, state: d };
}

// ---- Eras (DESIGN §25.1, decision V15; licences retired, RT1) ----

/**
 * The turning-point act: with every goal of the next era met, pay its price and move in. The room
 * grows to the era's size around what you built, the new building's feed and kit come with it.
 */
export function advanceEra(s: GameState, location?: LocationId): ActionResult {
  const err = advanceEraError(s, location);
  if (err) return fail(err);
  const d = draft(s);
  const tier = enterNextEra(d);
  // The Network era's act is opening your second site (DESIGN §25.5): its price is the act's.
  if (siteEra(tier) && location !== undefined) addSite(d, location);
  syncPower(d);
  return { ok: true, state: d, notice: tierUpText(tier) };
}

// ---- Remote sites (DESIGN §25.5) ----

/** Why a site can't open at `location` now, or null. */
export function openSiteError(s: GameState, location: LocationId): string | null {
  if (!techReady(s, 'sites')) return `Remote sites open in the ${tierDef(BALANCE.tech.sites.era as Tier).name}`;
  if (!openLocations(s).includes(location)) return location === s.location ? 'Your HQ is already there' : 'You already have a site there';
  const cost = siteOpenCost(s);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/** Opens a remote site: one module, copying HQ's blueprint. */
export function openSite(s: GameState, location: LocationId): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = openSiteError(s, location);
  if (err) return fail(err);
  const d = draft(s);
  d.cash -= siteOpenCost(s);
  addSite(d, location);
  return { ok: true, state: d };
}

function siteOf(s: GameState, id: number) {
  return s.sites.find((x) => x.id === id);
}

export function expandSiteError(s: GameState, id: number): string | null {
  const site = siteOf(s, id);
  if (!site) return 'No such site';
  const cost = moduleCost(site);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/** Adds a module to a site: more compute, more power. */
export function expandSite(s: GameState, id: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = expandSiteError(s, id);
  if (err) return fail(err);
  const d = draft(s);
  const site = siteOf(d, id);
  if (!site) return fail('No such site');
  d.cash -= moduleCost(site);
  site.modules += 1;
  return { ok: true, state: d };
}

export function serviceSiteError(s: GameState, id: number): string | null {
  const site = siteOf(s, id);
  if (!site) return 'No such site';
  const cost = siteServiceCost(site);
  if (cost <= 0) return 'Nothing to service';
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

/** Sends a crew: the site's health back to full. Counts as fixes (it teaches Self-healing). */
export function serviceSite(s: GameState, id: number): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = serviceSiteError(s, id);
  if (err) return fail(err);
  const d = draft(s);
  const site = siteOf(d, id);
  if (!site) return fail('No such site');
  d.cash -= siteServiceCost(site);
  site.health = 1;
  addExp(d, 'fixes', site.modules);
  return { ok: true, state: d };
}

/** Points a site at a live game (or at nothing). */
export function setSiteHost(s: GameState, id: number, gameId: number | null): ActionResult {
  const site = siteOf(s, id);
  if (!site) return fail('No such site');
  if (gameId !== null && !s.studio.games.some((g) => g.id === gameId)) return fail('No such game');
  if (site.host === gameId) return { ok: true, state: s };
  const d = draft(s);
  const target = siteOf(d, id);
  if (target) target.host = gameId;
  return { ok: true, state: d };
}

// ---- Autopilots and the Course (DESIGN §25.6) ----

/** Switches a learned autopilot on or off; in Autonomy they stay on. */
export function setAutopilot(s: GameState, id: AutopilotId, on: boolean): ActionResult {
  if (!AUTOPILOT_IDS.includes(id)) return fail('No such autopilot');
  if (!techReady(s, id)) return fail(`${TECH_LABEL[id]} isn't learned yet`);
  if (!on && effectiveTier(s) >= BALANCE.automation.alwaysOnEra) return fail('The company runs itself now: autopilots stay on');
  if (s.company.autopilots[id] === on) return { ok: true, state: s };
  const d = draft(s);
  d.company.autopilots[id] = on;
  return { ok: true, state: d };
}

export function setCourseError(s: GameState, course: Course): string | null {
  if (!COURSE_IDS.includes(course)) return 'No such course';
  if (!techReady(s, 'directives')) return `The Course comes with ${tierDef(BALANCE.tech.directives.era as Tier).name}`;
  if (s.company.course === course) return 'Already the course';
  const wait = s.company.courseSetAt + BALANCE.course.cooldownDays * BALANCE.time.ticksPerDay - s.tick;
  if (s.company.course !== null && wait > 0) return `The company is still turning: ${wait}h`;
  return null;
}

/** Sets what the company optimises for (DESIGN §25.6). */
export function setCourse(s: GameState, course: Course): ActionResult {
  const err = setCourseError(s, course);
  if (err) return fail(err);
  const d = draft(s);
  d.company.course = course;
  d.company.courseSetAt = d.tick;
  return { ok: true, state: d };
}

// ---- Founder's Calls (DESIGN §25.7) ----

/** Answers the pending Founder's Call with option 0 or 1. */
export function answerCall(s: GameState, choice: 0 | 1): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  if (!s.story.call) return fail('No decision is waiting');
  if (choice !== 0 && choice !== 1) return fail('No such answer');
  const d = draft(s);
  const def = resolveCall(d, choice, d.tick);
  if (!def) return fail('No decision is waiting');
  return { ok: true, state: d };
}

// ---- Upgrades (DESIGN §13.4, decision UP1) ----

/** Why the next level can't be bought, or null. Read-only; drives the Upgrades tab buttons. */
export function buyUpgradeError(s: GameState, id: UpgradeId): string | null {
  const def = BALANCE.upgrades[id];
  if (effectiveTier(s) < def.tier) return `Reach ${eraLabel(def.tier as Tier)} first`;
  const tech = upgradeTech(id);
  if (tech && !techReady(s, tech)) return `Learn ${TECH_LABEL[tech]} first`;
  if (s.upgrades[id] >= def.max) return 'Already at max level';
  const price = upgradePrice(s, id);
  if (s.cash < price) return `Not enough cash (${formatMoney(price)} needed)`;
  return null;
}

export function buyUpgrade(s: GameState, id: UpgradeId): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  const err = buyUpgradeError(s, id);
  if (err) return fail(err);
  const d = draft(s);
  d.cash -= upgradePrice(s, id);
  d.upgrades[id] += 1;
  // Watts may have changed (Efficient PSUs): keep the displayed numbers live while paused.
  syncPower(d);
  return { ok: true, state: d };
}

// ---- Rebirth and Founder Perks (DESIGN §13.5, decisions RB1–RB4) ----

/** ◆ = floor(sqrt(run lifetime / 2,500)) (RB1). */
export function founderPointsFor(lifetime: number): number {
  return Math.floor(Math.sqrt(Math.max(0, lifetime) / BALANCE.rebirth.pointsDivisor));
}

/** ◆ for selling this company now: the formula × Golden Parachute (DESIGN §17.2). */
export function salePoints(s: GameState): number {
  return Math.floor(founderPointsFor(s.lifetimeEarnings) * (1 + BALANCE.perks.goldenParachute.perLevel * s.meta.perks.goldenParachute));
}

/** Run lifetime earnings needed for the next ◆ (UI preview). */
export function nextPointAt(lifetime: number): number {
  return (founderPointsFor(lifetime) + 1) ** 2 * BALANCE.rebirth.pointsDivisor;
}

/** Why the company can't be sold now, or null. Uses the real tier, not debug "Unlock all". */
export function sellCompanyError(s: GameState): string | null {
  if (s.flags.gameOver) return 'Game over';
  if (s.flags.betweenRuns) return 'Already sold';
  if (s.tier < BALANCE.rebirth.minTier) return `Reach ${eraLabel(BALANCE.rebirth.minTier as Tier)} to sell the company`;
  return null;
}

function sell(s: GameState): GameState {
  const d = draft(s);
  d.meta.founderPoints += salePoints(s);
  d.meta.totalLifetime += s.lifetimeEarnings;
  d.flags.betweenRuns = true;
  d.speed = 0;
  return d;
}

/**
 * Sell the company (RB1). The old run stays in the state until foundCompany, so a reload here
 * reopens the Perk shop; tick() does nothing meanwhile.
 */
export function sellCompany(s: GameState): ActionResult {
  const err = sellCompanyError(s);
  if (err) return fail(err);
  return { ok: true, state: sell(s) };
}

const between = (s: GameState) => s.flags.betweenRuns || s.flags.gameOver;

/** Why the next level of a perk can't be bought, or null. Perks are bought only between runs (RB4). */
export function buyPerkError(s: GameState, id: PerkId): string | null {
  if (!between(s)) return 'Skills are bought between companies';
  if (s.meta.perks[id] >= BALANCE.perks[id].max) return 'Already at max level';
  const parent = perkParent(id);
  if (parent && !perkReachable(s, id)) return `Needs ${PERK_LABEL[parent]} first`;
  const price = perkPrice(s, id);
  if (s.meta.founderPoints < price) return `Not enough Founder Points (◆ ${price} needed)`;
  return null;
}

export function buyPerk(s: GameState, id: PerkId): ActionResult {
  const err = buyPerkError(s, id);
  if (err) return fail(err);
  const d = draft(s);
  d.meta.founderPoints -= perkPrice(s, id);
  d.meta.perks[id] += 1;
  return { ok: true, state: d };
}

/**
 * Found the next company after a sale or bankruptcy (RB2). The seed comes from the old run's RNG,
 * so the same state always founds the same company. Patents carries learned buildings and servers over,
 * each usable once its era is reached (TE3). Keeps meta and dismissed hints; everything else starts fresh.
 */
/** Why a company can't be founded at `location` now, or null (DESIGN §19.1). */
export function locationError(location: LocationId): string | null {
  if (!LOCATION_IDS.includes(location)) return 'Unknown location';
  return null;
}

export function foundCompany(s: GameState, location: LocationId = 'hometown'): ActionResult {
  if (!between(s)) return fail('Sell the company first');
  const locErr = locationError(location);
  if (locErr) return fail(locErr);
  const rng = structuredClone(s.rng);
  const seed = rngInt(rng, 1, BALANCE.rebirth.seedMax);
  // A bankrupt run's earnings still count toward the profile total (sold runs added theirs at sale).
  const meta = { ...structuredClone(s.meta), runs: s.meta.runs + 1 };
  if (!s.flags.betweenRuns) meta.totalLifetime += s.lifetimeEarnings;
  // Patents keeps the buildings and servers you learned (DESIGN §25.10), not era systems; each waits for its era (TE3).
  const keep = s.meta.perks.patents > 0 ? s.tech.filter((id) => id in BALANCE.entities || id in BALANCE.servers) : [];
  const d = foundStudio(createInitialState(seed, meta, keep, location));
  d.flags.hintsDismissed = s.flags.hintsDismissed;
  d.flags.tutorialStep = s.flags.tutorialStep;
  d.flags.tipsDismissed = [...s.flags.tipsDismissed];
  d.flags.guidesSeen = [...s.flags.guidesSeen];
  d.flags.guidesOff = s.flags.guidesOff;
  syncPower(d);
  return { ok: true, state: d };
}

/**
 * Main menu "New game" while a profile exists: abandon the current company for a fresh one, keeping
 * ◆ and perks (RB2: only "Delete save" wipes the profile). Earns no ◆ and keeps no tech.
 * The shell picks the seed, as for any new game.
 */
export function abandonCompany(s: GameState, seed: number): GameState {
  const meta = { ...structuredClone(s.meta), runs: s.meta.runs + 1 };
  if (!s.flags.betweenRuns) meta.totalLifetime += s.lifetimeEarnings;
  const d = foundStudio(createInitialState(seed, meta));
  d.flags.hintsDismissed = s.flags.hintsDismissed;
  d.flags.tutorialStep = s.flags.tutorialStep;
  d.flags.tipsDismissed = [...s.flags.tipsDismissed];
  d.flags.guidesSeen = [...s.flags.guidesSeen];
  d.flags.guidesOff = s.flags.guidesOff;
  syncPower(d);
  return d;
}

/** First-run hint box (spec §9). */
// ---- First-run tutorial (DESIGN §20) ----

/** Moves the tutorial to `step` (the overlay decides when). */
export function setTutorialStep(s: GameState, step: number): ActionResult {
  if (!Number.isInteger(step) || step < 0 || step >= TUTORIAL_STEPS.length) return fail('No such tutorial step');
  if (s.flags.tutorialStep === step) return { ok: true, state: s };
  const d = draft(s);
  d.flags.tutorialStep = step;
  return { ok: true, state: d };
}

/** Finished: the tutorial covered the old "Getting started" box and the Basement briefing (DESIGN §25.7). */
export function completeTutorial(s: GameState): ActionResult {
  const d = draft(s);
  d.flags.tutorialStep = null;
  d.flags.hintsDismissed = true;
  if (!d.flags.guidesSeen.includes('era1')) d.flags.guidesSeen.push('era1');
  return { ok: true, state: d };
}

/** Skipped: the "Getting started" box stays as a lighter guide. */
export function skipTutorial(s: GameState): ActionResult {
  if (s.flags.tutorialStep === null) return { ok: true, state: s };
  const d = draft(s);
  d.flags.tutorialStep = null;
  return { ok: true, state: d };
}

/**
 * v2.0 a brand-new company: the empty basement and your MMO already in development (DESIGN §25.3).
 * The shell picks the seed; this is what "New game" starts.
 */
export function startNewCompany(seed: number): GameState {
  const d = foundStudio(createInitialState(seed));
  syncPower(d);
  return d;
}

/** v2.0 an era briefing was read (DESIGN §25.7): recorded in flags.guidesSeen, kept across companies. */
export function markBriefingSeen(s: GameState, tier: Tier): ActionResult {
  const id = `era${tier}`;
  if (s.flags.guidesSeen.includes(id)) return { ok: true, state: s };
  const d = draft(s);
  d.flags.guidesSeen.push(id);
  return { ok: true, state: d };
}

/** ☰ Menu "Replay tutorial": from the start; steps already done are passed over. */
export function restartTutorial(s: GameState): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail(s.flags.gameOver ? 'Game over' : 'The company has been sold');
  return setTutorialStep(s, 0);
}

export function dismissHints(s: GameState): ActionResult {
  const d = draft(s);
  d.flags.hintsDismissed = true;
  return { ok: true, state: d };
}

/** Closes a v0.2 tip for good (DESIGN §13.8). No-op if already closed. */
export function dismissTip(s: GameState, id: TipId): ActionResult {
  if (s.flags.tipsDismissed.includes(id)) return { ok: true, state: s };
  const d = draft(s);
  d.flags.tipsDismissed.push(id);
  return { ok: true, state: d };
}

/** Win screen: keep going after $1M (spec §10). */
export function keepPlaying(s: GameState): ActionResult {
  const d = draft(s);
  d.flags.keepPlaying = true;
  return { ok: true, state: d };
}

// ---- Debug (spec §12). Only reachable from debug.ts, which is DEV-only. ----

export function debugAddCash(s: GameState): ActionResult {
  const d = draft(s);
  d.cash += BALANCE.ui.debugCash; // lifetime unchanged (decision L1)
  return { ok: true, state: d };
}

export function debugUnlockAll(s: GameState): ActionResult {
  const d = draft(s);
  d.flags.unlockAll = true;
  return { ok: true, state: d };
}

/** Debug: move into the next era, skipping its goals and price. */
export function debugTierUp(s: GameState): ActionResult {
  if (s.tier >= MAX_TIER) return fail('Already in the last era');
  const d = draft(s);
  const cost = tierDef((s.tier + 1) as Tier).moveCost;
  d.cash += cost;
  enterNextEra(d);
  syncPower(d);
  return { ok: true, state: d };
}

/** Debug: every upgrade to max level, free. */
export function debugMaxUpgrades(s: GameState): ActionResult {
  const d = draft(s);
  for (const id of UPGRADE_IDS) d.upgrades[id] = BALANCE.upgrades[id].max;
  syncPower(d);
  return { ok: true, state: d };
}

/** Debug: +10 ◆. */
export function debugAddPoints(s: GameState): ActionResult {
  const d = draft(s);
  d.meta.founderPoints += BALANCE.ui.debugPoints;
  return { ok: true, state: d };
}

/** Debug: sell now, skipping the tier check. */
export function debugSellCompany(s: GameState): ActionResult {
  if (s.flags.gameOver || s.flags.betweenRuns) return fail('Not in a running company');
  return { ok: true, state: sell(s) };
}

/** Debug: threat intel now, attack in `warnTicks` hours (DESIGN §15.4). */
export function debugDdos(s: GameState): ActionResult {
  const d = draft(s);
  const events: SimEvent[] = [];
  warnDdos(d, events, d.tick + BALANCE.ddos.warnTicks);
  const first = events[0];
  return { ok: true, state: d, warning: first?.type === 'toast' ? first.text : undefined };
}

/** Debug: fire an event now through the same code path as the scheduler (spec §12). */
export function debugTriggerEvent(s: GameState, kind: EventKind): ActionResult {
  const d = draft(s);
  const events: SimEvent[] = [];
  triggerEvent(d, kind, events);
  syncPower(d);
  const first = events[0];
  return { ok: true, state: d, warning: first?.type === 'toast' ? first.text : undefined };
}
