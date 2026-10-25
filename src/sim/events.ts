// §8 Events: one random event every 48–96 ticks, timer starting at Day 3 (decision E3).
import { BALANCE } from '../balance';
import { rngInt, rngPick } from '../rng';
import type { EventKind, GameState, SimEvent, ToastLevel } from '../state';
import { stepDdosSchedule } from './ddos';
import { stepStory } from './story';
import type { TickCtx } from './tick';

const EV = BALANCE.events;
export const EVENT_KINDS: readonly EventKind[] = ['heatwave', 'flicker', 'spike'];

export const EVENT_LABEL: Record<EventKind, string> = {
  heatwave: 'Heatwave',
  flicker: 'Power Flicker',
  spike: 'Traffic Spike',
};

function log(d: GameState, events: SimEvent[], level: ToastLevel, text: string): void {
  d.events.log.push({ tick: d.tick, text });
  if (d.events.log.length > EV.logSize) d.events.log.splice(0, d.events.log.length - EV.logSize);
  events.push({ type: 'toast', level, text });
}

/** Applies one event to a draft. A Traffic Spike with no active contracts rerolls (decision E2). */
export function triggerEvent(d: GameState, kind: EventKind, events: SimEvent[]): void {
  if (kind === 'spike' && d.contracts.length === 0) kind = rngPick(d.rng, ['heatwave', 'flicker'] as const);
  switch (kind) {
    case 'heatwave': {
      const existing = d.events.active.find((e) => e.kind === 'heatwave');
      if (existing) existing.ticksLeft = EV.heatwave.ticks; // no stacking: refresh
      else d.events.active.push({ kind: 'heatwave', ticksLeft: EV.heatwave.ticks });
      log(d, events, 'warn', `Heatwave! Server heat ×${EV.heatwave.mult} for ${EV.heatwave.ticks}h`);
      break;
    }
    case 'flicker': {
      if (d.entities.some((e) => e.kind === 'ups')) {
        log(d, events, 'info', 'UPS absorbed a power flicker');
        break;
      }
      // Everything trips; normal recovery restarts it, so servers are offline for 2 ticks (decision E1).
      for (const e of d.entities) {
        for (const server of e.slots ?? []) {
          if (server && (server.status === 'online' || server.status === 'restarting')) {
            server.status = 'tripped';
            server.timer = 0;
          }
        }
      }
      d.exp.flickers += 1; // teaches the UPS (DESIGN §25.2)
      log(d, events, 'bad', 'Power flicker! All servers tripped (a UPS prevents this)');
      break;
    }
    case 'spike': {
      const c = rngPick(d.rng, d.contracts);
      c.spikeTicks = EV.spike.ticks;
      log(d, events, 'warn', `Traffic spike: ${c.client} needs ×${EV.spike.mult} compute for ${EV.spike.ticks}h`);
      break;
    }
  }
}

/** Uses the tick-count convention: fires in the tick that brings the clock to nextAt. */
export function stepEvents(d: GameState, ctx: TickCtx): void {
  stepDdosSchedule(d, ctx); // own RNG stream (DESIGN §15.2)
  stepStory(d, ctx); // v2.0 moments (DESIGN §25.7, decision TK1)
  const elapsed = d.tick + 1;
  if (elapsed < d.events.nextAt) return;
  triggerEvent(d, rngPick(d.rng, EVENT_KINDS), ctx.events);
  d.events.nextAt = elapsed + rngInt(d.rng, EV.gapMin, EV.gapMax);
}
