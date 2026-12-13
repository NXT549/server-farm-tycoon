// Id lists and the id types derived from them. content/ is the leaf layer (AGENT.md RB-L1), so the
// unions live here and core/types imports them. Order matters: several lists are iterated by the sim
// and the UI, and tests/core/balance-parity.test.ts pins each one to the legacy list in src/state.ts.
import { BALANCE } from './balance/index';

export const ENTITY_KINDS = ['rack', 'shelf', 'fanWall', 'boxFan', 'crac', 'pdu', 'ups', 'substation', 'chiller', 'firewall', 'battery', 'netSwitch'] as const;
export type EntityKind = (typeof ENTITY_KINDS)[number];
export const SERVER_KINDS = ['tower', 'basic', 'pro', 'blade'] as const;
export type ServerKind = (typeof SERVER_KINDS)[number];
/** Anything the player can build or rack. */
export type ItemKind = EntityKind | ServerKind;
export const SERVER_STATUSES = ['online', 'tripped', 'restarting', 'failed', 'repairing'] as const;
export type ServerStatus = (typeof SERVER_STATUSES)[number];
export const EVENT_KINDS = ['heatwave', 'flicker', 'spike'] as const;
export type EventKind = (typeof EVENT_KINDS)[number];

/** Server builds: every server in a rack shares the rack's parts. */
export const PART_SLOTS = ['cpu', 'mem', 'accel', 'psu'] as const;
export type PartSlot = (typeof PART_SLOTS)[number];
export const CPU_IDS = ['standard', 'highClock', 'manyCore'] as const;
export type CpuId = (typeof CPU_IDS)[number];
export const MEM_IDS = ['standard', 'highMem'] as const;
export type MemId = (typeof MEM_IDS)[number];
export const ACCEL_IDS = ['none', 'gpu'] as const;
export type AccelId = (typeof ACCEL_IDS)[number];
export const PSU_IDS = ['standard', 'titanium'] as const;
export type PsuId = (typeof PSU_IDS)[number];
export interface ServerBuild {
  cpu: CpuId;
  mem: MemId;
  accel: AccelId;
  psu: PsuId;
}
/** All Standard: the identity build (a missing build means this). */
export const DEFAULT_BUILD: Readonly<ServerBuild> = { cpu: 'standard', mem: 'standard', accel: 'none', psu: 'standard' };

/** Hosting clients (V22, DESIGN §28.2.4), in the order the board and the Handbook list them. */
export const CLIENT_TYPES = ['web', 'game', 'streaming', 'research', 'fintech', 'ai'] as const;
export type ClientType = (typeof CLIENT_TYPES)[number];

/** The six eras, 1 = Basement … 6 = Autonomy (the legacy state calls this `tier`). */
export const ERA_IDS = [1, 2, 3, 4, 5, 6] as const;
export type EraId = (typeof ERA_IDS)[number];

/** Tech learned from doing. */
export type TechId = keyof typeof BALANCE.tech;
export const TECH_IDS = Object.keys(BALANCE.tech) as TechId[];
/**
 * Experience counters that teach tech and meet era goals. V22 (DESIGN §28.4): peakLoad is the most compute served at
 * once, contracts the clients who completed or renewed, and the rest count the chores a script will take over.
 */
export const EXP_IDS = [
  'overloads', 'hotHours', 'flickers', 'attacks', 'computeHours', 'peakTariffHours', 'batteries',
  'peakLoad', 'contracts', 'repairs', 'services', 'accepted', 'moves', 'renewals', 'serversAdded', 'siteServices', 'scriptLevels',
] as const;
export type ExpId = (typeof EXP_IDS)[number];

/** Autonomy: what the company optimises for (V22, DESIGN §28.5.1). */
export const COURSE_IDS = ['growth', 'efficiency', 'reliability', 'margin'] as const;
export type Course = (typeof COURSE_IDS)[number];
/** Scripts (V22, DESIGN §28.3), in the order the Automation program lists them and the runner runs them. */
export type ScriptId = keyof typeof BALANCE.scripts;
export const SCRIPT_IDS = Object.keys(BALANCE.scripts) as ScriptId[];
/** The chores scripts take over: the counters Hands-off adds up (DESIGN §28.3). A renewal accepted is an `accepted` too. */
export const CHORE_IDS = ['repairs', 'services', 'accepted', 'moves', 'serversAdded', 'siteServices'] as const satisfies readonly ExpId[];
export type ChoreId = (typeof CHORE_IDS)[number];

/** Research (V21, DESIGN §27.8.2): the three queues a researcher works on, in the order the program shows them. */
export const QUEUE_IDS = ['hardware', 'operations', 'finance'] as const;
export type QueueId = (typeof QUEUE_IDS)[number];
/** Tech research can teach: every tech learned from doing. */
export type ResearchTech = keyof typeof BALANCE.research.hours;
/** Studies only research teaches, each once per company. */
export type FinanceId = keyof typeof BALANCE.research.finance;
export const FINANCE_IDS = Object.keys(BALANCE.research.finance) as FinanceId[];
/** Anything a queue can hold: tech, a script (V22, §28.3) or a finance study. */
export type StudyId = ResearchTech | ScriptId | FinanceId;
export const STUDY_IDS = [...Object.keys(BALANCE.research.hours), ...SCRIPT_IDS, ...FINANCE_IDS] as StudyId[];

/** Projects on the globe (V21, DESIGN §27.8.4), in the order they open and the bot builds them. */
export type InfraId = keyof typeof BALANCE.infra;
export const INFRA_IDS = Object.keys(BALANCE.infra) as InfraId[];

export const UPGRADE_IDS = ['psu', 'aisles', 'solar', 'overclock', 'energy', 'bulk', 'oncall', 'sales', 'accounts', 'filtering'] as const;
export type UpgradeId = (typeof UPGRADE_IDS)[number];
export const PERK_IDS = [
  'seed', 'investors', 'bulkDeals', 'ventureFund', 'goldenParachute',
  'grid', 'greenEnergy', 'prefab', 'siliconPartners', 'coolingResearch',
  'brand', 'fastTrack', 'office', 'patents', 'slaGrace',
  'autoMaint', 'hardened', 'insurance', 'headStart',
] as const;
export type PerkId = (typeof PERK_IDS)[number];

/** Profile achievements, in the order the sim checks (and so announces) them. */
export const ACHIEVEMENT_IDS = [
  'firstContract', 'colocation', 'hyperscaler', 'millionaire', 'packed', 'cuttingEdge', 'shieldsUp', 'fortress', 'firstRelease',
  'fiveStars', 'goingViral', 'franchise', 'householdName', 'secondAct', 'fullFloor', 'portfolio', 'fanFavourite', 'hypeTrain',
  'farAway', 'handsOff', 'gameOfTheYear', 'wellOiled', 'globetrotter', 'goodCredit', 'offTheGrid', 'silentRunning',
  'anchorTenant', 'loyalty', 'fullHouse', 'machineLearning', 'helloCron', 'maxedOut', 'lightsOut',
] as const;
/** Achievements about the retired studio (V22): shown as earned in old profiles, never earned again. */
export const RETIRED_ACHIEVEMENTS: readonly AchievementId[] = ['firstRelease', 'fiveStars', 'goingViral', 'franchise', 'portfolio', 'fanFavourite', 'hypeTrain', 'gameOfTheYear'];
export type AchievementId = (typeof ACHIEVEMENT_IDS)[number];

export const LOCATION_IDS = ['hometown', 'nordic', 'desert', 'metro'] as const;
export type LocationId = (typeof LOCATION_IDS)[number];

/** The calendar (DESIGN §24.2): holidays are traffic peaks for web and streaming clients since V22. */
export const SEASON_IDS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASON_IDS)[number];
export const HOLIDAY_IDS = ['summerSale', 'winterHolidays'] as const;
export type HolidayId = (typeof HOLIDAY_IDS)[number];
