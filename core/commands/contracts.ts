// Command group 4.4 (docs/ARCHITECTURE.md Part 3, Phase 4): accepting offers, cancelling contracts (spec §7), and
// since V22 hosting them (DESIGN §28.2.1): accepting places a client on the place with the most spare compute that
// can run it, a renewal keeps its old host, and the player moves clients between clusters and sites. Ported from
// src/actions.ts: acceptOffer, acceptOfferError, cancelContract, cancelPenalty.
import { BALANCE, type LocationId } from '../../content/index';
import { derive } from '../derived/index';
import { addExp } from '../ops/exp';
import {
  allocate, bestPlace, clampRep, contractNeed, effectivePay, hostIdOf, placeFits, placeOf, placeOverhead, servingOrder, slotsUsed, spareOf,
} from '../queries/contracts';
import type { Contract, Game, Offer, Reason } from '../types/index';
import type { CommandDefs } from './def';

const C = BALANCE.contracts;

/** This group's commands. Ids are the offer's and the contract's own (an accepted offer keeps its id). */
export type ContractsCommand =
  | { t: 'offer.accept'; offer: number }
  | { t: 'contract.cancel'; contract: number }
  /** Host a client on a holder (it is served by the holder's cluster) or a remote site; null unhosts it. */
  | { t: 'client.host'; contract: number; host: number | null }
  /** Host every unhosted client, each where accepting would have put it. */
  | { t: 'client.hostAll' };

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type ContractsReasonCode =
  /** The offer is not on the board (it expired, was refreshed away, or was already taken). */
  | 'offerExpired'
  /** params: clientType. This client type needs a UPS in the room (Fintech). */
  | 'offerNeedsUps'
  /** params: used, slots. Every active-contract slot is taken. */
  | 'contractSlotsFull'
  /** No active contract has that id. */
  | 'noSuchContract'
  /** Your friend's MMO can't be cancelled: it leaves only through a Founder's Call. */
  | 'anchorStays'
  /** The host is neither a rack, a shelf nor a remote site. */
  | 'noSuchHost'
  /** params: clientType. AI training needs a GPU rack in the cluster (no site has one). */
  | 'hostNeedsGpu'
  /** The client already runs there (on that cluster or site). */
  | 'sameHost'
  /** Every client already has a host, or none of the unhosted can go anywhere. */
  | 'nothingToHost';

/** What this group's commands report. */
export type ContractsEvent =
  /**
   * Accepted, Host all or a move put a client somewhere: its host (a holder or site id), or null if nothing can run
   * it; `site` is the location when the host is a remote site.
   */
  { t: 'client.placed'; contract: number; client: string; host: number | null; site: LocationId | null };

/** The location a host id names when it is a remote site, for the Log's words. */
function siteAt(g: Game, host: number | null): LocationId | null {
  const place = placeOf(g, host);
  return place?.kind === 'site' ? place.site.location : null;
}

function hasUps(g: Game): boolean {
  return derive(g).entities.some((e) => e.kind === 'ups');
}

/** The cash a manual cancel costs: the client-cancel penalty, on effective pay (DESIGN §13.4). */
export function cancelPenalty(g: Game, c: Pick<Contract, 'payPerTick' | 'type'>): number {
  return C.cancelPenaltyTicks * effectivePay(c, derive(g).mods, g.world);
}

/** Why the offer can't be accepted, or null (legacy acceptOfferError, same order). */
export function acceptOfferReason(g: Game, offerId: number): Reason | null {
  const w = g.world;
  const offer = w.contracts.offers.find((o) => o.id === offerId);
  if (!offer) return { code: 'offerExpired' };
  if (BALANCE.clientTypes[offer.type].needsUps && !hasUps(g)) return { code: 'offerNeedsUps', clientType: offer.type };
  const slots = derive(g).mods.slots;
  const used = slotsUsed(w);
  if (used >= slots) return { code: 'contractSlotsFull', used, slots };
  return null;
}

/** Why `contract` can't move to `host`, or null. */
export function hostReason(g: Game, contractId: number, host: number | null): Reason | null {
  const c = g.world.contracts.active.find((x) => x.id === contractId);
  if (!c) return { code: 'noSuchContract' };
  if (host === null) return c.host === null ? { code: 'sameHost' } : null;
  const place = placeOf(g, host);
  if (!place) return { code: 'noSuchHost' };
  if (!placeFits(g, c.type, place)) return { code: 'hostNeedsGpu', clientType: c.type };
  const now = placeOf(g, c.host);
  if (now && now.key === place.key) return { code: 'sameHost' };
  return null;
}

/** The host a new client of this offer would get: a renewal's old one if it can still run there, else the best place. */
function hostFor(g: Game, offer: Offer, spare: Record<number, number>): number | null {
  const old = offer.renewal?.host ?? null;
  const oldPlace = placeOf(g, old);
  if (old !== null && oldPlace && placeFits(g, offer.type, oldPlace)) return old;
  const best = bestPlace(g, offer.type, spare);
  return best ? hostIdOf(best) : null;
}

export const CONTRACTS_COMMANDS: CommandDefs<ContractsCommand> = {
  'offer.accept': {
    check: (g, c) => acceptOfferReason(g, c.offer),
    run(g, c, out) {
      const w = g.world;
      const cs = w.contracts;
      const offer = cs.offers.find((o) => o.id === c.offer);
      if (!offer) return; // check refused a missing offer
      const host = hostFor(g, offer, spareOf(allocate(g)));
      cs.offers = cs.offers.filter((o) => o.id !== c.offer);
      const { renewal, ...terms } = offer;
      cs.active.push({ ...terms, remaining: offer.duration, satisfaction: C.startSatisfaction, acceptedAtTick: w.tick, spikeTicks: 0, host });
      addExp(w, 'accepted', 1); // a chore the Sales Desk learns from (DESIGN §28.3)
      if (renewal) {
        addExp(w, 'renewals', 1);
        addExp(w, 'contracts', 1); // a renewal counts toward the clients goal like a completion (§28.2.3)
      }
      out.push({ t: 'client.placed', contract: offer.id, client: offer.client, host, site: siteAt(g, host) });
    },
  },
  'contract.cancel': {
    check(g, c) {
      const contract = g.world.contracts.active.find((x) => x.id === c.contract);
      if (!contract) return { code: 'noSuchContract' };
      return contract.anchor ? { code: 'anchorStays' } : null;
    },
    run(g, c) {
      const w = g.world;
      const contract = w.contracts.active.find((x) => x.id === c.contract);
      if (!contract) return; // check refused a missing contract
      // Penalty on the mods before the cancel, as legacy (cancelPenalty(s, c) on the original state).
      const penalty = cancelPenalty(g, contract);
      w.contracts.active = w.contracts.active.filter((x) => x.id !== c.contract);
      w.cash -= penalty;
      w.reputation = clampRep(w.reputation - C.repManualCancel);
    },
  },
  'client.host': {
    check: (g, c) => hostReason(g, c.contract, c.host),
    run(g, c, out) {
      const contract = g.world.contracts.active.find((x) => x.id === c.contract);
      if (!contract) return; // check refused a missing contract
      contract.host = c.host;
      addExp(g.world, 'moves', 1); // a chore the Scheduler learns from (DESIGN §28.3)
      out.push({ t: 'client.placed', contract: contract.id, client: contract.client, host: c.host, site: siteAt(g, c.host) });
    },
  },
  'client.hostAll': {
    check(g) {
      const spare = spareOf(allocate(g));
      const can = g.world.contracts.active.some((c) => placeOf(g, c.host) === null && bestPlace(g, c.type, spare) !== null);
      return can ? null : { code: 'nothingToHost' };
    },
    run(g, _c, out) {
      const w = g.world;
      const spare = spareOf(allocate(g));
      // In serving order, each takes the place with the most spare compute left after those placed before it.
      for (const c of servingOrder(w.contracts.active)) {
        if (placeOf(g, c.host) !== null) continue;
        const best = bestPlace(g, c.type, spare);
        if (!best) continue;
        c.host = hostIdOf(best);
        spare[best.key] = (spare[best.key] ?? 0) - contractNeed(w, c) / (1 - placeOverhead(c.type, best));
        addExp(w, 'moves', 1);
        out.push({ t: 'client.placed', contract: c.id, client: c.client, host: c.host, site: siteAt(g, c.host) });
      }
    },
  },
};
