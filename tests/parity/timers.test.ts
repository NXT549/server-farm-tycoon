// Rebuild step 3.8 (docs/ARCHITECTURE.md): timers. The ported step counts down events, spikes, the
// fuse, site wear, attacks and server restarts and repairs, and runs the Maintenance Crew, exactly as
// the legacy stepTimers. Autopilots (step 4.9) are compared by tick.test.ts, so only states where none runs are compared here.
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { automationFee } from '../../core/queries/automation';
import { repairCostOf, serviceCostOf } from '../../core/queries/prices';
import { timers } from '../../core/systems/timers';
import { BALANCE } from '../../src/balance';
import { automationFee as legacyFee } from '../../src/sim/automation';
import { mods, repairCostOf as legacyRepair, serviceCostOf as legacyService } from '../../src/sim/modifiers';
import { stepTimers } from '../../src/sim/timers';
import type { GameState } from '../../src/state';
import { botDays, coreCtx, legacyCtx, renamed, withoutDropped, type ToastMap } from './helpers';

const BOT_TIMEOUT_MS = 300_000;
const TOASTS: ToastMap = [
  ['DDoS attack repelled', 'ddos.ended'],
  ['it hit nothing', 'ddos.ended'],
  ['At its worst', 'ddos.ended'],
];

/** Every server's timer about to run out, failed and worn servers for the crew, and every countdown at 1. */
function variants(day: GameState): GameState[] {
  const edit = (f: (d: GameState) => void) => {
    const d = structuredClone(day);
    f(d);
    return d;
  };
  const statuses = (cycle: readonly ('restarting' | 'repairing' | 'failed' | 'online')[], wear: number) => (d: GameState) => {
    for (const e of d.entities)
      for (const sv of e.slots ?? []) {
        if (!sv) continue;
        sv.status = cycle[sv.id % cycle.length] ?? 'online';
        sv.timer = 1;
        sv.wear = sv.id % 2 ? wear : 0;
      }
  };
  return [
    day,
    edit(statuses(['restarting', 'repairing', 'failed', 'online'], 0.9)),
    // The Maintenance Crew hired (level 1), and with cheaper repairs (level 2).
    edit((d) => (statuses(['restarting', 'repairing', 'failed', 'online'], 0.9)(d), (d.meta.perks.autoMaint = 1 + (d.tick % 2)))),
    // Repairs that finish into a full room: some fit, the rest trip.
    edit((d) => (statuses(['repairing'], 0.5)(d), (d.power.draw = d.power.capacity - 300))),
    // The crew with too little cash for everything.
    edit((d) => (statuses(['failed', 'online'], 0.95)(d), (d.cash = 600), (d.meta.perks.autoMaint = 1))),
    edit((d) => {
      d.events.active = [{ kind: 'heatwave', ticksLeft: 1 }, { kind: 'heatwave', ticksLeft: 3 }];
      for (const c of d.contracts) c.spikeTicks = 1 + (c.id % 2);
      d.power.fuseTicks = 1;
      d.ddos.active = { strength: 50, ticksLeft: 1, leaked: d.tick % 2 === 0, worst: d.tick % 3 === 0 ? 0 : 0.3 };
      for (const site of d.sites) site.host = site.host === null ? null : -1; // a game that is gone
    }),
  ];
}

describe('timers parity with stepTimers', () => {
  it(
    'matches on every day with no autopilot running, including the Maintenance Crew',
    () => {
      const days = [...botDays(1, { days: 400 }), ...botDays(2, { days: 200, location: 'metro' })].filter((s) => legacyFee(s) === 0);
      const seen: Record<string, number> = {};
      let cases = 0;
      let crew = 0;
      let serviced = 0;
      let sites = 0;
      for (const day of days) {
        for (const s of variants(day)) {
          const at = `seed ${s.seed} tick ${s.tick} case ${cases}`;
          const g = fromLegacy(s);
          expect(automationFee(g.world), at).toBe(0);
          const m = mods(s);
          for (const kind of ['tower', 'basic', 'pro', 'blade'] as const) {
            expect(repairCostOf(kind, m)).toBe(legacyRepair(s, kind, m));
            expect(serviceCostOf(kind, 0.7, m)).toBe(legacyService(s, kind, 0.7, m));
          }

          const d = structuredClone(s);
          const lctx = legacyCtx(d);
          stepTimers(d, lctx);
          const ctx = coreCtx(g);
          timers.step(g, ctx);
          expect(toLegacy(g), at).toEqual(withoutDropped(d));
          const events = ctx.events.map((e) => e.t);
          expect(events, at).toEqual(renamed(lctx.events, TOASTS));
          for (const t of events) seen[t] = (seen[t] ?? 0) + 1;
          if (m.autoRepair) crew++;
          if (g.profile.serviced > s.meta.serviced) serviced++;
          if (s.sites.length) sites++;
          cases += 1;
        }
      }
      expect(cases).toBeGreaterThan(2500);
      expect(crew).toBeGreaterThan(300);
      // The crew did work, not just existed: servers serviced and repairs started.
      expect(serviced).toBeGreaterThan(100);
      expect(sites).toBeGreaterThan(100);
      expect(seen['ddos.ended'] ?? 0).toBeGreaterThan(300);
    },
    BOT_TIMEOUT_MS,
  );

  it('charges the fee of a running autopilot in the timers step', () => {
    const [day] = botDays(1, { days: 1 });
    if (!day) throw new Error('no day');
    const g = fromLegacy(day);
    g.world.progress.tech.push('autoOps');
    g.world.company.autopilots.autoOps = true;
    expect(automationFee(g.world)).toBe(BALANCE.automation.feePerTick);
    const before = g.world.cash;
    timers.step(g, coreCtx(g));
    expect(before - g.world.cash).toBeCloseTo(BALANCE.automation.feePerTick, 6);
  });
});
