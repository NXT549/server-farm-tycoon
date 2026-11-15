// Tick step 8, events (spec §8). In order: the DDoS schedule (its own stream), then story moments and
// Founder's Calls, then one random event every gapMin–gapMax ticks from Day 3 (decision E3), on the
// main stream. Ported from src/sim/events.ts.
import { BALANCE, EVENT_KINDS, type EventKind } from '../../content/index';
import type { System } from '../pipeline';
import { rngInt, rngPick } from '../rng';
import type { Game, GameEvent } from '../types/index';
import { stepDdosSchedule } from './ddos';
import { stepStory } from './story';

const EV = BALANCE.events;
const NOT_SPIKE = ['heatwave', 'flicker'] as const;

/** Applies one random event. A Traffic Spike with no active contracts rerolls (decision E2). Debug uses it too. */
export function triggerEvent(g: Game, kind: EventKind, events: GameEvent[]): void {
  const w = g.world;
  if (kind === 'spike' && w.contracts.active.length === 0) kind = rngPick(w.rng.main, NOT_SPIKE);
  switch (kind) {
    case 'heatwave': {
      const existing = w.events.active.find((e) => e.kind === 'heatwave');
      if (existing) existing.ticksLeft = EV.heatwave.ticks; // no stacking: refresh
      else w.events.active.push({ kind: 'heatwave', ticksLeft: EV.heatwave.ticks });
      events.push({ t: 'event.heatwave', mult: EV.heatwave.mult, ticks: EV.heatwave.ticks });
      break;
    }
    case 'flicker': {
      if (Object.values(w.entities).some((e) => e.kind === 'ups')) {
        events.push({ t: 'event.flicker', absorbed: true });
        break;
      }
      // Everything trips; normal recovery restarts it, so servers are offline for 2 ticks (decision E1).
      for (const e of Object.values(w.entities)) {
        for (const server of e.slots ?? []) {
          if (server && (server.status === 'online' || server.status === 'restarting')) {
            server.status = 'tripped';
            server.timer = 0;
          }
        }
      }
      w.progress.exp.flickers += 1; // teaches the UPS
      events.push({ t: 'event.flicker', absorbed: false });
      break;
    }
    case 'spike': {
      const c = rngPick(w.rng.main, w.contracts.active);
      c.spikeTicks = EV.spike.ticks;
      events.push({ t: 'event.spike', contract: c.id, client: c.client, mult: EV.spike.mult, ticks: EV.spike.ticks });
      break;
    }
  }
}

export const events: System = {
  name: 'events',
  step(g, ctx) {
    stepDdosSchedule(g, ctx);
    stepStory(g, ctx);
    const w = g.world;
    const elapsed = w.tick + 1;
    if (elapsed < w.events.nextAt) return;
    triggerEvent(g, rngPick(w.rng.main, EVENT_KINDS), ctx.events);
    w.events.nextAt = elapsed + rngInt(w.rng.main, EV.gapMin, EV.gapMax);
  },
};
