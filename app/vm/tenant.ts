// Who a rack works for (V17 A1, DESIGN §27.6): client gigs, a game in development, a live game, or nothing yet,
// and whether that game is your founding MMO. One answer for the room's rack lights, the HQ window's Room view and
// anything else that colours a rack by its tenant. Pure: it reads the Game.
import { clusterOf, derive, type Entity, type Game, type Task } from '../../core/index';

export type TenantKind = 'idle' | 'gigs' | 'dev' | 'live';

export interface Tenant {
  kind: TenantKind;
  /** The project or game id, for dev and live. */
  id: number | null;
  /** Building or hosting the founding MMO (world.company.flagship). */
  flagship: boolean;
}

const IDLE: Tenant = { kind: 'idle', id: null, flagship: false };
const GIGS: Tenant = { kind: 'gigs', id: null, flagship: false };

/** The task a holder's cluster works on (the cluster's lowest rack carries it), else its own. */
function taskOf(g: Game, e: Entity): Task | null {
  const c = clusterOf(derive(g), e.id);
  return (c ? g.world.entities[c.id]?.task : e.task) ?? null;
}

/** What a rack or shelf works on; idle while it holds no server, and for anything that holds none. */
export function tenantOf(g: Game, e: Entity): Tenant {
  if (!e.slots?.some((s) => s !== null)) return IDLE;
  const task = taskOf(g, e);
  if (!task) return GIGS;
  return { kind: task.kind, id: task.id, flagship: task.id === g.world.company.flagship };
}
