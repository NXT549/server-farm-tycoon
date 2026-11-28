// Rebuild step 3.2 (docs/ARCHITECTURE.md): heat, failures and wear. The ported systems leave every
// temperature, every server and both RNG streams exactly as the legacy stepHeat and stepFailures do.
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { verifyDerived } from '../../core/derived/index';
import { coolingGrid, heatGrid, hottestTile } from '../../core/queries/heat';
import { failures } from '../../core/systems/failures';
import { heat } from '../../core/systems/heat';
import type { GameEvent } from '../../core/types/index';
import * as legacy from '../../src/sim/heat';
import { botDays, coreCtx, legacyCtx, renamed, scorched, stressed, withoutDropped, worn, type ToastMap } from './helpers';

const BOT_TIMEOUT_MS = 180_000;
const TOASTS: ToastMap = [
  ['A rack is overheating', 'heat.critical'],
  ['A server overheated and failed at', 'server.failed:heat'],
  ['A worn-out server failed at', 'server.failed:wear'],
  ['worn and may fail', 'wear.warning'],
];
// The legacy code pushed a serverFailed event next to each failure toast; the new event is both.
const TYPED = { serverFailed: '', serverWorn: 'server.worn' };
const name = (e: GameEvent): string => (e.t === 'server.failed' ? `${e.t}:${e.cause}` : e.t);

describe('heat, failures and wear parity', () => {
  it(
    'matches on every day of three bot runs, as played, under load, scorched and worn out',
    () => {
      const days = [...botDays(1, { days: 200 }), ...botDays(5, { days: 260, location: 'desert' }), ...botDays(3, { days: 60, location: 'nordic' })];
      const seen: Record<string, number> = {};
      let cases = 0;
      for (const day of days) {
        for (const s of [...stressed(day), scorched(day), worn(day)]) {
          const at = `seed ${s.seed} tick ${s.tick} case ${cases}`;
          const g = fromLegacy(s);
          expect(heatGrid(g), at).toEqual(legacy.heatGrid(s));
          expect(coolingGrid(g), at).toEqual(legacy.coolingGrid(s));
          expect(hottestTile(g.world), at).toEqual(legacy.hottestTile(s));

          const d = structuredClone(s);
          const lctx = legacyCtx(d);
          legacy.stepHeat(d, lctx);
          legacy.stepFailures(d, lctx);
          const ctx = coreCtx(g);
          heat.step(g, ctx);
          failures.step(g, ctx);
          expect(toLegacy(g), at).toEqual(withoutDropped(d));
          const events = ctx.events.map(name);
          expect(events, at).toEqual(renamed(lctx.events, TOASTS, TYPED));
          for (const t of events) seen[t] = (seen[t] ?? 0) + 1;
          for (const e of ctx.events) {
            if (e.t !== 'server.failed') continue;
            const rack = g.world.entities[e.rack];
            expect([e.x, e.y]).toEqual([rack?.x, rack?.y]);
          }
          expect(verifyDerived(g), at).toEqual([]);
          cases += 1;
        }
      }
      expect(cases).toBeGreaterThan(2000);
      for (const t of ['heat.critical', 'server.failed:heat', 'server.worn', 'wear.warning']) expect(seen[t] ?? 0, t).toBeGreaterThan(20);
      // Worn-out failures are rare even at full wear (wear.failMax per tick).
      expect(seen['server.failed:wear'] ?? 0).toBeGreaterThan(5);
    },
    BOT_TIMEOUT_MS,
  );
});
