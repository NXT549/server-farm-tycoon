// The Derived cache (docs/ARCHITECTURE.md §2.5, rebuild step 2.3): everything that can be recomputed
// from the World, computed once per change instead of once per caller. The sim, the command checks
// and the renderer all read it. Never saved, never hashed.
//
// Contract: whoever mutates the World bumps the matching counter through core/ops/_rev.ts.
//   rev.layout    entities added, removed or moved; servers added or removed; the room resized
//   rev.topology  cables added or removed; nodes added or removed; a rack's task changed
//   rev.mods      era, upgrades, perks, the Course, the location or debug "unlock all" changed
// verifyDerived() recomputes from scratch and compares; the parity tests call it after every step.
import type { Game, Entity, Server, Task, World } from '../types/index';
import { computeMods, type Mods } from './mods';
import { buildTopology, taskKey, type Cluster, type Topology } from './topology';

export interface PlacedServer {
  server: Server;
  rack: Entity;
  slot: number;
}

export interface Layout {
  /** Entities in ascending id. */
  entities: Entity[];
  /** cols × rows, row-major: the entity id on each tile, or 0. */
  byTile: Int32Array;
  /** Racks and shelves, ascending id. */
  holders: Entity[];
  /** Every installed server, by rack id then slot. */
  servers: PlacedServer[];
}

export interface Derived extends Layout, Topology {
  mods: Mods;
}

export function buildLayout(w: World): Layout {
  const entities = Object.values(w.entities);
  const byTile = new Int32Array(w.room.cols * w.room.rows);
  const holders: Entity[] = [];
  const servers: PlacedServer[] = [];
  for (const e of entities) {
    if (e.x >= 0 && e.y >= 0 && e.x < w.room.cols && e.y < w.room.rows) byTile[e.y * w.room.cols + e.x] = e.id;
    if (!e.slots) continue;
    holders.push(e);
    e.slots.forEach((server, slot) => {
      if (server) servers.push({ server, rack: e, slot });
    });
  }
  return { entities, byTile, holders, servers };
}

interface Entry {
  rev: World['rev'];
  layout: Layout;
  topology: Topology;
  mods: Mods;
  derived: Derived;
}

const cache = new WeakMap<World, Entry>();

/** How often each part has been rebuilt: lets tests prove the cache holds. */
export const derivedStats = { layout: 0, topology: 0, mods: 0 };

export function derive(g: Game): Derived {
  const w = g.world;
  let entry = cache.get(w);
  if (entry && entry.rev.layout === w.rev.layout && entry.rev.topology === w.rev.topology && entry.rev.mods === w.rev.mods) return entry.derived;
  const layout = entry && entry.rev.layout === w.rev.layout ? entry.layout : (derivedStats.layout++, buildLayout(w));
  // A node added or removed changes both counters, but a layout change alone can too (a sold rack).
  const topology = entry && entry.rev.topology === w.rev.topology && entry.layout === layout ? entry.topology : (derivedStats.topology++, buildTopology(w));
  const mods = entry && entry.rev.mods === w.rev.mods ? entry.mods : (derivedStats.mods++, computeMods(g));
  entry = { rev: { ...w.rev }, layout, topology, mods, derived: { ...layout, ...topology, mods } };
  cache.set(w, entry);
  return entry.derived;
}

/** The entity on a tile, if any. */
export function entityAt(g: Game, x: number, y: number): Entity | undefined {
  const { cols, rows } = g.world.room;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= cols || y >= rows) return undefined;
  return g.world.entities[derive(g).byTile[y * cols + x] ?? 0];
}

/** The cluster an entity belongs to (a switch with no rack belongs to none). */
export function clusterOf(d: Derived, entityId: number): Cluster | undefined {
  const i = d.clusterOf.get(entityId);
  return i === undefined ? undefined : d.clusters[i];
}

/** The cluster that serves a task; others on the same task idle. */
export function mainClusterFor(d: Derived, task: Task): Cluster | undefined {
  const i = d.taskCluster.get(taskKey(task));
  return i === undefined ? undefined : d.clusters[i];
}

/** Rebuilds everything from scratch and returns the paths that differ from the cache (empty = sound). */
export function verifyDerived(g: Game): string[] {
  const cached = derive(g);
  const fresh: Derived = { ...buildLayout(g.world), ...buildTopology(g.world), mods: computeMods(g) };
  const plain = (d: Derived) =>
    ({
      entities: d.entities.map((e) => e.id),
      byTile: [...d.byTile],
      holders: d.holders.map((e) => e.id),
      servers: d.servers.map((p) => [p.rack.id, p.slot, p.server.id]),
      clusters: d.clusters,
      clusterOf: [...d.clusterOf],
      taskCluster: [...d.taskCluster],
      cablesOf: [...d.cablesOf],
      mods: d.mods,
    }) as Record<string, unknown>;
  const a = plain(cached);
  const b = plain(fresh);
  return Object.keys(a).filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

export type { Cluster, Topology } from './topology';
export type { Mods } from './mods';
