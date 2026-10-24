// Profile achievements (DESIGN §16.3). Pure predicates on the state; checked in stepStats after the
// tier-up, so the tick order is unchanged. Unlocked ids live in meta and survive rebirth.
import { BALANCE } from '../balance';
import { formatMoney } from '../format';
import { LOCATION_IDS, rackJob, type GameState, type Job } from '../state';
import { rackCompute } from './contracts';
import type { TickCtx } from './tick';

const A = BALANCE.achievements;
const WIN = BALANCE.economy.winLifetime;

export type AchievementId =
  | 'firstContract'
  | 'colocation'
  | 'hyperscaler'
  | 'millionaire'
  | 'packed'
  | 'cuttingEdge'
  | 'shieldsUp'
  | 'fortress'
  | 'modelCitizen'
  | 'fiveNines'
  | 'goingViral'
  | 'busted'
  | 'householdName'
  | 'secondAct'
  | 'fullFloor'
  | 'diversified'
  // v0.6 (DESIGN §18.5)
  | 'wellOiled'
  | 'silentRunning'
  // v0.7 (DESIGN §19.3)
  | 'globetrotter'
  | 'goodCredit'
  // v0.8 (DESIGN §22.7)
  | 'offTheGrid';

export interface AchievementDef {
  id: AchievementId;
  name: string;
  /** What to do, shown before it's unlocked too. */
  goal: string;
  done: (s: GameState) => boolean;
}

/** Distinct jobs with online compute right now. */
function jobsRunning(s: GameState): number {
  const jobs = new Set<Job>();
  for (const e of s.entities) if (e.slots && rackCompute(s, e) > 0) jobs.add(rackJob(e));
  return jobs.size;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'firstContract', name: 'Open for Business', goal: 'Complete your first contract', done: (s) => s.contractsCompleted >= 1 },
  { id: 'colocation', name: 'Colocation', goal: 'Reach Tier 3', done: (s) => s.tier >= 3 },
  { id: 'hyperscaler', name: 'Hyperscaler', goal: 'Reach Tier 6', done: (s) => s.tier >= 6 },
  { id: 'millionaire', name: 'Millionaire', goal: `Earn ${formatMoney(WIN)} in one company`, done: (s) => s.lifetimeEarnings >= WIN },
  {
    id: 'packed',
    name: 'Packed',
    goal: `Fill a ${A.packedSlots}-slot rack`,
    done: (s) => s.entities.some((e) => (e.slots?.length ?? 0) >= A.packedSlots && (e.slots ?? []).every((x) => x !== null)),
  },
  { id: 'cuttingEdge', name: 'Cutting Edge', goal: 'Install a Blade Server', done: (s) => s.entities.some((e) => e.slots?.some((x) => x?.kind === 'blade')) },
  { id: 'shieldsUp', name: 'Shields Up', goal: 'Repel a DDoS attack', done: (s) => s.ddos.repelled >= 1 },
  { id: 'fortress', name: 'Fortress', goal: `Repel ${A.fortress} DDoS attacks in one company`, done: (s) => s.ddos.repelled >= A.fortress },
  { id: 'modelCitizen', name: 'Model Citizen', goal: 'Finish an AI training run', done: (s) => s.training.runs >= 1 },
  { id: 'fiveNines', name: 'Five Nines', goal: 'Run HFT Trading at its full multiplier', done: (s) => s.trading.streak >= BALANCE.trading.streakFull },
  { id: 'goingViral', name: 'Going Viral', goal: `Reach ${A.viralUsers.toLocaleString('en-US')} hosting users`, done: (s) => s.hosting.users >= A.viralUsers },
  { id: 'busted', name: 'Busted', goal: 'Get raided by the police', done: (s) => s.botfarm.raids >= 1 },
  { id: 'householdName', name: 'Household Name', goal: `Reach ${A.householdRep} reputation`, done: (s) => s.reputation >= A.householdRep },
  { id: 'secondAct', name: 'Second Act', goal: 'Found a second company', done: (s) => s.meta.runs >= 2 },
  { id: 'fullFloor', name: 'Full Floor', goal: `Expand the room to ${A.fullFloorCols} columns`, done: (s) => s.roomCols >= A.fullFloorCols },
  { id: 'diversified', name: 'Diversified', goal: `Run ${A.diversifiedJobs} different rack jobs at once`, done: (s) => jobsRunning(s) >= A.diversifiedJobs },
  { id: 'wellOiled', name: 'Well Oiled', goal: `Service ${A.wellOiled} servers`, done: (s) => s.meta.serviced >= A.wellOiled },
  { id: 'globetrotter', name: 'Globetrotter', goal: 'Found a company in every location', done: (s) => LOCATION_IDS.every((id) => s.meta.locations.includes(id)) },
  { id: 'goodCredit', name: 'Good Credit', goal: 'Pay off a bank loan', done: (s) => s.bank.repaid >= 1 },
  {
    id: 'offTheGrid',
    name: 'Off the Grid',
    goal: `Run ${(A.offGridW / 1000).toLocaleString('en-US')} kW or more for an hour without buying grid power`,
    // Under a watt of grid power counts as none (floating-point leftovers).
    done: (s) => s.power.draw >= A.offGridW && s.energy.gridW < 1,
  },
  { id: 'silentRunning', name: 'Silent Running', goal: `Reach Tier ${A.silentTier} without a worn-out server failing`, done: (s) => s.tier >= A.silentTier && s.wear.failures === 0 },
];

/** Unlocks every achievement whose condition is met now (once per profile). */
export function stepAchievements(d: GameState, ctx: TickCtx): void {
  for (const a of ACHIEVEMENTS) {
    if (d.meta.achievements.includes(a.id) || !a.done(d)) continue;
    d.meta.achievements.push(a.id);
    ctx.events.push({ type: 'toast', level: 'info', text: `🏆 Achievement: ${a.name} (${a.goal.charAt(0).toLowerCase()}${a.goal.slice(1)})` });
  }
}
