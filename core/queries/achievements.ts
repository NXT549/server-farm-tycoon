// Profile achievements: pure conditions on the game, checked in the stats step in this order (the
// order they are announced in). Names and goals are app text. Ported from src/sim/achievements.ts. V22: the
// studio's retired (never earned again, RETIRED_ACHIEVEMENTS); four new ones are about clients and three about scripts.
import { ACHIEVEMENT_IDS, BALANCE, LOCATION_IDS, SCRIPT_IDS, type AchievementId } from '../../content/index';
import { derive } from '../derived/index';
import type { Game } from '../types/index';
import { allocate, anchorOf, anchorPlayers, placeOf, slotsUsed } from './contracts';

const A = BALANCE.achievements;
const MAX_LEVEL = BALANCE.automation.maxLevel;
const WIN = BALANCE.economy.winLifetime;
const MOVING_OUT_ERA = 3;
const AUTONOMY_ERA = 6;
/** Under a watt of grid power counts as none (floating-point leftovers). */
const NO_GRID_W = 1;
/** Second Act: a second company on the profile. */
const SECOND_RUN = 2;
const retired = (): boolean => false;

export const ACHIEVED: Readonly<Record<AchievementId, (g: Game) => boolean>> = {
  firstContract: (g) => g.world.contracts.completed >= 1,
  colocation: (g) => g.world.era >= MOVING_OUT_ERA,
  hyperscaler: (g) => g.world.era >= AUTONOMY_ERA,
  millionaire: (g) => g.world.lifetimeEarnings >= WIN,
  packed: (g) => derive(g).holders.some((e) => (e.slots?.length ?? 0) >= A.packedSlots && (e.slots ?? []).every((x) => x !== null)),
  cuttingEdge: (g) => derive(g).servers.some((p) => p.server.kind === 'blade'),
  shieldsUp: (g) => g.world.ddos.repelled >= 1,
  fortress: (g) => g.world.ddos.repelled >= A.fortress,
  firstRelease: retired,
  fiveStars: retired,
  goingViral: retired,
  franchise: retired,
  householdName: (g) => g.world.reputation >= A.householdRep,
  secondAct: (g) => g.profile.runs >= SECOND_RUN,
  fullFloor: (g) => g.world.room.cols >= A.fullFloorCols,
  portfolio: retired,
  fanFavourite: retired,
  hypeTrain: retired,
  farAway: (g) => g.world.sites.length >= 1,
  handsOff: (g) => SCRIPT_IDS.every((id) => g.world.automation.scripts[id].level > 0), // every script learned (V22)
  gameOfTheYear: retired,
  wellOiled: (g) => g.profile.serviced >= A.wellOiled,
  globetrotter: (g) => LOCATION_IDS.every((id) => g.profile.locations.includes(id)),
  goodCredit: (g) => g.world.bank.repaid >= 1,
  offTheGrid: (g) => g.world.power.draw >= A.offGridW && g.world.energy.last.gridW < NO_GRID_W,
  silentRunning: (g) => g.world.era >= A.silentTier && g.world.wear.failures === 0,
  anchorTenant: (g) => {
    const a = anchorOf(g.world);
    return !!a && anchorPlayers(a) >= A.anchorPlayers;
  },
  loyalty: (g) => g.world.progress.exp.renewals >= A.loyaltyRenewals,
  // Every slot taken (at least fullHouseSlots of them) and every client served this hour.
  fullHouse: (g) => {
    const slots = derive(g).mods.slots;
    if (slots < A.fullHouseSlots || slotsUsed(g.world) < slots) return false;
    return allocate(g).servedIds.length === g.world.contracts.active.length;
  },
  machineLearning: (g) => g.world.contracts.active.some((c) => c.type === 'ai' && placeOf(g, c.host) !== null),
  // The scripts (V22, DESIGN §28.5.3): the first learned, the first at its last level, and lights out.
  helloCron: (g) => SCRIPT_IDS.some((id) => g.world.automation.scripts[id].level > 0),
  maxedOut: (g) => SCRIPT_IDS.some((id) => g.world.automation.scripts[id].level >= MAX_LEVEL),
  lightsOut: (g) => g.world.automation.lightsOutAt !== null,
};

/** Achievement ids in the order they are checked. */
export const ACHIEVEMENT_ORDER: readonly AchievementId[] = ACHIEVEMENT_IDS;
