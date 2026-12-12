// Contract offers: the guaranteed first one and the generated ones (spec §7, decision C3). Ported from
// src/sim/contracts.ts. Each consumes the main stream in a fixed order: [type] → compute → rate →
// duration → name. Shared by world creation and the board refresh. V22 (DESIGN §28.2.4): an offer's size comes
// from the era more than from reputation, grows with your reach and the Course, and AI training's is bigger.
import { BALANCE, CLIENT_TYPES, type ClientType } from '../../content/index';
import { effectiveEra, type Mods } from '../derived/mods';
import { generateClientName } from '../names';
import { reachMult } from '../queries/sites';
import { rngInt, rngNext, rngRange } from '../rng';
import type { Offer, World } from '../types/index';

const C = BALANCE.contracts;
const CT = BALANCE.clientTypes;
/** Pay is rounded to cents. */
const CENTS = 100;

/** Client types open in the company's era, in catalogue order. */
export function openClientTypes(w: World): ClientType[] {
  const era = effectiveEra(w);
  return CLIENT_TYPES.filter((t) => CT[t].tier <= era);
}

/** Weighted pick of an open type. Draws nothing when only one type is open. */
function pickClientType(w: World): ClientType {
  const open = openClientTypes(w);
  if (open.length <= 1) return open[0] ?? 'web';
  const total = open.reduce((a, t) => a + CT[t].weight, 0);
  let roll = rngNext(w.rng.main) * total;
  for (const t of open) {
    roll -= CT[t].weight;
    if (roll < 0) return t;
  }
  return open[open.length - 1] ?? 'web';
}

export function firstOffer(w: World): Offer {
  const f = C.first;
  return { id: w.nextId++, client: f.client, type: 'web', compute: f.compute, payPerTick: f.payPerTick, duration: f.duration };
}

/** The largest offer of `type` the board can show now (before the draw takes a share of it). */
export function offerCeiling(w: World, m: Mods, type: ClientType): number {
  return m.offerMax * (1 + Math.round(w.reputation) * C.offerPerRep) * reachMult(w) * m.offerMult * CT[type].size;
}

/** A generated offer, sized by the era, reputation, reach, the Course and its type. */
export function generateOffer(w: World, m: Mods): Offer {
  const type = pickClientType(w);
  const max = offerCeiling(w, m, type);
  const raw = rngRange(w.rng.main, C.minComputeFrac * max, max);
  const ceiling = Math.max(C.computeStep, Math.floor(max / C.computeStep) * C.computeStep);
  const compute = Math.min(ceiling, Math.max(C.computeStep, Math.round(raw / C.computeStep) * C.computeStep));
  // A running Sales Desk negotiates every new offer (DESIGN §28.3): offerPayMult.
  const payPerTick = Math.round(compute * rngRange(w.rng.main, C.rateMin, C.rateMax) * CT[type].rate * m.offerPayMult * CENTS) / CENTS;
  const duration = rngInt(w.rng.main, C.durationMin, C.durationMax);
  return { id: w.nextId++, client: generateClientName(w.rng.main, type), type, compute, payPerTick, duration };
}
