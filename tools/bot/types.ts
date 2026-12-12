// What the bot reports and how it is run (rebuild step 5.1, docs/ARCHITECTURE.md Part 3). The same shapes
// as tools/balance-sim.ts, so the report and the baseline read the same.
import type { LocationId, ScriptId, TechId } from '../../content/index';
import type { Command, Game, GameEvent } from '../../core/index';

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
  /** The first fan of any kind is firstFan (in v2.0 a Basement Box Fan); this is the first Fan Wall. */
  firstFanWall?: number;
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
  /** v2.1 (B15): era moves, sites opened and modules added; since M94 Research's signing fees and salaries. With upgrades, v2.0's money sink. */
  growthSpend: number;
  /** v3 (M96): the tick each project on the globe was started, in order (their prices are in growthSpend). */
  projectAt: number[];
  /** v3 (M94): Research's salaries and signing fees (also in growthSpend), people hired, all-nighters pulled. */
  research: { spend: number; spendAt1M?: number; hired: number; boosts: number; staffAtEnd: number; financeDone: number; byResearch: number };
  /** v2.1: the remote sites' part of the electricity bill (the rest is HQ's). */
  siteElectricity: number;
  siteElectricityAt1M?: number;
  /** Electricity, gross and upgrade spend up to $1M lifetime: the shares the targets mean (DESIGN §13.10). */
  at1MShares?: { electricity: number; sites: number; upgrades: number; growth: number; service: number; research: number; wornFailures: number; meanWear: number };
  serviceSpend: number;
  wornFailures: number;
  /** V22: servers failed from heat, clients that cancelled, and reputation when the run ends. */
  heatFailures: number;
  cancelled: number;
  endReputation: number;
  loans: number;
  energySavedAt1M?: number;
  electricityAt1M?: number;
  energySaved: number;
  batteries: number;
  solarLevel: number;
  /** V22 (M104): your friend's MMO's pay over the run, its largest size in compute, and the tick it was first hosted. */
  anchorGross: number;
  anchorPeak: number;
  anchorHosted?: number;
  /**
   * V22 (M105, DESIGN §28.3): when each script was learned, levels bought and their price, the fees paid, the chores
   * done and the share scripts did, per era (index 0 = the Basement), the automation level at the end and lights out.
   */
  scripts: {
    learnedAt: Partial<Record<ScriptId, number>>;
    levels: number;
    levelSpend: number;
    fees: number;
    chores: number[];
    byScripts: number[];
    automationAtEnd: number;
    lightsOutAt?: number;
  };
  /** Clients moved by the bot, renewals taken and contracts completed. */
  moves: number;
  renewals: number;
  completed: number;
  /** Hours with a client short of compute, and hours with a client that had nowhere to run. */
  shortHours: number;
  strandedHours: number;
  /** Compute-hours over the run: installed (online, HQ and sites) and used (served to clients, after overhead). */
  use: { installed: number; used: number };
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
  /** Called with every tick's events, for debugging a seed. */
  events?: (events: readonly GameEvent[], g: Game) => void;
  watch?: BotWatch;
}
