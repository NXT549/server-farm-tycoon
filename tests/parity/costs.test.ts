// Rebuild step 3.6 (docs/ARCHITECTURE.md): running costs. The ported step bills electricity, runs
// the batteries and solar, charges the sites and repays the loan exactly as the legacy stepCosts.
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { derive } from '../../core/derived/index';
import { batteryCapacity, solarW, tariffBand } from '../../core/queries/energy';
import { siteCostPerHour } from '../../core/queries/sites';
import { costs } from '../../core/systems/costs';
import { BALANCE } from '../../src/balance';
import { stepCosts } from '../../src/sim/economy';
import * as legacyEnergy from '../../src/sim/energy';
import * as legacySites from '../../src/sim/sites';
import type { GameState } from '../../src/state';
import { botDays, coreCtx, legacyCtx, renamed, withoutDropped, type ToastMap } from './helpers';

// About 115 s alone, but 315–325 s beside the other parity files in a full `npm test` (M80, M81), so the old 300 s
// limit failed a passing test.
const BOT_TIMEOUT_MS = 600_000;
const DAY = BALANCE.time.ticksPerDay;
const E = BALANCE.energy;
const TOASTS: ToastMap = [['Loan repaid', 'loan.repaid']];
const NOON = 12;

/** The same room at the hours and balances that take different branches. */
function variants(day: GameState): { s: GameState; earned: number }[] {
  const start = day.tick - (day.tick % DAY);
  const at = (hour: number, edit?: (d: GameState) => void) => {
    const d = structuredClone(day);
    d.tick = start + hour;
    edit?.(d);
    return d;
  };
  const cap = legacyEnergy.batteryCapacity(day);
  // Calls are answered once (story.ts offers only unanswered ones), so this replaces any answer the bot gave.
  const pledge = (choice: number) => (d: GameState) => (d.story.calls = [...d.story.calls.filter((c) => !c.startsWith('pledge:')), `pledge:${choice}`]);
  const owed = (amount: number) => (d: GameState) => (d.bank.loan = { amount: 1000, owed: amount });
  return [
    { s: day, earned: 0 },
    { s: at(E.peakFrom, (d) => (d.energy.stored = cap)), earned: 0 },
    { s: at(E.peakFrom, (d) => (d.energy.stored = cap / 3)), earned: 0 },
    { s: at(E.nightUntil - 1, (d) => (d.energy.stored = 0)), earned: 0 },
    { s: at(NOON, (d) => (d.energy.stored = cap / 2)), earned: 0 },
    { s: at(NOON, (d) => ((d.power.draw = 0), (d.energy.stored = 0))), earned: 0 },
    { s: at(E.peakFrom + 1, owed(5)), earned: 400 },
    { s: at(E.nightUntil + 2, owed(1e9)), earned: 400 },
    { s: at(NOON, owed(1e9)), earned: 0 },
    { s: at(E.peakFrom, pledge(0)), earned: 0 },
    { s: at(E.peakFrom, pledge(1)), earned: 0 },
  ];
}

describe('running costs parity with stepCosts', () => {
  it(
    'matches on every day of two bot runs at every tariff band, battery level, loan and pledge',
    () => {
      const days = [...botDays(1, { days: 420, loans: true }), ...botDays(2, { days: 300, location: 'desert' })];
      const seen: Record<string, number> = {};
      let cases = 0;
      let batteries = 0;
      let sites = 0;
      let solar = 0;
      for (const day of days) {
        for (const { s, earned } of variants(day)) {
          const at = `seed ${s.seed} tick ${s.tick} case ${cases}`;
          const g = fromLegacy(s);
          const m = derive(g).mods;
          expect(tariffBand(g.world), at).toBe(legacyEnergy.tariffBand(s));
          expect(batteryCapacity(g), at).toBe(legacyEnergy.batteryCapacity(s));
          expect(solarW(g.world, m), at).toBe(legacyEnergy.solarW(s, m));
          for (const site of s.sites) expect(siteCostPerHour(g.world, site, m), at).toBe(legacySites.siteCostPerHour(s, site, m));

          const d = structuredClone(s);
          const lctx = legacyCtx(d);
          lctx.earnedAtStart -= earned;
          stepCosts(d, lctx);
          const ctx = coreCtx(g);
          ctx.earnedAtStart -= earned;
          costs.step(g, ctx);
          expect(toLegacy(g), at).toEqual(withoutDropped(d));
          const events = ctx.events.map((e) => e.t);
          expect(events, at).toEqual(renamed(lctx.events, TOASTS));
          for (const t of events) seen[t] = (seen[t] ?? 0) + 1;
          if (s.entities.some((e) => e.kind === 'battery')) batteries++;
          if (s.sites.length) sites++;
          if (legacyEnergy.solarW(s, m) > 0) solar++;
          cases += 1;
        }
      }
      expect(cases).toBeGreaterThan(7000);
      expect(seen['loan.repaid'] ?? 0).toBeGreaterThan(50);
      expect(batteries).toBeGreaterThan(500);
      expect(sites).toBeGreaterThan(200);
      expect(solar).toBeGreaterThan(50);
    },
    BOT_TIMEOUT_MS,
  );
});
