// What the Stats view remembers (rebuild step 8.7, DESIGN §16.2): the chart samples, one per tick, and the event log.
// View-only: never saved, so a reload starts the charts fresh, as in the legacy. Ported from src/render/history.ts;
// the log replaces the legacy world.events.log, which the rebuild dropped (ARCHITECTURE §2.5): the same lines (random
// events and DDoS), worded by eventText, which the parity test holds to the legacy toasts.
import { BALANCE } from '../../content/index';
import type { Game, GameEvent } from '../../core/index';
import { eventText } from '../text/en';

export interface LogLine {
  /** The tick the event happened in. */
  tick: number;
  text: string;
}

export interface History {
  /** Contract pay per tick. */
  contracts: number[];
  /** Game revenue per tick. */
  jobs: number[];
  draw: number[];
  capacity: number[];
  /** Hottest floor tile, °C. */
  hottest: number[];
  /** W bought from the grid and W from Rooftop Solar (DESIGN §22.5). */
  grid: number[];
  solar: number[];
  /** Random events and DDoS lines, oldest first, at most BALANCE.events.logSize. */
  log: LogLine[];
}

export function emptyHistory(): History {
  return { contracts: [], jobs: [], draw: [], capacity: [], hottest: [], grid: [], solar: [], log: [] };
}

/** Clears it in place (a loaded or new company starts the charts fresh). */
export function resetHistory(h: History): void {
  Object.assign(h, emptyHistory());
}

function push(list: number[], v: number): void {
  list.push(v);
  if (list.length > BALANCE.ui.historyTicks) list.shift();
}

/** The legacy log took these: random events and the DDoS lines. */
const LOGGED = /^(event|ddos)\./;

/** Samples the game after one tick, and logs that tick's events. */
export function recordTick(h: History, g: Game, events: readonly GameEvent[]): void {
  const w = g.world;
  push(h.contracts, w.stats.income.contracts);
  push(h.jobs, w.stats.income.games);
  push(h.draw, w.power.draw);
  push(h.capacity, w.power.capacity);
  push(h.hottest, w.room.temps.reduce((a, t) => Math.max(a, t), BALANCE.heat.ambient));
  push(h.grid, w.energy.last.gridW);
  push(h.solar, w.energy.last.solarW);
  // tick() has already moved the clock on: the events happened in the tick before.
  const at = w.tick - 1;
  for (const e of events) {
    if (!LOGGED.test(e.t)) continue;
    const line = eventText(e);
    if (line && line.level !== 'card') h.log.push({ tick: at, text: line.text });
  }
  if (h.log.length > BALANCE.events.logSize) h.log.splice(0, h.log.length - BALANCE.events.logSize);
}
