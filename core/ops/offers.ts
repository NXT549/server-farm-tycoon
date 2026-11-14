// Contract offers: the guaranteed first one and the generated ones (spec §7, decision C3). Ported from
// src/sim/contracts.ts. Each consumes the main stream in a fixed order: [type] → compute → rate →
// duration → name. Shared by world creation and the board refresh.
import { BALANCE, CLIENT_TYPES, type ClientType } from '../../content/index';
import { effectiveEra, eraDef } from '../derived/mods';
import { generateClientName } from '../names';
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

/** Weighted pick of an open type. Draws nothing when only one type is open, so the Basement's stream is unchanged. */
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

/** A generated offer, its size scaled by reputation and the era's offer scale. */
export function generateOffer(w: World): Offer {
  const type = pickClientType(w);
  const max = (C.maxComputeBase + Math.round(w.reputation) * C.maxComputePerRep) * eraDef(effectiveEra(w)).offerScale;
  const raw = rngRange(w.rng.main, C.minComputeFrac * max, max);
  const ceiling = Math.max(C.computeStep, Math.floor(max / C.computeStep) * C.computeStep);
  const compute = Math.min(ceiling, Math.max(C.computeStep, Math.round(raw / C.computeStep) * C.computeStep));
  const payPerTick = Math.round(compute * rngRange(w.rng.main, C.rateMin, C.rateMax) * CT[type].rate * CENTS) / CENTS;
  const duration = rngInt(w.rng.main, C.durationMin, C.durationMax);
  return { id: w.nextId++, client: generateClientName(w.rng.main, type), type, compute, payPerTick, duration };
}
