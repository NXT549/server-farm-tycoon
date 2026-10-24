// Telemetry history for the Stats charts (DESIGN §16.2). Shell-only: sampled after every tick,
// never saved, so a reload starts the charts fresh.
import { BALANCE } from '../balance';
import type { GameState } from '../state';

export interface History {
  /** Contract pay per tick. */
  contracts: number[];
  /** Game revenue per tick (v0.9; rack-job income before). */
  jobs: number[];
  draw: number[];
  capacity: number[];
  /** Hottest floor tile, °C. */
  hottest: number[];
  /** v0.8 (DESIGN §22.5): W bought from the grid and W from Rooftop Solar. */
  grid: number[];
  solar: number[];
}

export function emptyHistory(): History {
  return { contracts: [], jobs: [], draw: [], capacity: [], hottest: [], grid: [], solar: [] };
}

function push(list: number[], v: number): void {
  list.push(v);
  if (list.length > BALANCE.ui.historyTicks) list.shift();
}

export function recordHistory(h: History, s: GameState): void {
  push(h.contracts, s.income.contracts);
  push(h.jobs, s.income.games);
  push(h.draw, s.power.draw);
  push(h.capacity, s.power.capacity);
  push(h.hottest, s.temps.reduce((a, t) => Math.max(a, t), BALANCE.heat.ambient));
  push(h.grid, s.energy.gridW);
  push(h.solar, s.energy.solarW);
}
