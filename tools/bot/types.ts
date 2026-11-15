// What the bot reports and how it is run (rebuild step 5.1, docs/ARCHITECTURE.md Part 3). The same shapes
// as tools/balance-sim.ts, so the report and the baseline read the same.
import type { LocationId, Role, TechId } from '../../content/index';
import type { Command, Game } from '../../core/index';

export interface Run {
  seed: number;
  /** 1 for the first company of the profile. */
  run: number;
  /** Tick each era was reached, index 0 = era 2. */
  tierAt: number[];
  /** Tick each tech was learned. */
  techAt: Partial<Record<TechId, number>>;
  firstServed?: number;
  firstFan?: number;
  firstPdu?: number;
  at25k?: number;
  at1M?: number;
  bankruptAt?: number;
  /** Tick the company was sold, and the ◆ it earned. */
  soldAt?: number;
  points: number;
  electricity: number;
  gross: number;
  upgradeSpend: number;
  /** Electricity, gross and upgrade spend up to $1M lifetime: the shares the targets mean (DESIGN §13.10). */
  at1MShares?: { electricity: number; upgrades: number; service: number; wornFailures: number; meanWear: number };
  serviceSpend: number;
  wornFailures: number;
  loans: number;
  energySavedAt1M?: number;
  electricityAt1M?: number;
  energySaved: number;
  batteries: number;
  solarLevel: number;
  gamesGross: number;
  marketingSpend: number;
  eventSpend: number;
  events: number;
  overhyped: number;
  awardsWon: number;
  awardsNominated: number;
  awardsYears: number;
  games: number;
  dlcs: number;
  updates: number;
  retired: number;
  fans: number;
  firstRelease?: number;
  /** Compute-hours by role over the run: installed (online) and used (contracts served, players served, dev work). */
  use: Record<Role, { installed: number; used: number }>;
  firstRackExpand?: number;
  ddosAttacks: number;
  ddosRepelled: number;
  payPerCompute: number[];
  endLifetime: number;
}

/** Called at the moments a golden trace takes a digest, and for every command the bot gets accepted. */
export interface BotWatch {
  /** A command the core accepted, in order. A swap the bot rolls back takes its commands back with it (rolledBack). */
  command?(c: Command, g: Game): void;
  /** The bot undid the last `n` accepted commands (a cooling swap whose second half failed). */
  rolledBack?(n: number): void;
  /** After every tick. */
  tick?(g: Game): void;
  /** After a company is sold, and after the next is founded. */
  sold?(g: Game): void;
  founded?(g: Game): void;
}

export interface BotOptions {
  days: number;
  /** Companies to play in a row; 1 = never sell. */
  runs: number;
  /** Sell once run lifetime reaches this (and the era allows it). */
  rebirthAt: number;
  /** Where every company is founded (DESIGN §19.1). */
  location?: LocationId;
  /** Borrow from the bank when the instalments look affordable (DESIGN §19.3). */
  loans?: boolean;
  /** Never buy Battery Banks or Rooftop Solar, to measure the tariff alone (DESIGN §22.7). */
  noEnergy?: boolean;
  /** Called once a day with the game, for debugging a seed. */
  trace?: (g: Game) => void;
  watch?: BotWatch;
}
