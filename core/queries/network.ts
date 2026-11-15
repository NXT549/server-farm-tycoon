// What a cluster can do: its racks' online compute, less the share lost to network hops (decision
// NW1). Ported from src/sim/network.ts; the clusters themselves come from Derived.
import type { Mods } from '../derived/mods';
import { overheadOf, type Cluster } from '../derived/topology';
import type { Game } from '../types/index';
import { rackCompute } from './contracts';

/** Online compute of the cluster's racks before overhead. */
export function rawClusterCompute(g: Game, cluster: Pick<Cluster, 'racks'>, m: Mods): number {
  let total = 0;
  for (const id of cluster.racks) {
    const rack = g.world.entities[id];
    if (rack) total += rackCompute(rack, m);
  }
  return total;
}

/** Latency-sensitive work (some game genres) counts the hop overhead `latencyMult` times. */
export function clusterCompute(g: Game, cluster: Cluster, m: Mods, latencyMult = 1): number {
  return rawClusterCompute(g, cluster, m) * (1 - overheadOf(cluster, latencyMult));
}
