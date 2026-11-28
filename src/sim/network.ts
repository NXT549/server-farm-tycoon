// v0.9 clusters (DESIGN §23.1, decision NW1): racks and Network Switches joined by under-floor
// cables. Clusters are derived from the cables every time (never stored), so they can't drift out of
// sync with the room. Pure.
import { BALANCE } from '../balance';
import { findEntity, type Cable, type Entity, type EntityKind, type GameState, type Task } from '../state';
import { rackCompute } from './contracts';
import { formatMoney } from '../format';
import { mods, type Mods } from './modifiers';
import { techReady } from './progression';

const N = BALANCE.network;

export interface Cluster {
  /** The lowest rack id in it: stable while that rack stays. */
  id: number;
  /** Rack ids, lowest first. */
  racks: number[];
  /** Network Switch ids, lowest first. */
  switches: number[];
  /** Most hops between two of its nodes (0 for a lone rack). */
  diameter: number;
}

/** Anything that holds servers (racks, v2.0 shelves) or links them (switches). */
export function isNode(kind: EntityKind): boolean {
  return kind === 'rack' || kind === 'shelf' || kind === 'netSwitch';
}

/** A node that holds servers: it can work on a task (DESIGN §25.4). */
export function isHolder(kind: EntityKind | undefined): boolean {
  return kind === 'rack' || kind === 'shelf';
}

/** Cable ports on a node (0 for anything that isn't one). */
export function portsOf(kind: EntityKind): number {
  return kind === 'rack' ? N.ports.rack : kind === 'shelf' ? N.ports.shelf : kind === 'netSwitch' ? N.ports.netSwitch : 0;
}

export function cablesOf(s: GameState, id: number): Cable[] {
  return s.cables.filter((c) => c.a === id || c.b === id);
}

/** Tiles a cable between two entities spans (Chebyshev, like cooling radius). */
export function cableLength(a: Pick<Entity, 'x' | 'y'>, b: Pick<Entity, 'x' | 'y'>): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** What a cable of `length` tiles costs (Bulk Purchasing applies, like any purchase). */
export function cableCost(s: GameState, length: number, m: Mods = mods(s)): number {
  return Math.round((N.cable.base + N.cable.perTile * length) * m.priceMult);
}

export function cableRefund(s: GameState, cable: Cable): number {
  const a = findEntity(s, cable.a);
  const b = findEntity(s, cable.b);
  if (!a || !b) return 0;
  return Math.round(cableCost(s, cableLength(a, b)) * BALANCE.sellRefund);
}

function neighbours(s: GameState): Map<number, number[]> {
  const adj = new Map<number, number[]>();
  for (const e of s.entities) if (isNode(e.kind)) adj.set(e.id, []);
  for (const c of s.cables) {
    adj.get(c.a)?.push(c.b);
    adj.get(c.b)?.push(c.a);
  }
  return adj;
}

/** Hop distances from `from` to every node it reaches. */
function hops(adj: Map<number, number[]>, from: number): Map<number, number> {
  const dist = new Map<number, number>([[from, 0]]);
  const queue = [from];
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i] ?? from;
    const d = dist.get(at) ?? 0;
    for (const next of adj.get(at) ?? []) {
      if (dist.has(next)) continue;
      dist.set(next, d + 1);
      queue.push(next);
    }
  }
  return dist;
}

/** Every cluster in the room: connected groups of nodes holding at least one rack, lowest id first. */
export function clusters(s: GameState): Cluster[] {
  const adj = neighbours(s);
  const kinds = new Map(s.entities.map((e) => [e.id, e.kind]));
  const seen = new Set<number>();
  const out: Cluster[] = [];
  const ids = [...adj.keys()].sort((a, b) => a - b);
  for (const start of ids) {
    if (seen.has(start)) continue;
    const members = [...hops(adj, start).keys()].sort((a, b) => a - b);
    for (const id of members) seen.add(id);
    const racks = members.filter((id) => isHolder(kinds.get(id)));
    const first = racks[0];
    if (first === undefined) continue; // switches with no rack aren't a cluster
    let diameter = 0;
    if (members.length > 1) for (const id of members) for (const d of hops(adj, id).values()) diameter = Math.max(diameter, d);
    out.push({ id: first, racks, switches: members.filter((id) => kinds.get(id) === 'netSwitch'), diameter });
  }
  return out.sort((a, b) => a.id - b.id);
}

/** The cluster an entity belongs to (a switch with no rack belongs to none). */
export function clusterOf(s: GameState, entityId: number, all: Cluster[] = clusters(s)): Cluster | undefined {
  return all.find((c) => c.racks.includes(entityId) || c.switches.includes(entityId));
}

/** Share of compute lost to network hops; latency-sensitive work counts it `latencyMult` times. */
export function overheadOf(cluster: Pick<Cluster, 'diameter'>, latencyMult = 1): number {
  const extra = Math.max(0, cluster.diameter - N.freeHops);
  return Math.min(N.maxOverhead, N.perHop * extra * latencyMult);
}

/** Online compute of the cluster's racks before overhead. */
export function rawClusterCompute(s: GameState, cluster: Cluster, m: Mods = mods(s)): number {
  let total = 0;
  for (const id of cluster.racks) {
    const rack = findEntity(s, id);
    if (rack) total += rackCompute(s, rack, m);
  }
  return total;
}

export function clusterCompute(s: GameState, cluster: Cluster, m: Mods = mods(s), latencyMult = 1): number {
  return rawClusterCompute(s, cluster, m) * (1 - overheadOf(cluster, latencyMult));
}

/** A cluster's task: its lowest rack's (actions keep every rack in a cluster on the same one). */
export function clusterTask(s: GameState, cluster: Cluster): Task | null {
  return findEntity(s, cluster.id)?.task ?? null;
}

export function sameTask(a: Task | null | undefined, b: Task | null | undefined): boolean {
  return (a ?? null) === null ? (b ?? null) === null : !!b && a?.kind === b.kind && a.id === b.id;
}

/**
 * The cluster that serves a task: the one with the most racks working on it, lowest id on a tie.
 * Others on the same task idle ("not linked to the main cluster", DESIGN §23.1).
 */
export function mainClusterFor(s: GameState, task: Task, all: Cluster[] = clusters(s)): Cluster | undefined {
  let best: Cluster | undefined;
  for (const c of all) {
    if (!sameTask(clusterTask(s, c), task)) continue;
    if (!best || c.racks.length > best.racks.length) best = c;
  }
  return best;
}

/** Why a cable can't run from `aId` to `bId`, or null. Read-only; drives the cable tool's ghost. */
export function linkError(s: GameState, aId: number, bId: number): string | null {
  const a = findEntity(s, aId);
  const b = findEntity(s, bId);
  if (!techReady(s, 'cables')) return 'Network cables come with the Garage';
  if (!a || !b || !isNode(a.kind) || !isNode(b.kind)) return 'Cables connect racks and Network Switches';
  if (aId === bId) return 'Pick a second rack or switch';
  if (s.cables.some((c) => (c.a === aId && c.b === bId) || (c.a === bId && c.b === aId))) return 'Already linked';
  const length = cableLength(a, b);
  if (length > N.cable.maxTiles) return `Too far: cables reach ${N.cable.maxTiles} tiles`;
  if (cablesOf(s, aId).length >= portsOf(a.kind)) return `No free port (${portsOf(a.kind)} max${a.kind === 'rack' ? ': use a Network Switch' : ''})`;
  if (cablesOf(s, bId).length >= portsOf(b.kind)) return `No free port (${portsOf(b.kind)} max${b.kind === 'rack' ? ': use a Network Switch' : ''})`;
  const cost = cableCost(s, length);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  return null;
}

// Draft helpers shared by the actions and the story (moved from actions.ts so the sim never imports it).

/** Puts every rack of `cluster` on `task` (null = contracts); racks that change reboot like a job change. */
export function assignCluster(d: GameState, cluster: Cluster, task: Task | null): void {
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

/** Every rack working on `task` goes back to contracts (its project shipped or was dropped). */
export function releaseRacks(d: GameState, task: Task): void {
  for (const c of clusters(d)) if (sameTask(clusterTask(d, c), task)) assignCluster(d, c, null);
}
