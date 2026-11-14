// Builders for core tests: a game with racks, servers and other entities placed directly (no commands,
// no cash), like the legacy tests/helpers.ts stateWith. Numbers in tests come from BALANCE.
import type { EntityKind, EraId, ServerKind, ServerStatus } from '../../content/index';
import { createGame, derive, type Entity, type Game, type TickCtx } from '../../core/index';
import { touchLayout, touchMods, touchTopology } from '../../core/ops/_rev';

export type ServerSpec = ServerKind | [ServerKind, ServerStatus] | null;

export interface HolderSpec {
  kind?: 'rack' | 'shelf';
  x: number;
  y: number;
  servers?: ServerSpec[];
}

export interface GameSpec {
  seed?: number;
  era?: EraId;
  cash?: number;
  holders?: HolderSpec[];
  entities?: { kind: Exclude<EntityKind, 'rack' | 'shelf'>; x: number; y: number }[];
}

const RACK_SLOTS = 4;
const SHELF_SLOTS = 3;

export function gameWith(spec: GameSpec = {}): Game {
  const g = createGame(spec.seed ?? 1);
  const w = g.world;
  if (spec.era !== undefined) w.era = spec.era;
  if (spec.cash !== undefined) w.cash = spec.cash;
  for (const h of spec.holders ?? []) {
    const kind = h.kind ?? 'rack';
    const holder: Entity = { id: w.nextId++, kind, x: h.x, y: h.y, slots: new Array<null>(kind === 'rack' ? RACK_SLOTS : SHELF_SLOTS).fill(null) };
    (h.servers ?? []).forEach((s, i) => {
      if (!s || !holder.slots) return;
      const [serverKind, status] = typeof s === 'string' ? [s, 'online' as ServerStatus] : s;
      holder.slots[i] = { id: w.nextId++, kind: serverKind, status, timer: 0, wear: 0 };
    });
    w.entities[holder.id] = holder;
  }
  for (const e of spec.entities ?? []) {
    const id = w.nextId++;
    w.entities[id] = { id, kind: e.kind, x: e.x, y: e.y };
  }
  touchLayout(w);
  touchTopology(w);
  touchMods(w);
  return g;
}

/** A tick context for running one system by itself. */
export function ctxFor(g: Game): TickCtx {
  return { events: [], mods: derive(g).mods, cashAtStart: g.world.cash, earnedAtStart: g.world.lifetimeEarnings, allServed: true, hadContracts: false };
}

/** Server id → status, for every installed server. */
export function statuses(g: Game): Record<number, ServerStatus> {
  return Object.fromEntries(derive(g).servers.map((p) => [p.server.id, p.server.status]));
}
