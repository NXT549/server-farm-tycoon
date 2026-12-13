// Achievement names and goals (rebuild step 7.2). Moved from src/sim/achievements.ts; the conditions live in
// core/queries/achievements.ts. Thresholds come from BALANCE so the words cannot drift from the rules. V22 (DESIGN
// §28.5.3): the studio's achievements are retired; old profiles still show them as earned, with the words they had.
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
  firstRelease: { name: 'Ship It', goal: 'Release your first game (retired)' },
  fiveStars: { name: 'Five Stars', goal: 'Get a game rated 90 or more (retired)' },
  goingViral: { name: 'Going Viral', goal: 'Reach 1,000 players in one game (retired)' },
  franchise: { name: 'Franchise', goal: 'Release a sequel (retired)' },
  householdName: { name: 'Household Name', goal: `Reach ${A.householdRep} reputation` },
  secondAct: { name: 'Second Act', goal: 'Found a second company' },
  fullFloor: { name: 'Full Floor', goal: `Expand the room to ${A.fullFloorCols} columns` },
  portfolio: { name: 'Portfolio', goal: 'Run 3 live games at once (retired)' },
  fanFavourite: { name: 'Fan Favourite', goal: 'Reach 10,000 studio fans (retired)' },
  hypeTrain: { name: 'Hype Train', goal: 'Launch a game with 80+ hype that lives up to it (retired)' },
  farAway: { name: 'Far Away', goal: 'Open a remote site' },
  handsOff: { name: 'Hands Off', goal: 'Learn every script' },
  gameOfTheYear: { name: 'Game of the Year', goal: 'Win Game of the Year at the Game Awards (retired)' },
  wellOiled: { name: 'Well Oiled', goal: `Service ${A.wellOiled} servers` },
  globetrotter: { name: 'Globetrotter', goal: 'Found a company in every location' },
  goodCredit: { name: 'Good Credit', goal: 'Pay off a bank loan' },
  offTheGrid: { name: 'Off the Grid', goal: `Run ${(A.offGridW / WATTS_PER_KW).toLocaleString('en-US')} kW or more for an hour without buying grid power` },
  silentRunning: { name: 'Silent Running', goal: `Reach the ${eraName(A.silentTier as EraId)} era without a worn-out server failing` },
  anchorTenant: { name: 'Anchor Tenant', goal: `Host your friend's MMO at ${formatPlain(A.anchorPlayers)} players` },
  loyalty: { name: 'Loyalty', goal: `Renew ${A.loyaltyRenewals} clients in one company` },
  fullHouse: { name: 'Full House', goal: `Fill every contract slot (${A.fullHouseSlots} or more) and serve every client` },
  machineLearning: { name: 'Machine Learning', goal: 'Host an AI training client' },
  helloCron: { name: 'Hello, Cron', goal: 'Learn your first script' },
  maxedOut: { name: 'Maxed Out', goal: `Get a script to level ${BALANCE.automation.maxLevel}` },
  lightsOut: { name: 'Lights Out', goal: `In ${eraName(LAST_ERA)}, every script at level ${BALANCE.automation.maxLevel}: a data centre nobody needs to enter` },
};
