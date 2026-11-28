// Clusters in the panels (rebuild steps 8.4, 8.5): the Cluster card of a selected rack or switch, and the role
// chips that put a cluster on gigs, a project or a live game. The Studio's "who builds this?" buttons use the same
// rules. Pure. Ported from renderClusterCard (src/render/inspector.ts) and clusterRoleButtons (src/render/studio.ts).
import { check, clusterOf, derive, type Cluster, type Game, type Task } from '../../core/index';
import { overheadOf, portsOf } from '../../core/derived/topology';
import { cableRefund } from '../../core/queries/prices';
import { rawClusterCompute } from '../../core/queries/network';
import type { IconId } from '../icons/index';
import { formatMoney, formatNumber } from '../text/format';
import { BUILD_DEFS } from '../text/labels';
import { clusterColor } from '../view/palette';
import { buttonFor, type ButtonVM, type ChipVM } from './buttons';

const PERCENT = 100;

/** What a cluster is working on, in words: "Side gigs and clients", "Building X", "Hosting X". */
export function workText(g: Game, task: Task | null): string {
  if (task === null) return 'Side gigs and clients';
  const w = g.world;
  const name = task.kind === 'dev' ? w.studio.projects.find((p) => p.id === task.id)?.title : w.studio.games.find((x) => x.id === task.id)?.title;
  return `${task.kind === 'dev' ? 'Building' : 'Hosting'} ${name ?? '?'}`;
}

/** The icon for a cluster's work: gigs, a build, a live game. */
export function workIcon(task: Task | null): IconId {
  return task === null ? 'briefcase' : task.kind === 'dev' ? 'hammer' : 'gamepad';
}

/** The task a cluster is on (its lowest rack's: commands keep every rack of a cluster on the same one). */
export function taskOfCluster(g: Game, cluster: Pick<Cluster, 'id'>): Task | null {
  return g.world.entities[cluster.id]?.task ?? null;
}

/** One chip per thing a cluster can do: gigs, develop each project, host each live game. */
export function roleChips(g: Game, rackId: number): ChipVM[] {
  const w = g.world;
  const options: { task: Task | null; label: string }[] = [
    { task: null, label: 'Gigs' },
    ...w.studio.projects.map((p) => ({ task: { kind: 'dev', id: p.id } as Task, label: `Develop ${p.title}` })),
    ...w.studio.games.map((x) => ({ task: { kind: 'live', id: x.id } as Task, label: `Host ${x.title}` })),
  ];
  return options.map(({ task, label }) => {
    const cmd = { t: 'cluster.task', rack: rackId, task } as const;
    const refused = check(g, cmd);
    const active = refused?.code === 'sameTask';
    const b = buttonFor(g, cmd, label, 'Put the whole cluster on this (its servers reboot)', undefined, workIcon(task));
    return active ? { ...b, title: 'What this cluster does now', off: false, active } : { ...b, active };
  });
}

export interface CableRowVM {
  name: string;
  cut: ButtonVM;
}

export interface ClusterCardVM {
  /** Null while the node has no cluster: a switch with no rack, or no cable yet. */
  cluster: { id: number; color: string; work: string; workIcon: IconId; summary: string; overhead: string | null; lone: boolean } | null;
  /** What the cluster could work on: only for a node that holds servers. */
  roles: ChipVM[] | null;
  cables: CableRowVM[];
}

export function clusterCardVM(g: Game, id: number): ClusterCardVM {
  const w = g.world;
  const d = derive(g);
  const e = w.entities[id];
  const cables: CableRowVM[] = (d.cablesOf.get(id) ?? []).flatMap((cableId) => {
    const cb = w.cables[cableId];
    if (!cb) return [];
    const other = w.entities[cb.a === id ? cb.b : cb.a];
    const name = other ? `${BUILD_DEFS[other.kind].label} (${other.x}, ${other.y})` : '?';
    return [{ name, cut: buttonFor(g, { t: 'cut', cable: cableId }, 'Cut', `Cut this cable: +${formatMoney(cableRefund(w, cb, d.mods))}`, 'ghost', 'scissors') }];
  });
  const c = clusterOf(d, id);
  if (!c) return { cluster: null, roles: null, cables };
  const raw = rawClusterCompute(g, c, d.mods);
  const oh = overheadOf(c);
  const racks = c.racks.length;
  const switches = c.switches.length;
  return {
    cluster: {
      id: c.id,
      color: clusterColor(c.id),
      work: workText(g, taskOfCluster(g, c)),
      workIcon: workIcon(taskOfCluster(g, c)),
      summary: `${racks} rack${racks === 1 ? '' : 's'}${switches ? ` · ${switches} switch${switches === 1 ? '' : 'es'}` : ''} · ${formatNumber(raw * (1 - oh))} compute`,
      overhead: oh > 0 ? `(−${Math.round(oh * PERCENT)}% over ${c.diameter} hops)` : null,
      lone: racks === 1 && switches === 0 && cables.length === 0,
    },
    roles: e?.slots ? roleChips(g, id) : null,
    cables,
  };
}

/** Ports in use over ports it has, for a switch's tile. */
export function portsText(g: Game, id: number): string {
  const e = g.world.entities[id];
  return `${derive(g).cablesOf.get(id)?.length ?? 0} / ${e ? portsOf(e.kind) : 0}`;
}
