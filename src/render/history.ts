// Telemetry history for the Stats charts (DESIGN §16.2). Shell-only: sampled after every tick,
// never saved, so a reload starts the charts fresh.
import { BALANCE } from '../balance';
import { JOB_IDS, type GameState } from '../state';

export interface History {
  /** Contract pay per tick. */
  contracts: number[];
  /** Pay from every other rack job per tick. */
  jobs: number[];
  draw: number[];
  capacity: number[];
  /** Hottest floor tile, °C. */
  hottest: number[];
}

export function emptyHistory(): History {
  return { contracts: [], jobs: [], draw: [], capacity: [], hottest: [] };
}

function push(list: number[], v: number): void {
  list.push(v);
  if (list.length > BALANCE.ui.historyTicks) list.shift();
}

export function recordHistory(h: History, s: GameState): void {
  let jobs = 0;
  for (const j of JOB_IDS) if (j !== 'contracts') jobs += s.jobIncome[j];
  push(h.contracts, s.jobIncome.contracts);
  push(h.jobs, jobs);
  push(h.draw, s.power.draw);
  push(h.capacity, s.power.capacity);
  push(h.hottest, s.temps.reduce((a, t) => Math.max(a, t), BALANCE.heat.ambient));
}
