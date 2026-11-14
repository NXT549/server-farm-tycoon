// Rebuild step 3.1 (docs/ARCHITECTURE.md): the ported power system does to a game exactly what the
// legacy stepPower does to the same state, and reports the same things as typed events.
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { verifyDerived } from '../../core/derived/index';
import { syncPower } from '../../core/ops/power';
import { capacityOf, drawOf, pue, serverDrawOf } from '../../core/queries/power';
import { power } from '../../core/systems/power';
import * as legacy from '../../src/sim/power';
import { botDays, coreCtx, legacyCtx, renamed, stressed, withoutDropped, type ToastMap } from './helpers';

const BOT_TIMEOUT_MS = 180_000;
const TOASTS: ToastMap = [
  ['💥 The fuse blew', 'power.fuse'],
  ['Power overload: servers tripped', 'power.overload'],
];

describe('power parity with stepPower', () => {
  it(
    'matches on every day of three bot runs, as played and under stress',
    () => {
      const days = [...botDays(1, { days: 220 }), ...botDays(4, { days: 300, location: 'metro' }), ...botDays(2, { days: 40, noEnergy: true })];
      const seen: Record<string, number> = {};
      let cases = 0;
      for (const day of days) {
        for (const s of stressed(day)) {
          const at = `seed ${s.seed} tick ${s.tick} case ${cases}`;
          const g = fromLegacy(s);
          expect(capacityOf(g), at).toBe(legacy.capacityOf(s));
          expect(drawOf(g), at).toBe(legacy.drawOf(s));
          expect(serverDrawOf(g), at).toBe(legacy.serverDrawOf(s));
          expect(pue(g), at).toBe(legacy.pue(s));

          const d = structuredClone(s);
          const lctx = legacyCtx(d);
          legacy.stepPower(d, lctx);
          const ctx = coreCtx(g);
          power.step(g, ctx);
          expect(toLegacy(g), at).toEqual(withoutDropped(d));
          const events = ctx.events.map((e) => e.t);
          expect(events, at).toEqual(renamed(lctx.events, TOASTS));
          for (const t of events) seen[t] = (seen[t] ?? 0) + 1;
          expect(verifyDerived(g), at).toEqual([]);

          const synced = structuredClone(s);
          legacy.syncPower(synced);
          const g2 = fromLegacy(s);
          syncPower(g2);
          expect(toLegacy(g2).power, at).toEqual(synced.power);
          cases += 1;
        }
      }
      expect(cases).toBeGreaterThan(1500);
      // The stress cases must actually reach both branches.
      expect(seen['power.fuse'] ?? 0).toBeGreaterThan(5);
      expect(seen['power.overload'] ?? 0).toBeGreaterThan(50);
    },
    BOT_TIMEOUT_MS,
  );
});
