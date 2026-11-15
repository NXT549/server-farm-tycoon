// Command group 4.7 (docs/ARCHITECTURE.md Part 3, Phase 4): remote sites, autopilot switches, the Course, answering Founder's Calls.
// Ported from src/actions.ts: openSite, openSiteError, expandSite, expandSiteError, serviceSite, serviceSiteError, setSiteHost, setAutopilot, setCourse, setCourseError, answerCall.
// Legacy setSiteHost, setAutopilot and setCourse have no "game over / sold" guard, so their
// definitions take anyStatus: a bankrupt or sold company still accepts them, as it did.
import { AUTOPILOT_IDS, BALANCE, COURSE_IDS, type AutopilotId, type Course, type EraId, type LocationId, type TechId } from '../../content/index';
import { effectiveEra } from '../derived/mods';
import { touchMods } from '../ops/_rev';
import { addExp } from '../ops/exp';
import { addSite } from '../ops/sites';
import { hasTech } from '../queries/progression';
import { moduleCost, openLocations, siteOpenCost, siteServiceCost } from '../queries/sites';
import { callRule, resolveCall } from '../systems/story';
import type { Game, Reason, Site, World } from '../types/index';
import type { CommandDefs } from './def';

/** This group's commands. */
export type SitesCommand =
  /** Open a remote site at a location (one module, copying HQ's blueprint). */
  | { t: 'site.open'; location: LocationId }
  /** Add a module to a site. */
  | { t: 'site.expand'; site: number }
  /** Send a crew: the site's health back to full. */
  | { t: 'site.service'; site: number }
  /** Point a site at a live game, or at nothing (null). */
  | { t: 'site.host'; site: number; game: number | null }
  /** Switch a learned autopilot on or off. */
  | { t: 'autopilot.set'; id: AutopilotId; on: boolean }
  /** Set what the company optimises for. */
  | { t: 'course.set'; course: Course }
  /** Answer the pending Founder's Call with button 0 or 1. */
  | { t: 'call.answer'; choice: 0 | 1 };

/** Why this group's commands are refused. Each code replaces one legacy refusal string. */
export type SitesReasonCode =
  /** { era }: remote sites come with that era. */
  | 'sitesLocked'
  /** The location asked for is HQ's. */
  | 'hqThere'
  /** A site already runs at that location (or it is no location). */
  | 'siteThere'
  /** { need }: the price. */
  | 'noCash'
  | 'noSuchSite'
  /** The site is at full health. */
  | 'nothingToService'
  | 'noSuchGame'
  | 'noSuchAutopilot'
  /** { tech }: the autopilot's tech is not learned yet. */
  | 'autopilotNotLearned'
  /** From the always-on era autopilots can't be switched off. */
  | 'autopilotsStayOn'
  | 'noSuchCourse'
  /** { era }: the Course comes with that era. */
  | 'courseLocked'
  | 'alreadyCourse'
  /** { wait }: ticks until the Course can change again. */
  | 'courseTurning'
  /** No Founder's Call is pending. */
  | 'noCall'
  | 'noSuchAnswer';

/** What this group's commands report. The legacy actions return no warning or notice. */
export type SitesEvent = never;

const siteOf = (w: World, id: number): Site | undefined => w.sites.find((x) => x.id === id);
const DAY = BALANCE.time.ticksPerDay;

/** Legacy openSiteError, in its order. */
function openSiteReason(g: Game, location: LocationId): Reason | null {
  const w = g.world;
  if (!hasTech(w, 'sites')) return { code: 'sitesLocked', era: BALANCE.tech.sites.era as EraId };
  if (!openLocations(w).includes(location)) return { code: location === w.location ? 'hqThere' : 'siteThere' };
  const cost = siteOpenCost(w);
  if (w.cash < cost) return { code: 'noCash', need: cost };
  return null;
}

/** Legacy expandSiteError. */
function expandSiteReason(g: Game, id: number): Reason | null {
  const site = siteOf(g.world, id);
  if (!site) return { code: 'noSuchSite' };
  const cost = moduleCost(site);
  if (g.world.cash < cost) return { code: 'noCash', need: cost };
  return null;
}

/** Legacy serviceSiteError. */
function serviceSiteReason(g: Game, id: number): Reason | null {
  const site = siteOf(g.world, id);
  if (!site) return { code: 'noSuchSite' };
  const cost = siteServiceCost(site);
  if (cost <= 0) return { code: 'nothingToService' };
  if (g.world.cash < cost) return { code: 'noCash', need: cost };
  return null;
}

/** Legacy setCourseError. */
function courseReason(g: Game, course: Course): Reason | null {
  const w = g.world;
  if (!COURSE_IDS.includes(course)) return { code: 'noSuchCourse' };
  if (!hasTech(w, 'directives')) return { code: 'courseLocked', era: BALANCE.tech.directives.era as EraId };
  if (w.company.course === course) return { code: 'alreadyCourse' };
  const wait = w.company.courseSetAt + BALANCE.course.cooldownDays * DAY - w.tick;
  if (w.company.course !== null && wait > 0) return { code: 'courseTurning', wait };
  return null;
}

export const SITES_COMMANDS: CommandDefs<SitesCommand> = {
  'site.open': {
    check: (g, c) => openSiteReason(g, c.location),
    run(g, c) {
      g.world.cash -= siteOpenCost(g.world);
      addSite(g, c.location);
    },
  },
  'site.expand': {
    check: (g, c) => expandSiteReason(g, c.site),
    run(g, c) {
      const site = siteOf(g.world, c.site);
      // check found it, and nothing between check and run removes a site.
      if (!site) return;
      g.world.cash -= moduleCost(site);
      site.modules += 1;
    },
  },
  'site.service': {
    check: (g, c) => serviceSiteReason(g, c.site),
    run(g, c) {
      const site = siteOf(g.world, c.site);
      if (!site) return;
      g.world.cash -= siteServiceCost(site);
      site.health = 1;
      addExp(g.world, 'fixes', site.modules); // a crew's fixes teach Self-healing
    },
  },
  'site.host': {
    anyStatus: true,
    check(g, c) {
      if (!siteOf(g.world, c.site)) return { code: 'noSuchSite' };
      if (c.game !== null && !g.world.studio.games.some((x) => x.id === c.game)) return { code: 'noSuchGame' };
      return null;
    },
    run(g, c) {
      const site = siteOf(g.world, c.site);
      if (site) site.host = c.game;
    },
  },
  'autopilot.set': {
    anyStatus: true,
    check(g, c): Reason | null {
      if (!AUTOPILOT_IDS.includes(c.id)) return { code: 'noSuchAutopilot' };
      if (!hasTech(g.world, c.id as TechId)) return { code: 'autopilotNotLearned', tech: c.id };
      if (!c.on && effectiveEra(g.world) >= BALANCE.automation.alwaysOnEra) return { code: 'autopilotsStayOn' };
      return null;
    },
    run(g, c) {
      g.world.company.autopilots[c.id] = c.on;
    },
  },
  'course.set': {
    anyStatus: true,
    check: (g, c) => courseReason(g, c.course),
    run(g, c) {
      const w = g.world;
      w.company.course = c.course;
      w.company.courseSetAt = w.tick;
      touchMods(w); // the Course steers the modifiers
    },
  },
  'call.answer': {
    check(g, c) {
      const pending = g.world.story.call;
      if (!pending) return { code: 'noCall' };
      if (c.choice !== 0 && c.choice !== 1) return { code: 'noSuchAnswer' };
      // Legacy refuses with the same text when the pending call's rule is unknown (resolveCall finds none).
      if (!callRule(pending.id)) return { code: 'noCall' };
      return null;
    },
    run(g, c) {
      resolveCall(g, c.choice, g.world.tick);
    },
  },
};
