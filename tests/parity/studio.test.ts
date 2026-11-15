// Rebuild step 3.5 (docs/ARCHITECTURE.md): the Game Studio. The ported step does to a game what the
// legacy stepStudio does, draw for draw on the studio stream, and shipping a project matches
// shipProject. Bot days are forced onto the moments that only come round now and then.
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { derive, verifyDerived } from '../../core/derived/index';
import { shipProject } from '../../core/ops/studio';
import { holidayAt, nextHoliday, YEAR_TICKS } from '../../core/queries/calendar';
import { devRate, expectedQuality, gameCapacity, gameDemand, targetAudience } from '../../core/queries/studio';
import { stepStudio } from '../../core/systems/studio';
import type { GameEvent } from '../../core/types/index';
import { BALANCE } from '../../src/balance';
import * as legacyCalendar from '../../src/sim/calendar';
import { mods } from '../../src/sim/modifiers';
import * as legacy from '../../src/sim/studio';
import type { GameState, SimEvent } from '../../src/state';
import { botDays, coreCtx, legacyCtx, renamed, stressed, withoutDropped, type ToastMap } from './helpers';

const BOT_TIMEOUT_MS = 300_000;
const DAY = BALANCE.time.ticksPerDay;
const WARN = BALANCE.calendar.warnDays * DAY;

// Order matters: the first piece found in a toast names it.
const TOASTS: ToastMap = [
  ['📈 Trending now', 'trend'],
  ['is ready to release', 'project.ready'],
  ['): out in ', 'rival.announced'],
  ['📰', 'rival.launched'],
  ['You released no new game', 'award:none'],
  ["wasn't nominated", 'award:lost'],
  ['🥈', 'award:nominated'],
  ['🏆 Game of the Year', 'award:won'],
  ['🚀', 'game.released'],
  ['📉 Reviews call', 'game.overhyped'],
  ['📣', 'game.hypeDelivered'],
  ['🎁', 'dlc.released'],
  ['🛠', 'update.released'],
  ['🎉', 'liveEvent.ended'],
  ['🔥', 'game.viral'],
  [' begin: players flood in', 'holiday.started'],
  [' days: ×', 'holiday.soon'],
];
const name = (e: GameEvent): string => (e.t === 'award' ? `award:${e.award.result}` : e.t);

/** The same room at the moments the studio's clocks come round. */
function moments(day: GameState): GameState[] {
  const at = (tick: number, edit?: (d: GameState) => void): GameState => {
    const d = structuredClone(day);
    d.tick = Math.max(0, tick);
    edit?.(d);
    return d;
  };
  const next = legacyCalendar.nextHoliday(day.tick);
  const yearEnd = Math.ceil((day.tick + 1) / YEAR_TICKS) * YEAR_TICKS - 1;
  const [, starved] = stressed(day);
  return [
    day,
    at(day.tick + DAY - 1), // the daily viral roll and ratings
    at(yearEnd), // the Game Awards
    at(next.startsAt - WARN - 1), // the holiday warning
    at(next.startsAt - 1), // the holiday begins
    at(next.startsAt + DAY), // during the holiday
    at(day.tick, (d) => {
      d.studio.trendUntil = d.tick + 1;
      d.studio.rivals.nextAt = d.tick + 1;
      for (const r of d.studio.rivals.games) r.launchesAt = d.tick + 1;
      for (const p of d.studio.projects) p.work = p.need - 1e-3;
      d.studio.games.forEach((g, i) => {
        if (i % 2 === 0) g.eventTicks = 1;
        else g.launchTicks = Math.max(g.launchTicks, 3);
      });
    }),
    ...(starved ? [starved] : []),
  ];
}

describe('studio parity with stepStudio', () => {
  it(
    'matches on every day of three bot runs, at every clock boundary and starved',
    () => {
      const days = [...botDays(1, { days: 300 }), ...botDays(4, { days: 400 }), ...botDays(3, { days: 160, location: 'desert' })];
      const seen: Record<string, number> = {};
      let cases = 0;
      for (const day of days) {
        for (const s of moments(day)) {
          const at = `seed ${s.seed} tick ${s.tick} case ${cases}`;
          const g = fromLegacy(s);
          const m = derive(g).mods;
          expect(holidayAt(s.tick)).toBe(legacyCalendar.holidayAt(s.tick));
          expect(nextHoliday(s.tick)).toEqual(legacyCalendar.nextHoliday(s.tick));
          for (const game of s.studio.games) {
            const core = g.world.studio.games.find((x) => x.id === game.id);
            if (!core) throw new Error('game');
            expect(targetAudience(g.world, core, m), at).toBe(legacy.targetAudience(s, game, m));
            expect(gameCapacity(g, core, m), at).toBe(legacy.gameCapacity(s, game, m));
            expect(gameDemand(core, s.tick)).toBe(legacy.gameDemand(game, s.tick));
          }
          for (const p of s.studio.projects) {
            expect(devRate(g, p, m), at).toBe(legacy.devRate(s, p, m));
            expect(expectedQuality(g.world, p, m), at).toBe(legacy.expectedQuality(s, p, m));
          }

          const d = structuredClone(s);
          const lctx = legacyCtx(d);
          legacy.stepStudio(d, lctx);
          const ctx = coreCtx(g);
          stepStudio(g, ctx);
          expect(toLegacy(g), at).toEqual(withoutDropped(d));
          const events = ctx.events.map(name);
          expect(events, at).toEqual(renamed(lctx.events, TOASTS, { income: 'income' }));
          const incomes = (es: SimEvent[]) => es.flatMap((e) => (e.type === 'income' ? [[e.rackId, e.amount]] : []));
          expect(ctx.events.flatMap((e) => (e.t === 'income' ? [[e.rack, e.amount]] : [])), at).toEqual(incomes(lctx.events));
          for (const t of events) seen[t] = (seen[t] ?? 0) + 1;
          expect(verifyDerived(g), at).toEqual([]);
          cases += 1;
        }
      }
      expect(cases).toBeGreaterThan(6000);
      for (const t of ['income', 'trend', 'project.ready', 'rival.announced', 'rival.launched', 'liveEvent.ended', 'game.viral', 'holiday.soon', 'holiday.started']) expect(seen[t] ?? 0, t).toBeGreaterThan(20);
      for (const t of ['award:won', 'award:nominated', 'award:lost']) expect(seen[t] ?? 0, t).toBeGreaterThan(0);
    },
    BOT_TIMEOUT_MS,
  );

  it(
    'ships every project of every day like shipProject',
    () => {
      const days = [...botDays(1, { days: 300 }), ...botDays(5, { days: 200, location: 'nordic' })];
      const seen: Record<string, number> = {};
      let cases = 0;
      for (const s of days) {
        for (const p of s.studio.projects) {
          for (const hype of [p.hype, 90, BALANCE.studio.marketing.fansFrom]) {
            const at = `seed ${s.seed} tick ${s.tick} project ${p.id} hype ${hype}`;
            const base = structuredClone(s);
            const bp = base.studio.projects.find((x) => x.id === p.id);
            if (!bp) throw new Error('project');
            if (bp.kind === 'game') bp.hype = hype;
            // Fully polished at the lowest fan-winning hype: the launch that lives up to it.
            if (bp.kind === 'game' && hype === BALANCE.studio.marketing.fansFrom) bp.work = bp.need * BALANCE.studio.quality.polishMax;
            const g = fromLegacy(base);
            const d = structuredClone(base);
            const lp = d.studio.projects.find((x) => x.id === p.id);
            const cp = g.world.studio.projects.find((x) => x.id === p.id);
            if (!lp || !cp) throw new Error('project');
            const levents: SimEvent[] = [];
            legacy.shipProject(d, lp, levents, mods(d));
            const events: GameEvent[] = [];
            shipProject(g.world, cp, events, derive(g).mods);
            expect(toLegacy(g), at).toEqual(withoutDropped(d));
            expect(events.map(name), at).toEqual(renamed(levents, TOASTS));
            for (const e of events) seen[e.t] = (seen[e.t] ?? 0) + 1;
            cases += 1;
          }
        }
      }
      expect(cases).toBeGreaterThan(150);
      for (const t of ['game.released', 'game.overhyped', 'game.hypeDelivered', 'dlc.released']) expect(seen[t] ?? 0, t).toBeGreaterThan(5);
    },
    BOT_TIMEOUT_MS,
  );
});
