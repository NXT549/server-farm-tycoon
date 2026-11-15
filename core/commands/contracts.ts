// Command group 4.4 (docs/ARCHITECTURE.md Part 3, Phase 4): accepting offers and cancelling contracts
// (spec §7). Ported from src/actions.ts: acceptOffer, acceptOfferError, cancelContract, cancelPenalty.
// Neither legacy action returned a warning or notice, so this group reports no events.
import { BALANCE } from '../../content/index';
import { derive } from '../derived/index';
import { clampRep, effectivePay } from '../queries/contracts';
import type { Contract, Game, Reason } from '../types/index';
import type { CommandDefs } from './def';

const C = BALANCE.contracts;

/** This group's commands. Ids are the offer's and the contract's own (an accepted offer keeps its id). */
export type ContractsCommand = { t: 'offer.accept'; offer: number } | { t: 'contract.cancel'; contract: number };

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type ContractsReasonCode =
  /** The offer is not on the board (it expired, was refreshed away, or was already taken). */
  | 'offerExpired'
  /** params: clientType. This client type needs a UPS in the room (Fintech). */
  | 'offerNeedsUps'
  /** params: used, slots. Every active-contract slot is taken. */
  | 'contractSlotsFull'
  /** No active contract has that id. */
  | 'noSuchContract';

/** What this group's commands report: nothing (the legacy actions had no warning or notice). */
export type ContractsEvent = never;

function hasUps(g: Game): boolean {
  return derive(g).entities.some((e) => e.kind === 'ups');
}

/** The cash a manual cancel costs: the client-cancel penalty, on effective pay (DESIGN §13.4). */
export function cancelPenalty(g: Game, c: Pick<Contract, 'payPerTick'>): number {
  return C.cancelPenaltyTicks * effectivePay(c, derive(g).mods);
}

/** Why the offer can't be accepted, or null (legacy acceptOfferError, same order). */
export function acceptOfferReason(g: Game, offerId: number): Reason | null {
  const w = g.world;
  const offer = w.contracts.offers.find((o) => o.id === offerId);
  if (!offer) return { code: 'offerExpired' };
  if (BALANCE.clientTypes[offer.type].needsUps && !hasUps(g)) return { code: 'offerNeedsUps', clientType: offer.type };
  const slots = derive(g).mods.slots;
  if (w.contracts.active.length >= slots) return { code: 'contractSlotsFull', used: w.contracts.active.length, slots };
  return null;
}

export const CONTRACTS_COMMANDS: CommandDefs<ContractsCommand> = {
  'offer.accept': {
    check: (g, c) => acceptOfferReason(g, c.offer),
    run(g, c) {
      const cs = g.world.contracts;
      const offer = cs.offers.find((o) => o.id === c.offer);
      if (!offer) return; // check refused a missing offer
      cs.offers = cs.offers.filter((o) => o.id !== c.offer);
      cs.active.push({ ...offer, remaining: offer.duration, satisfaction: C.startSatisfaction, acceptedAtTick: g.world.tick, spikeTicks: 0 });
    },
  },
  'contract.cancel': {
    check: (g, c) => (g.world.contracts.active.some((x) => x.id === c.contract) ? null : { code: 'noSuchContract' }),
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
};
