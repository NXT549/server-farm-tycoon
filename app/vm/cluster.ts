// Clusters in the panels (rebuild steps 8.4, 8.5; V22, DESIGN §28.6): the Cluster card of a selected rack or switch.
// Since V22 a cluster's work is the clients it hosts: the card lists them with what each gets, the cluster's load
// against its capacity, and Host here… for every client with nowhere to run. Pure. Ported from renderClusterCard
// (src/render/inspector.ts).
import { clusterOf, derive, type Contract, type Game } from '../../core/index';
import { overheadOf, portsOf } from '../../core/derived/topology';
import { cableRefund } from '../../core/queries/prices';
import { allocate, contractNeed, placeFits, placeOf, type Allocation } from '../../core/queries/contracts';
import { rawClusterCompute } from '../../core/queries/network';
import type { IconId } from '../icons/index';
import { formatMoney, formatNumber } from '../text/format';
import { BUILD_DEFS } from '../text/labels';
import { clusterColor } from '../view/palette';
import { buttonFor, type ButtonVM, type TextVM } from './buttons';

const PERCENT = 100;

/** How much of its need a client got this hour, in words and a tone. */
export function servedText(f: number): TextVM {
  return f >= 1 ? { text: '● served', tone: 'pos' } : f > 0 ? { text: `● ${Math.floor(f * PERCENT)}% served`, tone: 'warn-text' } : { text: '● not served', tone: 'neg' };
}

/** The clients a place (a cluster's id, or a site's) hosts now, in serving order. */
export function hostedAt(g: Game, alloc: Allocation, key: number): Contract[] {
  const ids = alloc.places[key]?.clients ?? [];
  return ids.flatMap((id) => g.world.contracts.active.find((c) => c.id === id) ?? []);
}

/** What a cluster is working on, in words: who it hosts. */
export function workText(clients: readonly Contract[]): string {
  if (clients.length === 0) return 'Hosts nobody yet: spare compute';
  const anchor = clients.find((c) => c.anchor);
  const others = clients.length - (anchor ? 1 : 0);
  if (anchor) return others ? `Hosts ${anchor.client} and ${others} client${others === 1 ? '' : 's'}` : `Hosts ${anchor.client}`;
  return `Hosts ${others} client${others === 1 ? '' : 's'}`;
}

/** The icon for a cluster's work: your friend's MMO, clients, or nothing yet. */
export function workIcon(clients: readonly Contract[]): IconId {
  return clients.some((c) => c.anchor) ? 'gamepad' : clients.length ? 'briefcase' : 'computer';
}

export interface HostedVM {
  id: number;
  client: string;
  need: string;
  status: TextVM;
}

export interface CableRowVM {
  name: string;
  cut: ButtonVM;
}

export interface ClusterCardVM {
  /** Null while the node has no cluster: a switch with no rack, or no cable yet. */
  cluster: { id: number; color: string; work: string; workIcon: IconId; summary: string; overhead: string | null; lone: boolean } | null;
  /** Who the cluster hosts, its load, and Host here… for unhosted clients that can run on it: only for a holder. */
  hosting: { clients: HostedVM[]; load: string; hostHere: ButtonVM[] } | null;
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
  if (!c) return { cluster: null, hosting: null, cables };
  const alloc = allocate(g, d.mods);
  const clients = hostedAt(g, alloc, c.id);
  const raw = rawClusterCompute(g, c, d.mods);
  const oh = overheadOf(c);
  const racks = c.racks.length;
  const switches = c.switches.length;
  let hosting: ClusterCardVM['hosting'] = null;
  const place = e?.slots ? placeOf(g, id) : null;
  if (place) {
    const use = alloc.places[c.id];
    const unhosted = w.contracts.active.filter((x) => placeOf(g, x.host) === null && placeFits(g, x.type, place));
    hosting = {
      clients: clients.map((x) => ({ id: x.id, client: x.client, need: formatNumber(Math.ceil(contractNeed(w, x))), status: servedText(alloc.fraction[x.id] ?? 0) })),
      load: `${formatNumber(Math.round(use?.used ?? 0))} of ${formatNumber(Math.round(use?.capacity ?? 0))} compute in use`,
      hostHere: unhosted.map((x) => buttonFor(g, { t: 'client.host', contract: x.id, host: id }, `Host ${x.client} here`, `Run ${x.client} on this cluster`, x.anchor ? 'primary' : undefined, 'briefcase')),
    };
  }
  return {
    cluster: {
      id: c.id,
      color: clusterColor(c.id),
      work: workText(clients),
      workIcon: workIcon(clients),
      summary: `${racks} rack${racks === 1 ? '' : 's'}${switches ? ` · ${switches} switch${switches === 1 ? '' : 'es'}` : ''} · ${formatNumber(raw * (1 - oh))} compute`,
      overhead: oh > 0 ? `(−${Math.round(oh * PERCENT)}% over ${c.diameter} hops)` : null,
      lone: racks === 1 && switches === 0 && cables.length === 0,
    },
    hosting,
    cables,
  };
}

/** Ports in use over ports it has, for a switch's tile. */
export function portsText(g: Game, id: number): string {
  const e = g.world.entities[id];
  return `${derive(g).cablesOf.get(id)?.length ?? 0} / ${e ? portsOf(e.kind) : 0}`;
}
