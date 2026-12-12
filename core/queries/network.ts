// What a cluster can do: its racks' online compute, less the share lost to network hops (decision
// NW1). Ported from src/sim/network.ts; the clusters themselves come from Derived.
import type { Mods } from '../derived/mods';
import { overheadOf, type Cluster } from '../derived/topology';
import type { Game } from '../types/index';
import { clusterRaw } from './contracts';

/** Online compute of the cluster's racks before overhead. */
export function rawClusterCompute(g: Game, cluster: Pick<Cluster, 'racks'>, m: Mods): number {
  return clusterRaw(g, cluster, m);
}

/** Latency-sensitive clients (game servers) count the hop overhead `latencyMult` times. */
export function clusterCompute(g: Game, cluster: Cluster, m: Mods, latencyMult = 1): number {
  return rawClusterCompute(g, cluster, m) * (1 - overheadOf(cluster, latencyMult));
}
