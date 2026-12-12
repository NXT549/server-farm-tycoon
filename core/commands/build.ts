// Command group 4.1 (docs/ARCHITECTURE.md Part 3, Phase 4): placing and selling entities, expanding the room.
// Ported from src/actions.ts: placeEntity, placementError, sellEntity, sellValue, expandRoom, expandCost,
// expandBlock, expandTierBlocked, canExpand. The read-only halves live in core/queries/build.ts.
import { BALANCE, type EntityKind } from '../../content/index';
import { isHolder, isNode } from '../derived/topology';
import { ambientOf } from '../derived/mods';
import { addExp } from '../ops/exp';
import { syncPower } from '../ops/power';
import { touchLayout, touchTopology } from '../ops/_rev';
import { batteryCapacity } from '../queries/energy';
import { expandBlock, expandCost, expandStep, placementError, sellValue } from '../queries/build';
import { priceOf } from '../queries/prices';
import { clusterOf, derive } from '../derived/index';
import type { Entity } from '../types/index';
import type { CommandDefs } from './def';

/** This group's commands. */
export type BuildCommand =
  /** Build an entity on a free floor tile (spec §4, §5). */
  | { t: 'place'; kind: EntityKind; x: number; y: number }
  /** Sell an entity with everything in it and its cables, for half their current price. */
  | { t: 'sell'; id: number }
  /** Add BALANCE.room.expandCols columns to the room, or what is left under the era's cap (B16). */
  | { t: 'room.expand' };

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type BuildReasonCode =
  /** item: what was asked for. era: the era it needs, or tech: the tech still to learn (the other is null). */
  | 'locked'
  /** Not a whole tile inside the room. */
  | 'outOfRoom'
  /** Something already stands on that tile. */
  | 'occupied'
  /** need: what it costs now. */
  | 'noCash'
  /** No entity with that id. */
  | 'nothingToSell'
  /** era: the first era whose room cap allows the next expansion. */
  | 'roomNeedsEra'
  /** No era's room cap allows the next expansion. */
  | 'roomAtMax';

/** What this group's commands report. */
export type BuildEvent =
  /** A placed entity that draws power (cooling never trips) pushed draw over capacity: servers will trip. */
  | { t: 'place.overloaded'; entity: number; kind: EntityKind }
  /** A sold holder hosted clients and nothing else in its cluster could take them: they wait for a host (V22). */
  | { t: 'clients.unhosted'; count: number };

export const BUILD_COMMANDS: CommandDefs<BuildCommand> = {
  place: {
    check: (g, c) => placementError(g, c.kind, c.x, c.y),
    run(g, c, out) {
      const w = g.world;
      const def = BALANCE.entities[c.kind];
      w.cash -= priceOf(c.kind, derive(g).mods);
      const id = w.nextId++;
      const e: Entity = def.slots > 0 ? { id, kind: c.kind, x: c.x, y: c.y, slots: new Array<null>(def.slots).fill(null) } : { id, kind: c.kind, x: c.x, y: c.y };
      w.entities[id] = e;
      touchLayout(w);
      if (isNode(c.kind)) touchTopology(w);
      if (c.kind === 'battery') addExp(w, 'batteries', 1); // teaches Rooftop Solar (DESIGN §25.2)
      syncPower(g);
      // Cooling never trips, so warn when it pushes draw over capacity (decision P2).
      if (def.watts > 0 && w.power.overloaded) out.push({ t: 'place.overloaded', entity: id, kind: c.kind });
    },
  },
  sell: {
    check: (g, c) => (g.world.entities[c.id] ? null : { code: 'nothingToSell' }),
    run(g, c, out) {
      const w = g.world;
      // Its clients move to the lowest other holder of its cluster, or wait unhosted (DESIGN §28.2.1).
      if (isHolder(w.entities[c.id]?.kind)) {
        const heir = clusterOf(derive(g), c.id)?.racks.find((id) => id !== c.id) ?? null;
        let unhosted = 0;
        for (const contract of w.contracts.active) {
          if (contract.host !== c.id) continue;
          contract.host = heir;
          if (heir === null) unhosted++;
        }
        if (unhosted > 0) out.push({ t: 'clients.unhosted', count: unhosted });
      }
      w.cash += sellValue(g, c.id);
      delete w.entities[c.id];
      for (const cable of Object.values(w.cables)) if (cable.a === c.id || cable.b === c.id) delete w.cables[cable.id];
      touchLayout(w);
      touchTopology(w);
      w.energy.stored = Math.min(w.energy.stored, batteryCapacity(g)); // the sold battery's share is lost (DESIGN §22.2)
      syncPower(g);
    },
  },
  'room.expand': {
    check(g) {
      const block = expandBlock(g);
      if (block) return block;
      const cost = expandCost(g);
      return g.world.cash < cost ? { code: 'noCash', need: cost } : null;
    },
    run(g) {
      const w = g.world;
      const room = w.room;
      const step = expandStep(g);
      w.cash -= expandCost(g);
      const oldCols = room.cols;
      const newCols = oldCols + step;
      // Temps are row-major, so re-lay them out at the new width; new floor starts at the location's air temperature.
      const ambient = ambientOf(w);
      const temps = new Array<number>(newCols * room.rows).fill(ambient);
      for (let y = 0; y < room.rows; y++) {
        for (let x = 0; x < oldCols; x++) temps[y * newCols + x] = room.temps[y * oldCols + x] ?? ambient;
      }
      room.temps = temps;
      room.cols = newCols;
      room.expansions += 1;
      touchLayout(w);
    },
  },
};
