// Who a rack works for (V17 A1, DESIGN §27.6; V22, §28.6): the clients its cluster hosts, your friend's MMO among
// them, or nobody yet. One answer for the room's rack lights, the HQ window's Room view and anything else that
// colours a rack by its tenant. Pure: it reads the Game.
import { clusterOf, derive, type Entity, type Game } from '../../core/index';
import { placeOf } from '../../core/queries/contracts';

/** idle: holds no server. spare: servers, but its cluster hosts nobody. clients: its cluster hosts someone. */
export type TenantKind = 'idle' | 'spare' | 'clients';

export interface Tenant {
  kind: TenantKind;
  /** Its cluster hosts your friend's MMO, the anchor client. */
  anchor: boolean;
}

const IDLE: Tenant = { kind: 'idle', anchor: false };
const SPARE: Tenant = { kind: 'spare', anchor: false };

/** Every rack's tenant, worked out once: the clusters (by id) that host clients, and whether the MMO is among them. */
export function tenants(g: Game): (e: Entity) => Tenant {
  const hosts = new Map<number, boolean>();
  for (const c of g.world.contracts.active) {
    const place = placeOf(g, c.host);
    if (place?.kind === 'cluster') hosts.set(place.key, (hosts.get(place.key) ?? false) || c.anchor === true);
  }
  const d = derive(g);
  return (e) => {
    if (!e.slots?.some((s) => s !== null)) return IDLE;
    const key = clusterOf(d, e.id)?.id;
    const anchor = key === undefined ? undefined : hosts.get(key);
    return anchor === undefined ? SPARE : { kind: 'clients', anchor };
  };
}

/** What a rack or shelf works on; idle while it holds no server, and for anything that holds none. */
export function tenantOf(g: Game, e: Entity): Tenant {
  return tenants(g)(e);
}
