// The shape of a v12 save: the legacy GameState of game v2.0, frozen here so old saves can be read
// after src/ is gone. Until Decision 1 (M93) tests/parity/create.test.ts kept it assignable both ways
// with src/state.ts; src/ is frozen since, so the shape cannot drift. Item types (Entity, Contract, LiveGame, …) did not change in the
// rebuild, so they are the core's.
import type {
  AchievementId, AutopilotId, Course, ExpId, LocationId, PerkId, TechId, UpgradeId,
} from '../../../content/index';
import type {
  ActiveEvent, Cable, Contract, DdosActive, DdosIncoming, Entity, Loan, Offer, RngState, Site, Speed, Studio,
} from '../../../core/types/index';

export interface LegacyMeta {
  runs: number;
  founderPoints: number;
  perks: Record<PerkId, number>;
  totalLifetime: number;
  fastest1MTicks: number | null;
  wonEver: boolean;
  achievements: AchievementId[];
  serviced: number;
  locations: LocationId[];
}

export interface LegacyV12State {
  saveVersion: 12;
  tick: number;
  speed: Speed;
  rng: RngState;
  seed: number;
  location: LocationId;
  cash: number;
  lifetimeEarnings: number;
  reputation: number;
  roomCols: number;
  roomRows: number;
  expansions: number;
  entities: Entity[];
  cables: Cable[];
  temps: number[];
  offers: Offer[];
  offersRefreshAt: number;
  contracts: Contract[];
  contractsCompleted: number;
  power: { draw: number; capacity: number; overloaded: boolean; lastOverloadToastTick: number; fuseTicks: number };
  uptimeHistory: boolean[];
  day: { allServed: boolean; hadContract: boolean };
  incomeHistory: number[];
  events: { nextAt: number; active: ActiveEvent[]; log: { tick: number; text: string }[] };
  negativeCashTicks: number;
  lastHeatToastTick: number;
  tier: 1 | 2 | 3 | 4 | 5 | 6;
  tech: TechId[];
  exp: Record<ExpId, number>;
  upgrades: Record<UpgradeId, number>;
  meta: LegacyMeta;
  ddos: { nextAt: number; incoming: DdosIncoming | null; active: DdosActive | null; attacks: number; repelled: number; rng: RngState };
  bank: { loan: Loan | null; repaid: number };
  energy: { stored: number; gridW: number; solarW: number; batteryW: number; priceMult: number; lastBill: number; saved: number };
  studio: Studio & { rng: RngState };
  wear: { rng: RngState; failures: number; lastToastTick: number };
  company: { flagship: number | null; firstPlayer: string; course: Course | null; courseSetAt: number; autopilots: Record<AutopilotId, boolean>; patents: TechId[] };
  sites: Site[];
  story: { moments: string[]; call: { id: string; until: number } | null; calls: string[]; nextCallAt: number; rng: RngState };
  income: { contracts: number; games: number };
  flags: {
    gameOver: boolean;
    won: boolean;
    keepPlaying: boolean;
    hintsDismissed: boolean;
    /** v0.2 one-line tips, no longer shown. */
    tipsDismissed: ('progress' | 'upgrades' | 'sell' | 'jobs' | 'ddos' | 'wear')[];
    hints: { accepted: boolean; placedServer: boolean; unpaused: boolean };
    unlockAll: boolean;
    betweenRuns: boolean;
    tutorialStep: number | null;
    guidesSeen: string[];
    guidesOff: boolean;
  };
  nextId: number;
}
