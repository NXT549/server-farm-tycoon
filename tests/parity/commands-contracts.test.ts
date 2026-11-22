// Rebuild step 4.4 (docs/ARCHITECTURE.md Part 3, Phase 4): offer.accept and contract.cancel against the
// legacy acceptOffer and cancelContract, on every logged call of the golden games and on many sampled
// states with every id, valid and not. Refusals carry what the legacy text needs: textOf renders each
// code back into the legacy English and must match it exactly.
import { reasonText as appReasonText } from '../../app/text/en';
import { describe, expect, it } from 'vitest';
import { fromLegacy } from '../../app/persist/legacy/adapter';
import { cancelPenalty as coreCancelPenalty } from '../../core/commands/contracts';
import type { Command, Reason } from '../../core/index';
import { acceptOffer, cancelContract, cancelPenalty, type ActionResult } from '../../src/actions';
import { BALANCE } from '../../src/balance';
import { CLIENT_LABEL } from '../../src/entities';
import { contractSlots } from '../../src/sim/contracts';
import { hasUps, type ClientType, type GameState } from '../../src/state';
import { GOLDEN, checkCommand, reasonOf, replayGolden, sampleDays } from './commands';

const TIMEOUT_MS = 600_000;
const C = BALANCE.contracts;
const NAMES = new Set(['acceptOffer', 'cancelContract']);

/** The legacy English for one of this group's reasons (and the status guard's). */
function textOf(r: Reason): string {
  switch (r.code) {
    case 'companyBankrupt':
      return 'Game over';
    case 'companySold':
      return 'The company has been sold';
    case 'offerExpired':
      return 'That offer has expired';
    case 'offerNeedsUps':
      return `${CLIENT_LABEL[r.clientType as ClientType]} clients need a UPS in your room`;
    case 'contractSlotsFull':
      return `No free contract slots (${String(r.used)} / ${String(r.slots)})`;
    case 'noSuchContract':
      return 'No such contract';
    default:
      throw new Error(`not a contracts reason: ${r.code}`);
  }
}

/** The legacy action and the core command for the same call. */
function caseOf(name: string, args: unknown[]): { legacy: (s: GameState) => ActionResult; command: Command } {
  const id = args[0] as number;
  if (name === 'acceptOffer') return { legacy: (s) => acceptOffer(s, id), command: { t: 'offer.accept', offer: id } };
  if (name === 'cancelContract') return { legacy: (s) => cancelContract(s, id), command: { t: 'contract.cancel', contract: id } };
  throw new Error(`not a contracts action: ${name}`);
}

/** Reason codes seen while refusing, and how many times. */
type Seen = Map<string, number>;

/** Runs one call through both and holds the core to the legacy outcome, text included. */
function run(s: GameState, name: string, args: unknown[], at: string, seen: Seen): void {
  const { legacy, command } = caseOf(name, args);
  const result = legacy(s);
  const { result: core } = checkCommand(s, result, command, at);
  if (result.ok) {
    // Neither legacy action returns a warning or notice, so the core reports no events.
    expect(result.warning, at).toBeUndefined();
    expect(result.notice, at).toBeUndefined();
    expect(core.ok && core.events, at).toEqual([]);
    seen.set('ok', (seen.get('ok') ?? 0) + 1);
  } else {
    const reason = reasonOf(core);
    expect(textOf(reason), at).toBe(result.reason);
    expect(appReasonText(reason, command.t), `${at}: app text`).toBe(result.reason);
    seen.set(reason.code, (seen.get(reason.code) ?? 0) + 1);
  }
}

/** Every offer id and contract id of the state, plus ids that are neither. */
function idsOf(s: GameState): { offers: number[]; contracts: number[] } {
  const offerIds = s.offers.map((o) => o.id);
  const contractIds = s.contracts.map((c) => c.id);
  const wrong = [-1, 0, s.nextId, s.nextId + 1, 0.5];
  return { offers: [...offerIds, ...contractIds, ...wrong], contracts: [...contractIds, ...offerIds, ...wrong] };
}

function runAll(s: GameState, at: string, seen: Seen): void {
  const ids = idsOf(s);
  for (const id of ids.offers) run(s, 'acceptOffer', [id], `${at} accept ${id}`, seen);
  for (const id of ids.contracts) run(s, 'cancelContract', [id], `${at} cancel ${id}`, seen);
}

/** Every offer turned Fintech: refused without a UPS, accepted with one. */
function allFintech(s: GameState): GameState {
  const d = structuredClone(s);
  for (const o of d.offers) o.type = 'fintech';
  return d;
}

/** Every contract slot taken by a filler contract (ids from nextId). */
function slotsFull(s: GameState): GameState {
  const d = structuredClone(s);
  const slots = contractSlots(d);
  while (d.contracts.length < slots) {
    const id = d.nextId++;
    d.contracts.push({ id, client: `Filler ${id}`, type: 'web', compute: 1, payPerTick: 1, duration: 10, remaining: 10, satisfaction: C.startSatisfaction, acceptedAtTick: d.tick, spikeTicks: 0 });
  }
  return d;
}

/** Reputation just above the floor, so a manual cancel clamps. */
function nearFloor(s: GameState): GameState {
  const d = structuredClone(s);
  d.reputation = C.repMin + 1;
  return d;
}

function bankrupt(s: GameState): GameState {
  const d = structuredClone(s);
  d.flags.gameOver = true;
  return d;
}

function sold(s: GameState): GameState {
  const d = structuredClone(s);
  d.flags.betweenRuns = true;
  return d;
}

describe('contracts commands: golden replay', () => {
  for (const [key, sc] of Object.entries(GOLDEN)) {
    it(
      `${key}: every logged acceptOffer and cancelContract`,
      () => {
        let calls = 0;
        replayGolden(
          sc,
          (name, args, before, result) => {
            calls += 1;
            const { command } = caseOf(name, args);
            const at = `${key} #${calls} ${name}(${args.join(', ')})`;
            const { result: core } = checkCommand(before, result, command, at);
            if (!result.ok) {
              expect(textOf(reasonOf(core)), at).toBe(result.reason);
              expect(appReasonText(reasonOf(core), command.t), `${at}: app text`).toBe(result.reason);
            }
            else expect(core.ok && core.events, at).toEqual([]);
          },
          NAMES,
        );
        // The bot accepts offers in every game that plays.
        if (sc.kind === 'bot') expect(calls).toBeGreaterThan(0);
      },
      TIMEOUT_MS,
    );
  }
});

describe('contracts commands: sampled states', () => {
  it(
    'every offer and contract id, valid and not, on bot days and on states built to hit every refusal',
    () => {
      const seen: Seen = new Map();
      const days = sampleDays(2);
      days.forEach((s, i) => {
        runAll(s, `day ${i}`, seen);
        if (i % 5 !== 0) return;
        runAll(allFintech(s), `day ${i} fintech`, seen);
        runAll(slotsFull(s), `day ${i} full`, seen);
        runAll(allFintech(slotsFull(s)), `day ${i} fintech+full`, seen);
        runAll(nearFloor(s), `day ${i} near floor`, seen);
        runAll(bankrupt(s), `day ${i} bankrupt`, seen);
        runAll(sold(s), `day ${i} sold`, seen);
      });
      for (const code of ['ok', 'companyBankrupt', 'companySold', 'offerExpired', 'offerNeedsUps', 'contractSlotsFull', 'noSuchContract']) {
        expect(seen.get(code) ?? 0, `${code} never reached`).toBeGreaterThan(0);
      }
      // The Fintech refusal with and without a UPS both came up: the UPS branch was really tested.
      expect(days.some((s) => hasUps(s))).toBe(true);
      expect(days.some((s) => !hasUps(s))).toBe(true);
    },
    TIMEOUT_MS,
  );

  it(
    'cancelPenalty equals the legacy one for every contract and offer',
    () => {
      for (const s of sampleDays(2)) {
        const g = fromLegacy(s);
        for (const c of [...s.contracts, ...s.offers]) expect(coreCancelPenalty(g, c)).toBe(cancelPenalty(s, c));
      }
    },
    TIMEOUT_MS,
  );
});
