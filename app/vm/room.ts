// The room at a glance (M110, V23): what the Server Room's side column shows while nothing is selected and nothing
// is in hand. A row for each of HQ's clusters: its colour, who it hosts, its racks and servers, its load against
// its capacity this hour and how its worst-served client does. Then what needs a hand: failed servers, worn racks
// and racks over the heat's warn line, each a list of racks the column steps through. Pure.
import { BALANCE } from '../../content/index';
import { derive, type Game } from '../../core/index';
import { allocate } from '../../core/queries/contracts';
import { failedServers, wornRacks } from '../../core/queries/servers';
import type { IconId } from '../icons/index';
import { formatNumber } from '../text/format';
import { clusterColor } from '../view/palette';
import type { TextVM } from './buttons';
import { hostedAt, servedText, workIcon, workText } from './cluster';

const PERCENT = 100;

export interface RoomClusterVM {
  /** The cluster's id (its lowest holder's). */
  id: number;
  /** What a click selects: the cluster's lowest holder. */
  rack: number;
  color: string;
  icon: IconId;
  work: string;
  /** Its holders and servers, in words. */
  kit: string;
  /** Its load against its capacity this hour; bad while a client it hosts is short. */
  load: { pct: number; text: string; tone: '' | 'bad' };
  /** How its worst-served client does; null while it hosts nobody. */
  status: TextVM | null;
}

export type TroubleId = 'failed' | 'worn' | 'hot';

export interface RoomTroubleVM {
  id: TroubleId;
  icon: IconId;
  text: string;
  /** The holders to step through, the worst first. */
  racks: number[];
}

export interface RoomVM {
  /** The room's size and how much stands in it. */
  lead: string;
  clusters: RoomClusterVM[];
  trouble: RoomTroubleVM[];
}

const plural = (n: number, one: string, many: string): string => `${formatNumber(n)} ${n === 1 ? one : many}`;

export function roomVM(g: Game): RoomVM {
  const w = g.world;
  const d = derive(g);
  const alloc = allocate(g, d.mods);
  const holders = d.holders;
  const clusters = d.clusters.filter((c) => c.racks.length > 0);
  const size = `${w.room.cols}×${w.room.rows} room`;
  const lead = holders.length === 0 ? `An empty ${size}.` : `${size} · ${plural(holders.length, holders.every((e) => e.kind === 'shelf') ? 'shelf' : 'rack', holders.every((e) => e.kind === 'shelf') ? 'shelves' : 'racks')} in ${plural(clusters.length, 'cluster', 'clusters')}`;

  const rows = clusters.flatMap((c): RoomClusterVM[] => {
    const first = c.racks[0];
    if (first === undefined) return [];
    const kinds = c.racks.map((id) => w.entities[id]);
    const shelves = kinds.every((e) => e?.kind === 'shelf');
    const servers = kinds.reduce((n, e) => n + (e?.slots ?? []).filter((s) => s !== null).length, 0);
    const clients = hostedAt(g, alloc, c.id);
    const use = alloc.places[c.id];
    const capacity = use?.capacity ?? 0;
    const used = use?.used ?? 0;
    const worst = clients.reduce((f, x) => Math.min(f, alloc.fraction[x.id] ?? 0), 1);
    return [{
      id: c.id,
      rack: first,
      color: clusterColor(c.id),
      icon: workIcon(clients),
      work: workText(clients),
      kit: `${plural(c.racks.length, shelves ? 'shelf' : 'rack', shelves ? 'shelves' : 'racks')} · ${plural(servers, 'server', 'servers')}`,
      load: {
        pct: capacity > 0 ? (used / capacity) * PERCENT : 0,
        text: `${formatNumber(Math.round(used))} / ${formatNumber(Math.round(capacity))}`,
        tone: clients.length && worst < 1 ? 'bad' : '',
      },
      status: clients.length ? servedText(worst) : null,
    }];
  });

  const trouble: RoomTroubleVM[] = [];
  const failed = failedServers(g);
  const failedRacks = [...new Set(failed.map((f) => f.rackId))];
  if (failed.length) trouble.push({ id: 'failed', icon: 'wrench', text: `${plural(failed.length, 'server', 'servers')} failed`, racks: failedRacks });
  const worn = wornRacks(g);
  if (worn.length) trouble.push({ id: 'worn', icon: 'toolbox', text: `${plural(worn.length, 'rack', 'racks')} worn out`, racks: worn.map((e) => e.id) });
  const tempOf = (e: { x: number; y: number }): number => w.room.temps[e.y * w.room.cols + e.x] ?? BALANCE.heat.ambient;
  const hot = holders.filter((e) => (e.slots ?? []).some((s) => s !== null) && tempOf(e) > BALANCE.heat.warn).sort((a, b) => tempOf(b) - tempOf(a) || a.id - b.id);
  if (hot.length) trouble.push({ id: 'hot', icon: 'thermo', text: `${plural(hot.length, 'rack', 'racks')} over ${BALANCE.heat.warn}°C`, racks: hot.map((e) => e.id) });

  return { lead, clusters: rows, trouble };
}

/** The holder after `last` in `racks`, else the first: a button that steps through a list, a click at a time. */
export function nextRack(racks: readonly number[], last: number | undefined): number | undefined {
  const i = last === undefined ? -1 : racks.indexOf(last);
  return racks[(i + 1) % racks.length];
}
