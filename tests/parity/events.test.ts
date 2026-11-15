// Rebuild step 3.9 (docs/ARCHITECTURE.md): events. The ported step schedules attacks, fires story
// moments, opens and defaults Founder's Calls and rolls random events exactly as the legacy
// stepEvents does; and every call's answers do what the legacy answers did.
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { verifyDerived } from '../../core/derived/index';
import { events as eventsStep } from '../../core/systems/events';
import { CALLS, MOMENTS, publisherOffer, resolveCall } from '../../core/systems/story';
import type { GameEvent } from '../../core/types/index';
import { BALANCE } from '../../src/balance';
import { stepEvents } from '../../src/sim/events';
import * as legacy from '../../src/sim/story';
import type { GameState, SimEvent } from '../../src/state';
import { botDays, coreCtx, legacyCtx, withoutDropped } from './helpers';

const BOT_TIMEOUT_MS = 300_000;
const DAY = BALANCE.time.ticksPerDay;

const PIECES: readonly (readonly [string, string])[] = [
  ['Heatwave!', 'event.heatwave'],
  ['UPS absorbed', 'event.flicker:absorbed'],
  ['Power flicker!', 'event.flicker:tripped'],
  ['Traffic spike:', 'event.spike'],
  ['📜 A decision for you', 'call.opened'],
  ['📜 You never answered', 'call.defaulted:you'],
  ['📜 The board decided', 'call.defaulted:board'],
  ['Threat intel', 'ddos.warned'],
  ['underway', 'ddos.started'],
  ['DDoS attack!', 'ddos.started'],
];
const legacyName = (e: SimEvent): string => {
  if (e.type === 'moment') return `moment:${e.id}`;
  if (e.type !== 'toast') return `legacy:${e.type}`;
  return PIECES.find(([p]) => e.text.includes(p))?.[1] ?? `unmapped: ${e.text}`;
};
const coreName = (e: GameEvent): string => {
  if (e.t === 'moment') return `moment:${e.id}`;
  if (e.t === 'event.flicker') return `event.flicker:${e.absorbed ? 'absorbed' : 'tripped'}`;
  if (e.t === 'call.defaulted') return `call.defaulted:${e.era <= 2 ? 'you' : 'board'}`;
  return e.t;
};

/** The same room at the moments each clock fires. */
function variants(day: GameState): GameState[] {
  const edit = (f: (d: GameState) => void) => {
    const d = structuredClone(day);
    f(d);
    return d;
  };
  const due = (d: GameState) => (d.events.nextAt = d.tick + 1);
  const pending = day.story.call;
  return [
    day,
    edit(due),
    edit((d) => (due(d), (d.contracts = []))), // a spike rerolls
    edit((d) => (due(d), (d.entities = d.entities.filter((e) => e.kind !== 'ups')))),
    edit((d) => (d.story.moments = [])),
    // Each moment of this era as the only one not yet seen, so each trigger gets its turn.
    ...legacy.MOMENTS.filter((m) => m.era === day.tier).map((m) => edit((d) => (d.story.moments = legacy.MOMENTS.filter((x) => x.id !== m.id).map((x) => x.id)))),
    edit((d) => ((d.story.moments = []), (d.tick = d.tick - (d.tick % DAY) + BALANCE.story.moments.threeAmHour))),
    edit((d) => ((d.story.call = null), (d.story.nextCallAt = d.tick + 1), (d.story.calls = d.story.calls.filter((_, i) => i % 2 === 0)))),
    edit((d) => ((d.story.call = null), (d.story.nextCallAt = 0))),
    edit((d) => {
      // A call times out. Calls are asked once, so any answer to it the bot gave is forgotten first.
      const id = pending?.id ?? CALLS[d.tick % CALLS.length]?.id ?? 'guild';
      d.story.calls = d.story.calls.filter((x) => !x.startsWith(`${id}:`));
      d.story.call = { id, until: d.tick + 1 };
    }),
  ];
}

describe('events parity with stepEvents', () => {
  it(
    'matches on every day of two bot runs at every clock: random events, moments, calls, attacks',
    () => {
      const days = [...botDays(2, { days: 420 }), ...botDays(1, { days: 160, location: 'nordic' })];
      const seen: Record<string, number> = {};
      const moments = new Set<string>();
      let cases = 0;
      for (const day of days) {
        for (const s of variants(day)) {
          const at = `seed ${s.seed} tick ${s.tick} case ${cases}`;
          const g = fromLegacy(s);
          for (const m of legacy.MOMENTS) {
            const rule = MOMENTS.find((x) => x.id === m.id);
            expect(rule?.era, m.id).toBe(m.era);
            expect(rule?.when(g), `${at} ${m.id}`).toBe(m.when(s));
          }
          for (const c of legacy.CALLS) {
            const rule = CALLS.find((x) => x.id === c.id);
            expect([rule?.era, rule?.fallback], c.id).toEqual([c.era, c.fallback]);
            expect(rule?.when(g), `${at} ${c.id}`).toBe(c.when(s));
          }

          const d = structuredClone(s);
          const lctx = legacyCtx(d);
          stepEvents(d, lctx);
          const ctx = coreCtx(g);
          eventsStep.step(g, ctx);
          expect(toLegacy(g), at).toEqual(withoutDropped(d));
          const names = ctx.events.map(coreName);
          expect(names, at).toEqual(lctx.events.map(legacyName));
          for (const n of names) {
            seen[n.split(':')[0] ?? n] = (seen[n.split(':')[0] ?? n] ?? 0) + 1;
            if (n.startsWith('moment:')) moments.add(n.slice('moment:'.length));
          }
          expect(verifyDerived(g), at).toEqual([]);
          cases += 1;
        }
      }
      expect(cases).toBeGreaterThan(4500);
      for (const t of ['event.heatwave', 'event.flicker', 'event.spike', 'moment', 'call.opened', 'call.defaulted', 'ddos.warned', 'ddos.started']) expect(seen[t] ?? 0, t).toBeGreaterThan(20);
      // Every era's moments, not just the Basement's.
      expect(moments.size).toBeGreaterThan(22);
    },
    BOT_TIMEOUT_MS,
  );

  it(
    "applies both answers of every Founder's Call like resolveCall",
    () => {
      const days = botDays(2, { days: 420 }).filter((_, i) => i % 3 === 0);
      let cases = 0;
      for (const day of days) {
        for (const c of legacy.CALLS) {
          for (const choice of [0, 1] as const) {
            const s = structuredClone(day);
            s.story.call = { id: c.id, until: s.tick + 5 };
            // A call is asked once: forget any answer the bot already gave to this one.
            s.story.calls = s.story.calls.filter((x) => !x.startsWith(`${c.id}:`));
            const at = `tick ${s.tick} ${c.id}:${choice}`;
            const g = fromLegacy(s);
            expect(publisherOffer(g.world)).toBe(legacy.publisherOffer(s));
            const d = structuredClone(s);
            legacy.resolveCall(d, choice, d.tick + 1);
            resolveCall(g, choice, g.world.tick + 1);
            expect(toLegacy(g), at).toEqual(withoutDropped(d));
            expect(verifyDerived(g), at).toEqual([]);
            cases += 1;
          }
        }
      }
      expect(cases).toBeGreaterThan(3000);
    },
    BOT_TIMEOUT_MS,
  );
});
