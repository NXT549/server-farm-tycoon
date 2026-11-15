// Rebuild step 3.7 (docs/ARCHITECTURE.md): stats. The ported step keeps the histories, pays daily
// reputation, learns tech, unlocks achievements and ends or wins the company exactly as the legacy
// stepStats does.
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { ACHIEVED } from '../../core/queries/achievements';
import { nextBreakthroughs, techProgress } from '../../core/queries/progression';
import { stats } from '../../core/systems/stats';
import { BALANCE } from '../../src/balance';
import { ACHIEVEMENTS } from '../../src/sim/achievements';
import { stepStats } from '../../src/sim/economy';
import * as legacyProgression from '../../src/sim/progression';
import { EXP_IDS, TECH_IDS, type GameState } from '../../src/state';
import { botDays, coreCtx, legacyCtx, renamed, withoutDropped, type ToastMap } from './helpers';

const BOT_TIMEOUT_MS = 300_000;
const DAY = BALANCE.time.ticksPerDay;
const E = BALANCE.economy;
const TOASTS: ToastMap = [
  ['Perfect uptime today', 'uptime.perfect'],
  ['💡 Breakthrough', ''],
  ['🏆 Achievement', 'achievement'],
  ['Another ', 'won'],
];
const TYPED = { breakthrough: 'breakthrough', gameOver: 'bankrupt', won: 'won' };

interface Case {
  s: GameState;
  served: { allServed: boolean; hadContracts: boolean };
}

function cases(day: GameState): Case[] {
  const v = (edit: (d: GameState) => void, served = { allServed: true, hadContracts: true }): Case => {
    const d = structuredClone(day);
    edit(d);
    return { s: d, served };
  };
  const endOfDay = (d: GameState) => (d.tick = d.tick + DAY - 1);
  return [
    v(() => undefined),
    v(() => undefined, { allServed: false, hadContracts: true }),
    v(() => undefined, { allServed: true, hadContracts: false }),
    v((d) => (endOfDay(d), (d.day = { allServed: true, hadContract: true }))),
    v((d) => (endOfDay(d), (d.day = { allServed: true, hadContract: false })), { allServed: true, hadContracts: false }),
    v((d) => (endOfDay(d), (d.day = { allServed: false, hadContract: true }))),
    v((d) => {
      for (const id of EXP_IDS) d.exp[id] = 1e12;
      d.tech = d.tech.filter((_, i) => i % 2 === 0);
    }),
    v((d) => (d.meta.achievements = [])),
    v((d) => ((d.cash = -1), (d.negativeCashTicks = E.bankruptTicks - 1))),
    v((d) => ((d.cash = -1), (d.negativeCashTicks = 0))),
    v((d) => ((d.lifetimeEarnings = E.winLifetime), (d.flags.won = false), (d.meta.wonEver = false), (d.meta.fastest1MTicks = null))),
    v((d) => ((d.lifetimeEarnings = E.winLifetime), (d.flags.won = false), (d.meta.wonEver = true), (d.meta.fastest1MTicks = 1e9))),
    v((d) => ((d.lifetimeEarnings = E.winLifetime), (d.flags.won = false), (d.meta.wonEver = true), (d.meta.fastest1MTicks = 1))),
  ];
}

describe('stats parity with stepStats', () => {
  it(
    'matches on every day of two bot runs, at the day boundary, every breakthrough, bankruptcy and both wins',
    () => {
      const days = [...botDays(1, { days: 420 }), ...botDays(3, { days: 200, runs: 2, rebirthAt: 200_000, location: 'nordic' })];
      const seen: Record<string, number> = {};
      let n = 0;
      for (const day of days) {
        for (const { s, served } of cases(day)) {
          const at = `seed ${s.seed} tick ${s.tick} case ${n}`;
          const g = fromLegacy(s);
          for (const a of ACHIEVEMENTS) expect(ACHIEVED[a.id](g), `${at} ${a.id}`).toBe(a.done(s));
          for (const id of TECH_IDS) expect(techProgress(g.world, id)).toEqual(legacyProgression.techProgress(s, id));
          expect(nextBreakthroughs(g.world, 3)).toEqual(legacyProgression.nextBreakthroughs(s, 3));

          const d = structuredClone(s);
          const lctx = { ...legacyCtx(d), ...served };
          stepStats(d, lctx);
          const ctx = { ...coreCtx(g), ...served };
          stats.step(g, ctx);
          expect(toLegacy(g), at).toEqual(withoutDropped(d));
          const events = ctx.events.map((e) => e.t);
          expect(events, at).toEqual(renamed(lctx.events, TOASTS, TYPED));
          for (const e of ctx.events) {
            seen[e.t] = (seen[e.t] ?? 0) + 1;
            if (e.t === 'won' && !e.first) {
              const text = lctx.events.find((x) => x.type === 'toast' && x.text.startsWith('Another '));
              expect(text?.type === 'toast' ? text.text : '', at).toContain(`on Day ${e.day}${e.record ? ' (a new record)' : ''}`);
            }
          }
          n += 1;
        }
      }
      expect(n).toBeGreaterThan(7000);
      for (const t of ['uptime.perfect', 'breakthrough', 'achievement', 'bankrupt', 'won']) expect(seen[t] ?? 0, t).toBeGreaterThan(50);
    },
    BOT_TIMEOUT_MS,
  );
});
