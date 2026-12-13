// Contracts, read-only (spec §6.4, §7; V22, DESIGN §28.2): what each client needs, where it is hosted, and who
// gets served. A client runs on its host: a holder's cluster (the cluster's raw compute is shared among the
// clients it hosts, each paying its type's hop overhead) or a remote site. Ported from src/sim/contracts.ts and
// reshaped by V22.
import { BALANCE, type ClientType } from '../../content/index';
import { clusterOf, derive } from '../derived/index';
import { effectiveEra, eraDef, type Mods } from '../derived/mods';
import { overheadOf, type Cluster } from '../derived/topology';
import type { Contract, Entity, Game, Offer, Site, World } from '../types/index';
import { holidayAt } from './calendar';
import { ddosFactor } from './ddos';
import { edgeNeedMult, reachMult, siteCompute } from './sites';
import { placedStats } from './stats';

const C = BALANCE.contracts;
const CT = BALANCE.clientTypes;
const D = BALANCE.demand;
const A = BALANCE.contracts.anchor;
const DAY = BALANCE.time.ticksPerDay;

export function clampRep(rep: number): number {
  return Math.min(C.repMax, Math.max(C.repMin, rep));
}

/** A client type's demand multiplier at an hour of the day (0–23): busy evenings, quiet nights for some. */
export function hourMult(type: ClientType, hour: number): number {
  const def = CT[type];
  if (hour >= D.eveningFrom) return def.evening;
  if (hour < D.nightUntil) return def.night;
  return 1;
}

/**
 * Compute a client needs at `tick`: a Traffic Spike (decision C4), its type's hour of day, a holiday for web and
 * streaming, and Edge Caches. A contract's is rounded up; the anchor's grows smoothly and is not.
 */
export function contractNeed(w: World, c: Pick<Contract, 'type' | 'compute' | 'spikeTicks' | 'anchor'>, tick: number = w.tick): number {
  let mult = c.spikeTicks > 0 ? BALANCE.events.spike.mult : 1;
  mult *= hourMult(c.type, tick % DAY);
  if (CT[c.type].holiday && holidayAt(tick)) mult *= BALANCE.calendar.holidayMult;
  if (CT[c.type].edge) mult *= edgeNeedMult(w);
  if (c.anchor) return c.compute * mult;
  return mult === 1 ? c.compute : Math.ceil(c.compute * mult);
}

/**
 * Compute a client needs at its type's busiest hour (no spike or holiday): what a place must keep for it all day, as
 * a careful player or a high-level script plans (DESIGN §28.3). Edge Caches count; a contract's is rounded up.
 */
export function busiestNeed(w: World, c: Pick<Contract, 'type' | 'compute' | 'anchor'>): number {
  const def = CT[c.type];
  const mult = Math.max(1, def.evening, def.night) * (def.edge ? edgeNeedMult(w) : 1);
  return c.anchor ? c.compute * mult : Math.ceil(c.compute * mult);
}

/** What a contract pays per tick after pay multipliers (applied at payout, so active contracts benefit at once). */
export function effectivePay(c: Pick<Contract, 'payPerTick' | 'type'>, m: Mods, w?: Pick<World, 'story'>): number {
  // The audit call (DESIGN §28.5.2): a bank that read your runbooks pays fintech clients more for good.
  const audit = w && c.type === 'fintech' && w.story.answers.audit === '0' ? BALANCE.story.calls.audit.fintechPay : 1;
  return c.payPerTick * m.payMult * audit;
}

/** Online compute of one holder (Overclocking, the rack's parts and a tune-up apply). */
export function rackCompute(e: Entity, m: Mods): number {
  let total = 0;
  for (const server of e.slots ?? []) if (server?.status === 'online') total += placedStats(server.kind, e, m).compute;
  return total;
}

/** Online compute of every holder at HQ, before any network overhead. */
export function onlineCompute(g: Game, m: Mods = derive(g).mods): number {
  let total = 0;
  for (const e of derive(g).holders) total += rackCompute(e, m);
  return total;
}

/** Online compute of a cluster's holders, before overhead. */
export function clusterRaw(g: Game, cluster: Pick<Cluster, 'racks'>, m: Mods): number {
  let total = 0;
  for (const id of cluster.racks) {
    const rack = g.world.entities[id];
    if (rack) total += rackCompute(rack, m);
  }
  return total;
}

/** Whether a cluster has a GPU rack: AI training runs only there (DESIGN §28.2.4). */
export function clusterHasGpu(g: Game, cluster: Pick<Cluster, 'racks'>): boolean {
  return cluster.racks.some((id) => g.world.entities[id]?.build?.accel === 'gpu');
}

// ---- Where a client runs ----

/** A client's place: an HQ cluster (keyed by its id) or a remote site (keyed by the site's id). */
export type Place = { kind: 'cluster'; key: number; cluster: Cluster } | { kind: 'site'; key: number; site: Site };

/** The place a host id names now, or null (nothing there: the client is unhosted). */
export function placeOf(g: Game, host: number | null): Place | null {
  if (host === null) return null;
  const e = g.world.entities[host];
  if (e?.slots) {
    const cluster = clusterOf(derive(g), host);
    return cluster ? { kind: 'cluster', key: cluster.id, cluster } : null;
  }
  const site = g.world.sites.find((s) => s.id === host);
  return site ? { kind: 'site', key: site.id, site } : null;
}

/** Whether a client of `type` can run at `place`: AI training needs a GPU rack in the cluster, and no site has one. */
export function placeFits(g: Game, type: ClientType, place: Place): boolean {
  if (!CT[type].needsGpu) return true;
  return place.kind === 'cluster' && clusterHasGpu(g, place.cluster);
}

/** Share of raw compute lost on the way to a client of `type` at `place` (sites have no hops). */
export function placeOverhead(type: ClientType, place: Place): number {
  return place.kind === 'cluster' ? overheadOf(place.cluster, CT[type].latency) : 0;
}

/** Every place that can host clients, HQ clusters first (lowest id first), then sites in opening order. */
export function allPlaces(g: Game): Place[] {
  const out: Place[] = derive(g).clusters.map((cluster) => ({ kind: 'cluster', key: cluster.id, cluster }) as Place);
  for (const site of g.world.sites) out.push({ kind: 'site', key: site.id, site });
  return out;
}

export interface PlaceUse {
  /** Raw compute it has this tick (an HQ cluster after a DDoS leak's share). */
  capacity: number;
  /** Raw compute its clients took. */
  used: number;
  /** The clients it hosts, in serving order. */
  clients: number[];
}

export interface Allocation {
  /** Raw compute every place has, and what was used. */
  available: number;
  used: number;
  /** Compute delivered to clients (after overhead): the load, DESIGN §28.4's peakLoad. */
  load: number;
  /** Contracts that got everything they need this tick. */
  servedIds: number[];
  /** Share of its need each contract got this tick (0–1), by id. */
  fraction: Record<number, number>;
  /** Each place, by its key (a cluster's id or a site's id). */
  places: Record<number, PlaceUse>;
  /** Clients that are unhosted, or whose host can't run them (served nothing). */
  stranded: number[];
}

/** Serving order: oldest first, then id; flexible clients (Research Batch) after everyone else (decision C7a). */
export function servingOrder(contracts: readonly Contract[]): Contract[] {
  const flexible = (c: Contract) => (CT[c.type].strictness === 0 ? 1 : 0);
  return [...contracts].sort((a, b) => flexible(a) - flexible(b) || a.acceptedAtTick - b.acceptedAtTick || a.id - b.id);
}

/**
 * Partial service, place by place: each client takes its need, grossed up by its place's overhead, or whatever its
 * place has left. A leaking DDoS attack knocks out a share of every HQ cluster first; sites are untouched.
 */
export function allocate(g: Game, m: Mods = derive(g).mods): Allocation {
  const w = g.world;
  const ddos = ddosFactor(g, m);
  const places: Record<number, PlaceUse> = {};
  let available = 0;
  for (const p of allPlaces(g)) {
    const capacity = p.kind === 'cluster' ? clusterRaw(g, p.cluster, m) * ddos : siteCompute(p.site);
    places[p.key] = { capacity, used: 0, clients: [] };
    available += capacity;
  }
  const servedIds: number[] = [];
  const fraction: Record<number, number> = {};
  const stranded: number[] = [];
  let used = 0;
  let load = 0;
  for (const c of servingOrder(w.contracts.active)) {
    const need = contractNeed(w, c);
    const place = placeOf(g, c.host);
    const use = place ? places[place.key] : undefined;
    if (!place || !use || !placeFits(g, c.type, place)) {
      fraction[c.id] = need > 0 ? 0 : 1;
      if (need <= 0) servedIds.push(c.id);
      stranded.push(c.id);
      continue;
    }
    use.clients.push(c.id);
    const raw = need / (1 - placeOverhead(c.type, place));
    const give = Math.min(raw, Math.max(0, use.capacity - use.used));
    use.used += give;
    used += give;
    const f = raw > 0 ? give / raw : 1;
    fraction[c.id] = f;
    load += need * f;
    if (f >= 1) servedIds.push(c.id);
  }
  return { available, used, load, servedIds, fraction, places, stranded };
}

/**
 * The place a new client of `type` would go: the one with the most spare raw compute that can run it (lowest key on
 * a tie), or null when nothing can. `spare` is each place's capacity less what is used, from allocate().
 */
export function bestPlace(g: Game, type: ClientType, spare: Record<number, number>): Place | null {
  let best: Place | null = null;
  let most = -Infinity;
  for (const p of allPlaces(g)) {
    if (!placeFits(g, type, p)) continue;
    const s = spare[p.key] ?? 0;
    if (s > most) {
      most = s;
      best = p;
    }
  }
  return best;
}

/** Each place's spare raw compute this tick. */
export function spareOf(alloc: Allocation): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [key, use] of Object.entries(alloc.places)) out[Number(key)] = use.capacity - use.used;
  return out;
}

/** The host id that names a place: a cluster's lowest holder, or the site. */
export function hostIdOf(place: Place): number {
  return place.key;
}

// ---- The anchor: your friend's MMO (DESIGN §28.2.2) ----

/** Your friend's MMO, while you still host it. */
export function anchorOf(w: World): Contract | undefined {
  return w.contracts.active.find((c) => c.anchor);
}

/** Players the anchor's compute means: what the story and the UI count. */
export function anchorPlayers(c: Pick<Contract, 'compute'>): number {
  return c.compute / A.computePerPlayer;
}

/** The compute the anchor grows toward: the era's cap × reach, × what Founder's Calls added for good. */
export function anchorCap(w: World, m: Mods): number {
  const S = BALANCE.story.calls;
  const guild = w.story.answers.guild === '0' ? S.guild.hostGrowth : 1;
  const streamer = w.story.answers.streamer === '0' ? S.streamer.growth : 1;
  return m.anchorCap * reachMult(w) * guild * streamer;
}

/**
 * The anchor's pay an hour at full service: its compute at payPerCompute × the era's market rate (compute gets cheaper
 * from the Network era, decision B21), less after matching a poacher.
 */
export function anchorPayPerTick(w: World, compute: number): number {
  const poached = w.story.answers.poacher === '0' ? BALANCE.story.calls.poacher.pay : 1;
  return compute * A.payPerCompute * eraDef(effectiveEra(w)).pay * poached;
}

/** Your friend's MMO as a new company's first client: signed, waiting for a host. */
export function anchorContract(w: World, id: number, title: string): Contract {
  return {
    id, client: title, type: 'game', compute: A.start, payPerTick: anchorPayPerTick(w, A.start), duration: 0,
    remaining: 0, satisfaction: C.startSatisfaction, acceptedAtTick: w.tick, spikeTicks: 0, host: null, anchor: true,
  };
}

// ---- Slots and offers ----

/** Contracts that take a slot: every one but the anchor. */
export function slotsUsed(w: World): number {
  return w.contracts.active.filter((c) => !c.anchor).length;
}

/** Renewals on the board (DESIGN §28.2.3), in the order they were posted. */
export function renewals(w: World): Offer[] {
  return w.contracts.offers.filter((o) => o.renewal);
}
