// Command group 4.8 (docs/ARCHITECTURE.md Part 3, Phase 4): the company and the profile: sell, found,
// abandon, skills, the tutorial, briefings, keep playing, debug.
// Ported from src/actions.ts: founderPointsFor, salePoints, nextPointAt (core/queries/company.ts),
// sellCompany, sellCompanyError, sell, buyPerk, buyPerkError, locationError, foundCompany,
// abandonCompany, setTutorialStep, completeTutorial, skipTutorial, restartTutorial, markBriefingSeen,
// keepPlaying and the eight debug actions. startNewCompany is createGame(seed) (core/create.ts), not a
// command: it makes a game, it does not change one. dismissHints and dismissTip are retired with the
// hints and tips (decisions RT2–RT4): no command replaces them.
//
// Most of these commands work whatever the company's status (anyStatus), as the legacy actions had no
// status guard: the skills, founding and the tutorial are what you do after a sale or a bankruptcy.
// Those that refuse on status do it in check, in the legacy order, with the legacy text's code.
import { BALANCE, LOCATION_IDS, TUTORIAL_STEPS, UPGRADE_IDS, perkParent, type EraId, type EventKind, type LocationId, type PerkId, type TechId, type TutorialStepId } from '../../content/index';
import { clone } from '../clone';
import { newWorld } from '../create';
import { derive } from '../derived/index';
import { MAX_ERA } from '../derived/mods';
import { touchMods } from '../ops/_rev';
import { enterNextEra } from '../ops/era';
import { syncPower } from '../ops/power';
import { perkPrice } from '../queries/prices';
import { moveCost } from '../queries/progressionActs';
import { betweenCompanies, perkReachable, salePoints } from '../queries/company';
import { rngInt } from '../rng';
import { warnDdos } from '../systems/ddos';
import { triggerEvent } from '../systems/events';
import type { Game, GameEvent, Reason } from '../types/index';
import type { CommandDefs } from './def';

/** The debug panel's actions (spec §12; DEV builds only, the host decides whether to send them). */
export type DebugOp =
  /** + BALANCE.ui.debugCash, lifetime earnings unchanged (decision L1). */
  | { op: 'addCash' }
  /** Every era's content usable now (effective era = the last). */
  | { op: 'unlockAll' }
  /** Into the next era, skipping its goals and price. */
  | { op: 'eraUp' }
  /** Every upgrade at its max level, free. */
  | { op: 'maxUpgrades' }
  /** + BALANCE.ui.debugPoints Founder Points. */
  | { op: 'addPoints' }
  /** Sell now, skipping the era check. */
  | { op: 'sellCompany' }
  /** Threat intel now, the attack in BALANCE.ddos.warnTicks. */
  | { op: 'ddos' }
  /** A random event now, through the scheduler's own code path. */
  | { op: 'event'; kind: EventKind };

/** This group's commands. One per legacy action; `debug` carries the eight debug actions. */
export type CompanyCommand =
  | { t: 'company.sell' }
  | { t: 'company.found'; location: LocationId }
  | { t: 'company.abandon'; seed: number }
  | { t: 'perk.buy'; id: PerkId }
  | { t: 'tutorial.set'; step: TutorialStepId }
  | { t: 'tutorial.complete' }
  | { t: 'tutorial.skip' }
  | { t: 'tutorial.restart' }
  | { t: 'briefing.seen'; era: EraId }
  | { t: 'keepPlaying' }
  | ({ t: 'debug' } & DebugOp);

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type CompanyReasonCode =
  /** 'Already sold'. */
  | 'alreadySold'
  /** `Reach ${eraLabel(era)} to sell the company`. */
  | 'sellNeedsEra'
  /** 'Sell the company first' (founding the next company). */
  | 'sellFirst'
  /** 'Unknown location'. */
  | 'unknownLocation'
  /** 'Skills are bought between companies'. */
  | 'perksBetweenCompanies'
  /** 'Already at max level' (a perk). */
  | 'perkMaxed'
  /** `Needs ${PERK_LABEL[parent]} first`. */
  | 'perkNeedsParent'
  /** `Not enough Founder Points (◆ ${need} needed)`. */
  | 'noFounderPoints'
  /** 'No such tutorial step'. */
  | 'noTutorialStep'
  /** 'Already in the last era' (debug). */
  | 'lastEra'
  /** 'Not in a running company' (debug sell). */
  | 'debugNotRunning';

/**
 * What this group's commands report. The legacy actions here returned no warning or notice of their
 * own: the debug DDoS and event triggers report through the tick's own events (ddos.warned,
 * event.heatwave, event.flicker, event.spike), which they push unchanged.
 */
export type CompanyEvent = never;

/** Legacy sell(): the profile banks the ◆ and the run's earnings; the company stops for good. */
function sell(g: Game): void {
  const w = g.world;
  g.profile.founderPoints += salePoints(g);
  g.profile.totalLifetime += w.lifetimeEarnings;
  w.status = 'sold';
  w.speed = 0;
}

/**
 * Replaces the World with a new company for the same profile: one more run, and a bankrupt run's
 * earnings join the profile total (a sold run added its own at the sale). The new World has its own
 * Derived cache (keyed by the World), so no revision counter needs bumping.
 */
function replaceWorld(g: Game, seed: number, location: LocationId, patents: readonly TechId[]): void {
  const p = g.profile;
  const wasSold = g.world.status === 'sold';
  const lifetime = g.world.lifetimeEarnings;
  p.runs += 1;
  if (!wasSold) p.totalLifetime += lifetime;
  g.world = newWorld(p, { seed, location, patents });
  syncPower(g);
}

function debugCheck(g: Game, c: DebugOp): Reason | null {
  if (c.op === 'eraUp' && g.world.era >= MAX_ERA) return { code: 'lastEra' };
  if (c.op === 'sellCompany' && betweenCompanies(g)) return { code: 'debugNotRunning' };
  return null;
}

function debugRun(g: Game, c: DebugOp, out: GameEvent[]): void {
  const w = g.world;
  switch (c.op) {
    case 'addCash':
      w.cash += BALANCE.ui.debugCash;
      return;
    case 'unlockAll':
      w.debug.unlockAll = true;
      touchMods(w);
      return;
    case 'eraUp': {
      // The move is free: hand over its price, then let the shared op take it back.
      w.cash += moveCost((w.era + 1) as EraId, derive(g).mods);
      enterNextEra(g);
      syncPower(g);
      return;
    }
    case 'maxUpgrades':
      for (const id of UPGRADE_IDS) w.progress.upgrades[id] = BALANCE.upgrades[id].max;
      touchMods(w);
      syncPower(g);
      return;
    case 'addPoints':
      g.profile.founderPoints += BALANCE.ui.debugPoints;
      return;
    case 'sellCompany':
      sell(g);
      return;
    case 'ddos':
      warnDdos(g, out, w.tick + BALANCE.ddos.warnTicks);
      return;
    case 'event':
      triggerEvent(g, c.kind, out);
      syncPower(g);
      return;
  }
}

export const COMPANY_COMMANDS: CommandDefs<CompanyCommand> = {
  /** Sell the company (decision RB1). The old World stays until the next is founded; it never ticks again. */
  'company.sell': {
    anyStatus: true,
    check(g): Reason | null {
      const w = g.world;
      if (w.status === 'bankrupt') return { code: 'companyBankrupt' };
      if (w.status === 'sold') return { code: 'alreadySold' };
      // The real era, not debug "Unlock all".
      if (w.era < BALANCE.rebirth.minTier) return { code: 'sellNeedsEra', era: BALANCE.rebirth.minTier };
      return null;
    },
    run: sell,
  },

  /**
   * Found the next company after a sale or bankruptcy (decision RB2). The seed comes from a copy of the
   * old company's main stream, so the same state always founds the same company (and the old stream is
   * left as it was). Patents carries learned buildings and servers over, each usable once its era is
   * reached (TE3); era systems are not carried.
   */
  'company.found': {
    anyStatus: true,
    check(g, c) {
      if (!betweenCompanies(g)) return { code: 'sellFirst' };
      if (!LOCATION_IDS.includes(c.location)) return { code: 'unknownLocation' };
      return null;
    },
    run(g, c) {
      const w = g.world;
      const seed = rngInt(clone(w.rng.main), 1, BALANCE.rebirth.seedMax);
      const keep = g.profile.perks.patents > 0 ? w.progress.tech.filter((id) => id in BALANCE.entities || id in BALANCE.servers) : [];
      replaceWorld(g, seed, c.location, keep);
    },
  },

  /**
   * Main menu "New game" while a profile exists: give up this company for a fresh one in Hometown,
   * keeping ◆ and perks (only "Delete save" wipes the profile). Earns no ◆, keeps no tech. The shell
   * picks the seed.
   */
  'company.abandon': {
    anyStatus: true,
    check: () => null,
    run(g, c) {
      replaceWorld(g, c.seed, 'hometown', []);
    },
  },

  /** The next level of a Founder Perk. Bought only between companies (decision RB4). */
  'perk.buy': {
    anyStatus: true,
    check(g, c): Reason | null {
      if (!betweenCompanies(g)) return { code: 'perksBetweenCompanies' };
      if (g.profile.perks[c.id] >= BALANCE.perks[c.id].max) return { code: 'perkMaxed' };
      const parent = perkParent(c.id);
      if (parent && !perkReachable(g, c.id)) return { code: 'perkNeedsParent', parent };
      const price = perkPrice(g, c.id);
      if (g.profile.founderPoints < price) return { code: 'noFounderPoints', need: price };
      return null;
    },
    run(g, c) {
      g.profile.founderPoints -= perkPrice(g, c.id);
      g.profile.perks[c.id] += 1;
      touchMods(g.world);
    },
  },

  /** Moves the tutorial to `step` (the overlay decides when). */
  'tutorial.set': {
    anyStatus: true,
    check: (_g, c) => (TUTORIAL_STEPS.includes(c.step) ? null : { code: 'noTutorialStep' }),
    run(g, c) {
      g.profile.onboarding.tutorialStep = c.step;
    },
  },

  /** Finished: the tutorial also counts as the Basement's briefing (DESIGN §25.7). */
  'tutorial.complete': {
    anyStatus: true,
    check: () => null,
    run(g) {
      const o = g.profile.onboarding;
      o.tutorialStep = null;
      if (!o.briefingsSeen.includes(1)) o.briefingsSeen.push(1);
    },
  },

  'tutorial.skip': {
    anyStatus: true,
    check: () => null,
    run(g) {
      g.profile.onboarding.tutorialStep = null;
    },
  },

  /** Menu "Replay tutorial": from the start; steps already done are passed over by the overlay. Running companies only. */
  'tutorial.restart': {
    check: () => null,
    run(g) {
      g.profile.onboarding.tutorialStep = TUTORIAL_STEPS[0];
    },
  },

  /** An era briefing was read: once per profile (DESIGN §25.7). */
  'briefing.seen': {
    anyStatus: true,
    check: () => null,
    run(g, c) {
      const seen = g.profile.onboarding.briefingsSeen;
      if (!seen.includes(c.era)) seen.push(c.era);
    },
  },

  /** The win screen's "keep going" after $1M (spec §10). */
  keepPlaying: {
    anyStatus: true,
    check: () => null,
    run(g) {
      g.world.win.keepPlaying = true;
    },
  },

  /** The debug panel (spec §12). Like the legacy debug actions, it works whatever the status, bar its sale. */
  debug: {
    anyStatus: true,
    check: debugCheck,
    run: debugRun,
  },
};
