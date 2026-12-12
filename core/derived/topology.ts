// Clusters: racks, shelves and Network Switches joined by cables (decision NW1). They are derived
// from the cables, never stored, so they cannot drift from the room. Ported from src/sim/network.ts;
// members and clusters are ordered by lowest id, so a cluster's id is stable while that holder stays. V22: a
// client is hosted on a holder and served by the holder's cluster (DESIGN §28.2.1). Built once per
// world.rev.topology by core/derived/index.ts.
import { BALANCE, type EntityKind } from '../../content/index';
import type { Entity, World } from '../types/index';

const N = BALANCE.network;

export interface Cluster {
  /** The lowest holder id in it: stable while that rack stays. */
  id: number;
  /** Rack and shelf ids, lowest first. */
  racks: number[];
  /** Network Switch ids, lowest first. */
  switches: number[];
  /** Most hops between two of its nodes (0 for a lone rack). */
  diameter: number;
}

/** Anything that holds servers (racks, shelves) or links them (switches). */
export function isNode(kind: EntityKind): boolean {
  return kind === 'rack' || kind === 'shelf' || kind === 'netSwitch';
}

/** A node that holds servers: it can host clients. */
export function isHolder(kind: EntityKind | undefined): boolean {
  return kind === 'rack' || kind === 'shelf';
}

/** Cable ports on a node (0 for anything that isn't one). */
export function portsOf(kind: EntityKind): number {
  return kind === 'rack' ? N.ports.rack : kind === 'shelf' ? N.ports.shelf : kind === 'netSwitch' ? N.ports.netSwitch : 0;
}

/** Tiles a cable between two entities spans (Chebyshev, like cooling radius). */
export function cableLength(a: Pick<Entity, 'x' | 'y'>, b: Pick<Entity, 'x' | 'y'>): number {
  return Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));
}

/** Share of compute lost to network hops; latency-sensitive work counts it `latencyMult` times. */
export function overheadOf(cluster: Pick<Cluster, 'diameter'>, latencyMult = 1): number {
  const extra = Math.max(0, cluster.diameter - N.freeHops);
  return Math.min(N.maxOverhead, N.perHop * extra * latencyMult);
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

export interface Topology {
  clusters: Cluster[];
  /** Node id → index into clusters (a switch with no rack belongs to none). */
  clusterOf: Map<number, number>;
  /** Node id → its cables' ids, in cable-id order. */
  cablesOf: Map<number, number[]>;
}

/**
 * Every cluster in the room: connected groups of nodes holding at least one rack, lowest id first.
 * Clusters can contain cycles, so the diameter needs a BFS from every member; that is why this runs
 * once per topology change and not once per call.
 */
export function buildTopology(w: World): Topology {
  const adj = new Map<number, number[]>();
  const cablesOf = new Map<number, number[]>();
  for (const e of Object.values(w.entities)) {
    if (!isNode(e.kind)) continue;
    adj.set(e.id, []);
    cablesOf.set(e.id, []);
  }
  for (const c of Object.values(w.cables)) {
    adj.get(c.a)?.push(c.b);
    adj.get(c.b)?.push(c.a);
    cablesOf.get(c.a)?.push(c.id);
    cablesOf.get(c.b)?.push(c.id);
  }
  const seen = new Set<number>();
  const clusters: Cluster[] = [];
  // Object.values of an id-keyed record is ascending, so adj's keys already are.
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const members = [...hops(adj, start).keys()].sort((a, b) => a - b);
    for (const id of members) seen.add(id);
    const racks = members.filter((id) => isHolder(w.entities[id]?.kind));
    const first = racks[0];
    if (first === undefined) continue; // switches with no rack aren't a cluster
    let diameter = 0;
    if (members.length > 1) for (const id of members) for (const d of hops(adj, id).values()) diameter = Math.max(diameter, d);
    clusters.push({ id: first, racks, switches: members.filter((id) => w.entities[id]?.kind === 'netSwitch'), diameter });
  }
  clusters.sort((a, b) => a.id - b.id);

  const clusterOf = new Map<number, number>();
  clusters.forEach((c, i) => {
    for (const id of c.racks) clusterOf.set(id, i);
    for (const id of c.switches) clusterOf.set(id, i);
  });
  return { clusters, clusterOf, cablesOf };
}
