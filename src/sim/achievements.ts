// Profile achievements (DESIGN §16.3). Pure predicates on the state; checked in stepStats after the
// tier-up, so the tick order is unchanged. Unlocked ids live in meta and survive rebirth.
import { BALANCE } from '../balance';
import { formatMoney } from '../format';
import { AUTOPILOT_IDS, LOCATION_IDS, type GameState } from '../state';
import { eraName } from './progression';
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
  | 'goingViral'
  | 'householdName'
  | 'secondAct'
  | 'fullFloor'
  // v0.6 (DESIGN §18.5)
  | 'wellOiled'
  | 'silentRunning'
  // v0.7 (DESIGN §19.3)
  | 'globetrotter'
  | 'goodCredit'
  // v0.8 (DESIGN §22.7)
  | 'offTheGrid'
  // v0.9 Game Studio (DESIGN §23.4); the rack-job ones (Model Citizen, Five Nines, Busted, Diversified) were retired
  | 'firstRelease'
  | 'fiveStars'
  | 'franchise'
  | 'portfolio'
  | 'fanFavourite'
  // v1.0 Live Ops (DESIGN §24)
  | 'hypeTrain'
  | 'gameOfTheYear'
  // v2.0 Eras (DESIGN §25)
  | 'farAway'
  | 'handsOff';

export interface AchievementDef {
  id: AchievementId;
  name: string;
  /** What to do, shown before it's unlocked too. */
  goal: string;
  done: (s: GameState) => boolean;
}

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'firstContract', name: 'Open for Business', goal: 'Complete your first contract', done: (s) => s.contractsCompleted >= 1 },
  { id: 'colocation', name: 'Moving Out', goal: `Reach the ${eraName(3)}`, done: (s) => s.tier >= 3 },
  { id: 'hyperscaler', name: 'It Runs Itself', goal: `Reach ${eraName(6)}`, done: (s) => s.tier >= 6 },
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
  { id: 'firstRelease', name: 'Ship It', goal: 'Release your first game', done: (s) => s.studio.games.length + s.studio.past.length >= 1 },
  { id: 'fiveStars', name: 'Five Stars', goal: `Get a game rated ${A.fiveStars} or more`, done: (s) => s.studio.games.some((g) => g.sentiment >= A.fiveStars) },
  { id: 'goingViral', name: 'Going Viral', goal: `Reach ${A.viralPlayers.toLocaleString('en-US')} players in one game`, done: (s) => s.studio.games.some((g) => g.players >= A.viralPlayers) },
  { id: 'franchise', name: 'Franchise', goal: 'Release a sequel', done: (s) => s.studio.games.some((g) => g.sequelOf !== undefined) },
  { id: 'householdName', name: 'Household Name', goal: `Reach ${A.householdRep} reputation`, done: (s) => s.reputation >= A.householdRep },
  { id: 'secondAct', name: 'Second Act', goal: 'Found a second company', done: (s) => s.meta.runs >= 2 },
  { id: 'fullFloor', name: 'Full Floor', goal: `Expand the room to ${A.fullFloorCols} columns`, done: (s) => s.roomCols >= A.fullFloorCols },
  { id: 'portfolio', name: 'Portfolio', goal: `Run ${A.portfolioGames} live games at once`, done: (s) => s.studio.games.length >= A.portfolioGames },
  { id: 'fanFavourite', name: 'Fan Favourite', goal: `Reach ${A.fanFavourite.toLocaleString('en-US')} studio fans`, done: (s) => s.studio.fans >= A.fanFavourite },
  // v1.0 Live Ops (DESIGN §24)
  { id: 'hypeTrain', name: 'Hype Train', goal: `Launch a game with ${A.hypeTrain}+ hype that lives up to it`, done: (s) => s.studio.games.some((g) => g.hype >= A.hypeTrain && !g.overhyped) },
  { id: 'farAway', name: 'Far Away', goal: 'Open a remote site', done: (s) => s.sites.length >= 1 },
  { id: 'handsOff', name: 'Hands Off', goal: 'Learn all four autopilots', done: (s) => AUTOPILOT_IDS.every((id) => s.tech.includes(id)) },
  { id: 'gameOfTheYear', name: 'Game of the Year', goal: 'Win Game of the Year at the Game Awards', done: (s) => s.studio.awards.some((a) => a.result === 'won') },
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
  { id: 'silentRunning', name: 'Silent Running', goal: `Reach the ${eraName(A.silentTier)} era without a worn-out server failing`, done: (s) => s.tier >= A.silentTier && s.wear.failures === 0 },
];

/** Unlocks every achievement whose condition is met now (once per profile). */
export function stepAchievements(d: GameState, ctx: TickCtx): void {
  for (const a of ACHIEVEMENTS) {
    if (d.meta.achievements.includes(a.id) || !a.done(d)) continue;
    d.meta.achievements.push(a.id);
    ctx.events.push({ type: 'toast', level: 'info', text: `🏆 Achievement: ${a.name} (${a.goal.charAt(0).toLowerCase()}${a.goal.slice(1)})` });
  }
}
