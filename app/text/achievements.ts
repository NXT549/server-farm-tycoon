// Achievement names and goals (rebuild step 7.2). Moved from src/sim/achievements.ts; the conditions live in
// core/systems/achievements.ts. Thresholds come from BALANCE so the words cannot drift from the rules.
import { BALANCE, type AchievementId, type EraId } from '../../content/index';
import { eraName } from './era';
import { formatMoney, formatPlain } from './format';

const A = BALANCE.achievements;
const WATTS_PER_KW = 1000; // unit conversion, not a tunable
const THIRD_ERA: EraId = 3;
const LAST_ERA: EraId = 6;

export interface AchievementText {
  name: string;
  /** What to do, shown before it's unlocked too. */
  goal: string;
}

export const ACHIEVEMENT_TEXT: Record<AchievementId, AchievementText> = {
  firstContract: { name: 'Open for Business', goal: 'Complete your first contract' },
  colocation: { name: 'Moving Out', goal: `Reach the ${eraName(THIRD_ERA)}` },
  hyperscaler: { name: 'It Runs Itself', goal: `Reach ${eraName(LAST_ERA)}` },
  millionaire: { name: 'Millionaire', goal: `Earn ${formatMoney(BALANCE.economy.winLifetime)} in one company` },
  packed: { name: 'Packed', goal: `Fill a ${A.packedSlots}-slot rack` },
  cuttingEdge: { name: 'Cutting Edge', goal: 'Install a Blade Server' },
  shieldsUp: { name: 'Shields Up', goal: 'Repel a DDoS attack' },
  fortress: { name: 'Fortress', goal: `Repel ${A.fortress} DDoS attacks in one company` },
  firstRelease: { name: 'Ship It', goal: 'Release your first game' },
  fiveStars: { name: 'Five Stars', goal: `Get a game rated ${A.fiveStars} or more` },
  goingViral: { name: 'Going Viral', goal: `Reach ${formatPlain(A.viralPlayers)} players in one game` },
  franchise: { name: 'Franchise', goal: 'Release a sequel' },
  householdName: { name: 'Household Name', goal: `Reach ${A.householdRep} reputation` },
  secondAct: { name: 'Second Act', goal: 'Found a second company' },
  fullFloor: { name: 'Full Floor', goal: `Expand the room to ${A.fullFloorCols} columns` },
  portfolio: { name: 'Portfolio', goal: `Run ${A.portfolioGames} live games at once` },
  fanFavourite: { name: 'Fan Favourite', goal: `Reach ${formatPlain(A.fanFavourite)} studio fans` },
  hypeTrain: { name: 'Hype Train', goal: `Launch a game with ${A.hypeTrain}+ hype that lives up to it` },
  farAway: { name: 'Far Away', goal: 'Open a remote site' },
  handsOff: { name: 'Hands Off', goal: 'Learn all four autopilots' },
  gameOfTheYear: { name: 'Game of the Year', goal: 'Win Game of the Year at the Game Awards' },
  wellOiled: { name: 'Well Oiled', goal: `Service ${A.wellOiled} servers` },
  globetrotter: { name: 'Globetrotter', goal: 'Found a company in every location' },
  goodCredit: { name: 'Good Credit', goal: 'Pay off a bank loan' },
  offTheGrid: { name: 'Off the Grid', goal: `Run ${(A.offGridW / WATTS_PER_KW).toLocaleString('en-US')} kW or more for an hour without buying grid power` },
  silentRunning: { name: 'Silent Running', goal: `Reach the ${eraName(A.silentTier as EraId)} era without a worn-out server failing` },
};
