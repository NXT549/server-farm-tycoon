// Putting clusters on tasks (decision NW1). A rack that changes task reboots like a job change.
// Shared by the cluster command, releases, retiring a game and the Founder's Calls. Ported from
// src/actions.ts (assignCluster, releaseRacks).
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import { sameTask, type Cluster } from '../derived/topology';
import type { Game, Task } from '../types/index';
import { touchTopology } from './_rev';

/** Puts every rack of `cluster` on `task` (null = contracts); its running servers restart. */
export function assignCluster(g: Game, cluster: Pick<Cluster, 'racks'>, task: Task | null): void {
  let changed = false;
  for (const id of cluster.racks) {
    const rack = g.world.entities[id];
    if (!rack?.slots || sameTask(rack.task, task)) continue;
    if (task) rack.task = { ...task };
    else delete rack.task;
    changed = true;
    for (const server of rack.slots) {
      if (server && (server.status === 'online' || server.status === 'restarting')) {
        server.status = 'restarting';
        server.timer = BALANCE.power.restartDelay;
      }
    }
  }
  if (changed) touchTopology(g.world);
}

/** Every cluster working on `task` goes back to contracts (its project shipped or was dropped). */
export function releaseRacks(g: Game, task: Task): void {
  // The cluster list is taken once: reassigning tasks changes no cluster's members.
  for (const c of derive(g).clusters) if (sameTask(g.world.entities[c.id]?.task ?? null, task)) assignCluster(g, c, null);
}
