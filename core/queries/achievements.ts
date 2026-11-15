// Profile achievements: pure conditions on the game, checked in the stats step in this order (the
// order they are announced in). Names and goals are app text. Ported from src/sim/achievements.ts.
import { ACHIEVEMENT_IDS, AUTOPILOT_IDS, BALANCE, LOCATION_IDS, type AchievementId } from '../../content/index';
import { derive } from '../derived/index';
import type { Game } from '../types/index';

const A = BALANCE.achievements;
const WIN = BALANCE.economy.winLifetime;
const MOVING_OUT_ERA = 3;
const AUTONOMY_ERA = 6;
/** Under a watt of grid power counts as none (floating-point leftovers). */
const NO_GRID_W = 1;
/** Second Act: a second company on the profile. */
const SECOND_RUN = 2;

export const ACHIEVED: Readonly<Record<AchievementId, (g: Game) => boolean>> = {
  firstContract: (g) => g.world.contracts.completed >= 1,
  colocation: (g) => g.world.era >= MOVING_OUT_ERA,
  hyperscaler: (g) => g.world.era >= AUTONOMY_ERA,
  millionaire: (g) => g.world.lifetimeEarnings >= WIN,
  packed: (g) => derive(g).holders.some((e) => (e.slots?.length ?? 0) >= A.packedSlots && (e.slots ?? []).every((x) => x !== null)),
  cuttingEdge: (g) => derive(g).servers.some((p) => p.server.kind === 'blade'),
  shieldsUp: (g) => g.world.ddos.repelled >= 1,
  fortress: (g) => g.world.ddos.repelled >= A.fortress,
  firstRelease: (g) => g.world.studio.games.length + g.world.studio.past.length >= 1,
  fiveStars: (g) => g.world.studio.games.some((x) => x.sentiment >= A.fiveStars),
  goingViral: (g) => g.world.studio.games.some((x) => x.players >= A.viralPlayers),
  franchise: (g) => g.world.studio.games.some((x) => x.sequelOf !== undefined),
  householdName: (g) => g.world.reputation >= A.householdRep,
  secondAct: (g) => g.profile.runs >= SECOND_RUN,
  fullFloor: (g) => g.world.room.cols >= A.fullFloorCols,
  portfolio: (g) => g.world.studio.games.length >= A.portfolioGames,
  fanFavourite: (g) => g.world.studio.fans >= A.fanFavourite,
  hypeTrain: (g) => g.world.studio.games.some((x) => x.hype >= A.hypeTrain && !x.overhyped),
  farAway: (g) => g.world.sites.length >= 1,
  handsOff: (g) => AUTOPILOT_IDS.every((id) => g.world.progress.tech.includes(id)),
  gameOfTheYear: (g) => g.world.studio.awards.some((a) => a.result === 'won'),
  wellOiled: (g) => g.profile.serviced >= A.wellOiled,
  globetrotter: (g) => LOCATION_IDS.every((id) => g.profile.locations.includes(id)),
  goodCredit: (g) => g.world.bank.repaid >= 1,
  offTheGrid: (g) => g.world.power.draw >= A.offGridW && g.world.energy.last.gridW < NO_GRID_W,
  silentRunning: (g) => g.world.era >= A.silentTier && g.world.wear.failures === 0,
};

/** Achievement ids in the order they are checked. */
export const ACHIEVEMENT_ORDER: readonly AchievementId[] = ACHIEVEMENT_IDS;
