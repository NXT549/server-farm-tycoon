// Shared test helpers. Tests import only the pure core.
import {
  createInitialState,
  type Entity,
  type EntityKind,
  type GameState,
  kitUpTo,
  type Server,
  type ServerKind,
  type ServerStatus,
  type TechId,
  type Tier,
} from '../src/state';

export function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) {
    Object.freeze(o);
    for (const v of Object.values(o as Record<string, unknown>)) deepFreeze(v);
  }
  return o;
}

export interface RackSpec {
  x: number;
  y: number;
  servers?: (ServerKind | [ServerKind, ServerStatus] | null)[];
}

export interface StateSpec {
  seed?: number;
  cash?: number;
  lifetime?: number;
  tier?: Tier;
  /** v2.0 extra tech learned (the tier's kit is always granted). */
  tech?: TechId[];
  racks?: RackSpec[];
  entities?: { kind: Exclude<EntityKind, 'rack'>; x: number; y: number }[];
}

/** Builds a state with racks/servers/entities placed directly (bypassing actions and cash). */
export function stateWith(spec: StateSpec = {}): GameState {
  const s = createInitialState(spec.seed ?? 1);
  if (spec.cash !== undefined) s.cash = spec.cash;
  if (spec.lifetime !== undefined) s.lifetimeEarnings = spec.lifetime;
  if (spec.tier !== undefined) s.tier = spec.tier;
  s.tech = [...new Set([...kitUpTo(s.tier), ...(spec.tech ?? [])])];
  for (const r of spec.racks ?? []) {
    const rack: Entity = { id: s.nextId++, kind: 'rack', x: r.x, y: r.y, slots: [null, null, null, null] };
    (r.servers ?? []).forEach((spec, i) => {
      if (!spec || !rack.slots) return;
      const [kind, status] = typeof spec === 'string' ? [spec, 'online' as ServerStatus] : spec;
      const server: Server = { id: s.nextId++, kind, status, timer: 0, wear: 0 };
      rack.slots[i] = server;
    });
    s.entities.push(rack);
  }
  for (const e of spec.entities ?? []) s.entities.push({ id: s.nextId++, kind: e.kind, x: e.x, y: e.y });
  return s;
}
