// Command group 4.3 (docs/ARCHITECTURE.md Part 3, Phase 4): cables (decision NW1). Ported from src/actions.ts:
// linkNodes, linkError (sim/network.ts), cutCable. The checks run in the legacy order, so the same reason wins.
// V22 retired cluster tasks: clients are hosted on holders, and a cable that joins or splits clusters takes each
// client with its host (DESIGN §28.2.1).
import { BALANCE, type EntityKind, type EraId } from '../../content/index';
import { derive } from '../derived/index';
import { cableLength, isNode, portsOf } from '../derived/topology';
import { touchTopology } from '../ops/_rev';
import { syncPower } from '../ops/power';
import { cableCost, cableRefund } from '../queries/prices';
import { hasTech, techDef } from '../queries/progression';
import type { Game, Reason } from '../types/index';
import type { CommandDefs } from './def';

export type CablesCommand =
  /** Lay a cable from node `a` to node `b` (racks, shelves, Network Switches). */
  | { t: 'link'; a: number; b: number }
  /** Cut a cable for half its current price back. Each client stays with its host's half. */
  | { t: 'cut'; cable: number };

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
  | 'noCable';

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

export const CABLES_COMMANDS: CommandDefs<CablesCommand> = {
  link: {
    check: (g, c) => linkReason(g, c.a, c.b),
    run(g, c) {
      const w = g.world;
      const before = derive(g);
      const a = w.entities[c.a];
      const b = w.entities[c.b];
      // check() refused a missing end.
      if (!a || !b) return;
      w.cash -= cableCost(cableLength(a, b), before.mods);
      const id = w.nextId++;
      w.cables[id] = { id, a: c.a, b: c.b };
      touchTopology(w);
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
};
