// Command group 4.3 (docs/ARCHITECTURE.md Part 3, Phase 4): cables and cluster tasks (decision NW1).
// Ported from src/actions.ts: linkNodes, linkError (sim/network.ts), cutCable, setClusterTask,
// setClusterTaskError. The checks run in the legacy order, so the same reason wins.
import { BALANCE, type EntityKind, type EraId } from '../../content/index';
import { clusterOf, derive, mainClusterFor, type Cluster } from '../derived/index';
import { cableLength, isNode, portsOf, sameTask } from '../derived/topology';
import { touchTopology } from '../ops/_rev';
import { assignCluster } from '../ops/clusters';
import { syncPower } from '../ops/power';
import { cableCost, cableRefund } from '../queries/prices';
import { hasTech, techDef } from '../queries/progression';
import type { Game, Reason, Task } from '../types/index';
import type { CommandDefs } from './def';

export type CablesCommand =
  /** Lay a cable from node `a` to node `b` (racks, shelves, Network Switches). */
  | { t: 'link'; a: number; b: number }
  /** Cut a cable for half its current price back. Both halves keep their task. */
  | { t: 'cut'; cable: number }
  /** Put the whole cluster of `rack` (any holder in it) on a task, or back on contracts (null). */
  | { t: 'cluster.task'; rack: number; task: Task | null };

export type CablesReasonCode =
  /** Cables are an era's kit: "Network cables come with the {era}". */
  | 'cablesLocked'
  /** An end is missing or is not a rack, shelf or switch. */
  | 'notNode'
  /** Both ends are the same node. */
  | 'sameNode'
  | 'alreadyLinked'
  /** Longer than `max` tiles. */
  | 'tooFar'
  /** `node` (a `kind`) has all its `ports` taken. */
  | 'noPort'
  /** `need` is the price. */
  | 'noCash'
  | 'noCable'
  /** The id is not a rack or shelf. */
  | 'noRack'
  /** The cluster is already on that task (or already on contracts). */
  | 'sameTask'
  | 'noProject'
  | 'noGame'
  /** Another cluster (`cluster`, its id) serves that task: link this one to it instead. */
  | 'taskTaken';

/** The legacy actions report nothing beyond the new state. */
export type CablesEvent = never;

const CABLE = BALANCE.network.cable;
const CABLES_TECH = 'cables';

/** Why a cable can't run from `aId` to `bId`, or null. Read-only; drives the cable tool's ghost. */
export function linkReason(g: Game, aId: number, bId: number): Reason | null {
  const w = g.world;
  const a = w.entities[aId];
  const b = w.entities[bId];
  if (!hasTech(w, CABLES_TECH)) return { code: 'cablesLocked', era: techDef(CABLES_TECH).era as EraId };
  if (!a || !b || !isNode(a.kind) || !isNode(b.kind)) return { code: 'notNode' };
  if (aId === bId) return { code: 'sameNode' };
  const d = derive(g);
  const linked = (d.cablesOf.get(aId) ?? []).some((id) => {
    const c = w.cables[id];
    return !!c && ((c.a === aId && c.b === bId) || (c.a === bId && c.b === aId));
  });
  if (linked) return { code: 'alreadyLinked' };
  const length = cableLength(a, b);
  if (length > CABLE.maxTiles) return { code: 'tooFar', max: CABLE.maxTiles };
  const full = (id: number, kind: EntityKind): Reason | null => ((d.cablesOf.get(id) ?? []).length >= portsOf(kind) ? { code: 'noPort', node: id, kind, ports: portsOf(kind) } : null);
  const port = full(aId, a.kind) ?? full(bId, b.kind);
  if (port) return port;
  const cost = cableCost(length, d.mods);
  if (w.cash < cost) return { code: 'noCash', need: cost };
  return null;
}

/** Why a rack's cluster can't take `task`, or null (null task = back to contracts). */
export function clusterTaskReason(g: Game, rackId: number, task: Task | null): Reason | null {
  const w = g.world;
  if (!w.entities[rackId]?.slots) return { code: 'noRack' };
  const d = derive(g);
  const cluster = clusterOf(d, rackId);
  if (!cluster) return { code: 'noRack' };
  if (sameTask(w.entities[cluster.id]?.task ?? null, task)) return { code: 'sameTask' };
  if (task?.kind === 'dev' && !w.studio.projects.some((p) => p.id === task.id)) return { code: 'noProject' };
  if (task?.kind === 'live' && !w.studio.games.some((x) => x.id === task.id)) return { code: 'noGame' };
  if (task) {
    const other = mainClusterFor(d, task);
    if (other && other.id !== cluster.id) return { code: 'taskTaken', cluster: other.id };
  }
  return null;
}

/** A cluster's task: its lowest rack's (commands keep every rack of a cluster on the same one). */
function taskOf(g: Game, cluster: Cluster): Task | null {
  return g.world.entities[cluster.id]?.task ?? null;
}

export const CABLES_COMMANDS: CommandDefs<CablesCommand> = {
  link: {
    check: (g, c) => linkReason(g, c.a, c.b),
    run(g, c) {
      // When the cable joins two clusters, the merged one keeps the task of the one with more racks
      // (ties: the cable's start), so linking a spare rack into a live cluster never stops the game.
      const w = g.world;
      const before = derive(g);
      const ca = clusterOf(before, c.a);
      const cb = clusterOf(before, c.b);
      const winner = !cb || (ca && ca.racks.length >= cb.racks.length) ? ca : cb;
      const task = winner ? taskOf(g, winner) : null;
      const a = w.entities[c.a];
      const b = w.entities[c.b];
      // check() refused a missing end.
      if (!a || !b) return;
      w.cash -= cableCost(cableLength(a, b), before.mods);
      const id = w.nextId++;
      w.cables[id] = { id, a: c.a, b: c.b };
      touchTopology(w);
      const merged = clusterOf(derive(g), c.a);
      if (merged && winner) assignCluster(g, merged, task);
      syncPower(g);
    },
  },
  cut: {
    check: (g, c) => (g.world.cables[c.cable] ? null : { code: 'noCable' }),
    run(g, c) {
      const w = g.world;
      const cable = w.cables[c.cable];
      if (!cable) return;
      w.cash += cableRefund(w, cable, derive(g).mods);
      delete w.cables[c.cable];
      touchTopology(w);
      // Legacy cutCable does not sync power: nothing on the power picture changes.
    },
  },
  'cluster.task': {
    check: (g, c) => clusterTaskReason(g, c.rack, c.task),
    run(g, c) {
      const cluster = clusterOf(derive(g), c.rack);
      if (cluster) assignCluster(g, cluster, c.task);
      syncPower(g);
    },
  },
};
