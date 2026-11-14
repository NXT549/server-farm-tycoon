// Rebuild steps 3.3–3.4 (docs/ARCHITECTURE.md): contracts and DDoS. The ported code pays, cancels,
// completes, refreshes the board and runs attacks exactly as the legacy steps do, draw for draw.
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { verifyDerived } from '../../core/derived/index';
import { allocate, contractNeed, onlineCompute, roleCompute } from '../../core/queries/contracts';
import { ddosFactor, ddosLeak, defenceOf, publicCompute } from '../../core/queries/ddos';
import { stepContracts } from '../../core/systems/contracts';
import { noteDdos, stepDdosSchedule, stepDdosTimer } from '../../core/systems/ddos';
import { BALANCE } from '../../src/balance';
import * as legacy from '../../src/sim/contracts';
import * as legacyDdos from '../../src/sim/ddos';
import type { GameState, SimEvent } from '../../src/state';
import { botDays, coreCtx, legacyCtx, renamed, stressed, withoutDropped, type ToastMap } from './helpers';

const BOT_TIMEOUT_MS = 240_000;
const C = BALANCE.contracts;
const D = BALANCE.ddos;

const CONTRACT_TOASTS: ToastMap = [
  ['is unhappy', 'contract.unhappy'],
  ['cancelled:', 'contract.cancelled'],
  ['contract complete', 'contract.completed'],
];
const DDOS_TOASTS: ToastMap = [
  ['Threat intel', 'ddos.warned'],
  ['DDoS attack repelled', 'ddos.ended:repelled'],
  ['it hit nothing', 'ddos.ended:missed'],
  ['At its worst', 'ddos.ended:leaked'],
  ['underway', 'ddos.started'],
  ['DDoS attack!', 'ddos.started'],
];

/** Contracts on the edge: about to turn unhappy, about to cancel, about to complete; and the board due. */
function squeezed(s: GameState): GameState {
  const d = structuredClone(s);
  for (const c of d.contracts) {
    if (c.id % 3 === 0) c.satisfaction = C.unhappyAt + 0.01;
    else if (c.id % 3 === 1) c.satisfaction = 0.01;
    if (c.id % 2 === 0) c.remaining = 1;
    if (c.id % 5 === 0) c.spikeTicks = 2;
  }
  d.offersRefreshAt = d.tick + 1;
  return d;
}

const incomes = (events: SimEvent[]) => events.flatMap((e) => (e.type === 'income' ? [[e.rackId, e.amount]] : []));

describe('contracts parity with stepContracts', () => {
  it(
    'matches on every day of three bot runs, as played, starved and squeezed',
    () => {
      const days = [...botDays(1, { days: 220 }), ...botDays(6, { days: 300, location: 'metro' }), ...botDays(2, { days: 120, location: 'nordic' })];
      const seen: Record<string, number> = {};
      let cases = 0;
      for (const day of days) {
        const [played, tripped, packed] = stressed(day);
        if (!played || !tripped || !packed) throw new Error('stressed');
        for (const s of [played, tripped, packed, squeezed(played), squeezed(tripped)]) {
          const at = `seed ${s.seed} tick ${s.tick} case ${cases}`;
          const g = fromLegacy(s);
          expect(onlineCompute(g), at).toBe(legacy.onlineCompute(s));
          expect(roleCompute(g, 'live'), at).toBe(legacy.roleCompute(s, 'live'));
          expect(allocate(g), at).toEqual(legacy.allocate(s));
          for (const c of s.contracts) expect(contractNeed(c, s.tick)).toBe(legacy.contractNeed(c, s.tick));

          const d = structuredClone(s);
          const lctx = legacyCtx(d);
          legacy.stepContracts(d, lctx);
          const ctx = coreCtx(g);
          stepContracts(g, ctx);
          expect(toLegacy(g), at).toEqual(withoutDropped(d));
          expect([ctx.allServed, ctx.hadContracts], at).toEqual([lctx.allServed, lctx.hadContracts]);
          const events = ctx.events.map((e) => e.t);
          expect(events, at).toEqual(renamed(lctx.events, CONTRACT_TOASTS, { income: 'income' }));
          expect(ctx.events.flatMap((e) => (e.t === 'income' ? [[e.rack, e.amount]] : [])), at).toEqual(incomes(lctx.events));
          for (const t of events) seen[t] = (seen[t] ?? 0) + 1;
          expect(verifyDerived(g), at).toEqual([]);
          cases += 1;
        }
      }
      expect(cases).toBeGreaterThan(3000);
      for (const t of ['income', 'contract.unhappy', 'contract.cancelled', 'contract.completed']) expect(seen[t] ?? 0, t).toBeGreaterThan(50);
    },
    BOT_TIMEOUT_MS,
  );
});

describe('DDoS parity', () => {
  it(
    'notes, ends, schedules, warns and starts attacks like the legacy steps',
    () => {
      const days = [...botDays(1, { days: 200 }), ...botDays(3, { days: 260, location: 'desert' })];
      const seen: Record<string, number> = {};
      let cases = 0;
      for (const day of days) {
        const elapsed = day.tick + 1;
        // The moments an attack passes through, forced onto each day's room.
        const setups: ((d: GameState) => void)[] = [
          () => undefined,
          (d) => (d.ddos.nextAt = 0),
          (d) => ((d.ddos.nextAt = elapsed + D.warnTicks), (d.ddos.incoming = null)),
          (d) => (d.ddos.incoming = { strength: 40 + (d.tick % 400), startsAt: elapsed }),
          (d) => ((d.ddos.incoming = { strength: 5000, startsAt: elapsed }), (d.ddos.nextAt = elapsed)),
          (d) => (d.ddos.active = { strength: 30, ticksLeft: 1, leaked: false, worst: 0 }),
          (d) => (d.ddos.active = { strength: 9000, ticksLeft: 1, leaked: true, worst: 0.4 }),
          (d) => (d.ddos.active = { strength: 9000, ticksLeft: 1, leaked: true, worst: 0 }),
          (d) => (d.ddos.active = { strength: 9000, ticksLeft: 4, leaked: false, worst: 0 }),
          // Nothing public running: the attack leaks but hits nothing.
          (d) => {
            for (const e of d.entities) for (const sv of e.slots ?? []) if (sv) sv.status = 'tripped';
            d.ddos.active = { strength: 9000, ticksLeft: 1, leaked: false, worst: 0 };
          },
        ];
        for (const setup of setups) {
          const s = structuredClone(day);
          setup(s);
          const at = `seed ${s.seed} tick ${s.tick} case ${cases}`;
          const g = fromLegacy(s);
          expect(publicCompute(g), at).toBe(legacyDdos.publicCompute(s));
          expect(defenceOf(g), at).toBe(legacyDdos.defenceOf(s));
          expect(ddosLeak(g), at).toBe(legacyDdos.ddosLeak(s));
          expect(ddosFactor(g), at).toBe(legacyDdos.ddosFactor(s));

          const d = structuredClone(s);
          const lctx = legacyCtx(d);
          legacyDdos.noteDdos(d, lctx);
          legacyDdos.stepDdosTimer(d, lctx);
          legacyDdos.stepDdosSchedule(d, lctx);
          const ctx = coreCtx(g);
          noteDdos(g, ctx);
          stepDdosTimer(g, ctx);
          stepDdosSchedule(g, ctx);
          expect(toLegacy(g), at).toEqual(withoutDropped(d));
          const events = ctx.events.map((e) => (e.t === 'ddos.ended' ? `${e.t}:${e.outcome}` : e.t));
          expect(events, at).toEqual(renamed(lctx.events, DDOS_TOASTS));
          for (const t of events) seen[t] = (seen[t] ?? 0) + 1;
          // The numbers the feed line will show are the ones the legacy text carried.
          ctx.events.forEach((e, i) => {
            const text = lctx.events[i]?.type === 'toast' ? (lctx.events[i] as { text: string }).text : '';
            if (e.t === 'ddos.warned') expect(text, at).toContain(`attack of ${e.strength} hits in ${e.inTicks}h. Your defence: ${e.defence}`);
            if (e.t === 'ddos.started') expect(text, at).toContain(String(e.strength));
            if (e.t === 'ddos.ended' && e.outcome === 'leaked') expect(text, at).toContain(`${Math.round(e.worst * 100)}%`);
          });
          cases += 1;
        }
      }
      expect(cases).toBeGreaterThan(3000);
      for (const t of ['ddos.warned', 'ddos.started', 'ddos.ended:repelled', 'ddos.ended:missed', 'ddos.ended:leaked']) expect(seen[t] ?? 0, t).toBeGreaterThan(50);
    },
    BOT_TIMEOUT_MS,
  );
});
