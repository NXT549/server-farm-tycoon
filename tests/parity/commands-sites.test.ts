// Rebuild step 4.7 (docs/ARCHITECTURE.md Part 3, Phase 4): remote sites, autopilot switches, the
// Course and answering Founder's Calls. Every logged action of the group in every golden game, then
// every action on many bot days with every argument (valid and not) and on states built to reach
// each refusal branch of the legacy xError functions, is held to the legacy outcome by checkCommand.
// Each refusal's Reason is rendered back into the legacy English with the legacy tables, which proves
// the code carries what its text needs.
import { reasonText as appReasonText } from '../../app/text/en';
import { describe, expect, it } from 'vitest';
import type { Command, Reason } from '../../core/index';
import type { SitesReasonCode } from '../../core/commands/sites';
import { CALLS } from '../../core/systems/story';
import type { ActionResult } from '../../src/actions';
import * as actions from '../../src/actions';
import { BALANCE } from '../../src/balance';
import { TECH_LABEL } from '../../src/entities';
import { formatMoney } from '../../src/format';
import { tierDef } from '../../src/sim/modifiers';
import { AUTOPILOT_IDS, COURSE_IDS, LOCATION_IDS, type AutopilotId, type Course, type GameState, type LocationId, type TechId, type Tier } from '../../src/state';
import { GOLDEN, checkCommand, reasonOf, replayGolden, sampleDays } from './commands';

const TIMEOUT_MS = 600_000;
const DAY = BALANCE.time.ticksPerDay;

/** The legacy English for a Reason of this group (plus the shared status guard). */
// A call is asked once: forget any answer the bot already gave to this one before forcing it.
function forceCall(d: GameState, id: string): void {
  d.story.calls = d.story.calls.filter((x) => !x.startsWith(`${id}:`));
  d.story.call = { id, until: d.tick + DAY };
}

function reasonText(r: Reason): string {
  const code = r.code;
  switch (code) {
    case 'companyBankrupt':
      return 'Game over';
    case 'companySold':
      return 'The company has been sold';
    case 'sitesLocked':
      return `Remote sites open in the ${tierDef(Number(r.era) as Tier).name}`;
    case 'hqThere':
      return 'Your HQ is already there';
    case 'siteThere':
      return 'You already have a site there';
    case 'noCash':
      return `Not enough cash (${formatMoney(Number(r.need))} needed)`;
    case 'noSuchSite':
      return 'No such site';
    case 'nothingToService':
      return 'Nothing to service';
    case 'noSuchGame':
      return 'No such game';
    case 'noSuchAutopilot':
      return 'No such autopilot';
    case 'autopilotNotLearned':
      return `${TECH_LABEL[String(r.tech) as TechId]} isn't learned yet`;
    case 'autopilotsStayOn':
      return 'The company runs itself now: autopilots stay on';
    case 'noSuchCourse':
      return 'No such course';
    case 'courseLocked':
      return `The Course comes with ${tierDef(Number(r.era) as Tier).name}`;
    case 'alreadyCourse':
      return 'Already the course';
    case 'courseTurning':
      return `The company is still turning: ${Number(r.wait)}h`;
    case 'noCall':
      return 'No decision is waiting';
    case 'noSuchAnswer':
      return 'No such answer';
    default:
      return `(not a sites reason: ${code})`;
  }
}

/** A legacy action of the group and its arguments, as the core command. */
function toCommand(name: string, args: unknown[]): Command {
  switch (name) {
    case 'openSite':
      return { t: 'site.open', location: args[0] as LocationId };
    case 'expandSite':
      return { t: 'site.expand', site: args[0] as number };
    case 'serviceSite':
      return { t: 'site.service', site: args[0] as number };
    case 'setSiteHost':
      return { t: 'site.host', site: args[0] as number, game: args[1] as number | null };
    case 'setAutopilot':
      return { t: 'autopilot.set', id: args[0] as AutopilotId, on: args[1] as boolean };
    case 'setCourse':
      return { t: 'course.set', course: args[0] as Course };
    case 'answerCall':
      return { t: 'call.answer', choice: args[0] as 0 | 1 };
    default:
      throw new Error(`not a sites action: ${name}`);
  }
}

const NAMES = new Set(['openSite', 'expandSite', 'serviceSite', 'setSiteHost', 'setAutopilot', 'setCourse', 'answerCall']);
type Action = (s: GameState, ...args: unknown[]) => ActionResult;
const TABLE = actions as unknown as Record<string, Action>;

/** Every reason code the group can give, plus the shared status guard. */
const ALL_CODES: readonly (SitesReasonCode | 'companyBankrupt' | 'companySold')[] = [
  'companyBankrupt', 'companySold', 'sitesLocked', 'hqThere', 'siteThere', 'noCash', 'noSuchSite', 'nothingToService', 'noSuchGame',
  'noSuchAutopilot', 'autopilotNotLearned', 'autopilotsStayOn', 'noSuchCourse', 'courseLocked', 'alreadyCourse', 'courseTurning', 'noCall', 'noSuchAnswer',
];

/** Tallies what the cases reached, so the test can require every branch. */
class Tally {
  codes = new Map<string, number>();
  accepted = new Map<string, number>();
  unknownCallRule = 0;
  /** Legacy action → core, both outcomes and the reason text compared. */
  run(name: string, args: unknown[], before: GameState, legacy: ActionResult, at: string): void {
    const command = toCommand(name, args);
    const { result } = checkCommand(before, legacy, command, at);
    if (legacy.ok) {
      expect(result.ok && result.events, `${at}: events`).toEqual([]);
      this.accepted.set(name, (this.accepted.get(name) ?? 0) + 1);
      return;
    }
    const reason = reasonOf(result);
    expect(reasonText(reason), `${at}: reason text`).toBe(legacy.reason);
    expect(appReasonText(reason, command.t), `${at}: app text`).toBe(legacy.reason);
    this.codes.set(reason.code, (this.codes.get(reason.code) ?? 0) + 1);
    if (name === 'answerCall' && before.story.call && !CALLS.some((c) => c.id === before.story.call?.id)) this.unknownCallRule++;
  }
  /** Runs the legacy action on `s` and holds the core to it. */
  case(s: GameState, name: string, args: unknown[], at: string): void {
    const fn = TABLE[name];
    if (!fn) throw new Error(`no legacy action ${name}`);
    this.run(name, args, s, fn(s, ...args), `${at} ${name}(${JSON.stringify(args)})`);
  }
}

describe('sites commands: golden replay', () => {
  it(
    'every logged sites, autopilot, course and call action in every golden game matches the legacy outcome',
    () => {
      const tally = new Tally();
      for (const [key, sc] of Object.entries(GOLDEN)) {
        let i = 0;
        replayGolden(sc, (name, args, before, result) => tally.run(name, args, before, result, `${key} #${i++} tick ${before.tick} ${name}(${JSON.stringify(args)})`), NAMES);
      }
      // The bot plays every action of the group at least once across the golden games.
      for (const name of NAMES) expect(tally.accepted.get(name) ?? 0, `${name} accepted in the golden games`).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );
});

const edit = (s: GameState, f: (d: GameState) => void): GameState => {
  const d = structuredClone(s);
  f(d);
  return d;
};
const learnAll = (d: GameState): void => {
  for (const id of ['sites', 'directives', ...AUTOPILOT_IDS] as TechId[]) if (!d.tech.includes(id)) d.tech.push(id);
};
const BAD_ID = -1;

/** Every action of the group with many arguments on one state. */
function everyAction(t: Tally, s: GameState, at: string, full: boolean): void {
  for (const loc of [...LOCATION_IDS, 'mars']) t.case(s, 'openSite', [loc], at);
  const siteIds = [...s.sites.map((x) => x.id), BAD_ID, s.nextId];
  for (const id of siteIds) {
    t.case(s, 'expandSite', [id], at);
    t.case(s, 'serviceSite', [id], at);
  }
  const gameIds: (number | null)[] = [null, ...s.studio.games.map((g) => g.id), BAD_ID];
  for (const id of full ? siteIds : siteIds.slice(0, 1).concat(BAD_ID)) for (const game of full ? gameIds : gameIds.slice(0, 2).concat(BAD_ID)) t.case(s, 'setSiteHost', [id, game], at);
  for (const id of [...AUTOPILOT_IDS, 'autoNothing']) for (const on of [true, false]) t.case(s, 'setAutopilot', [id, on], at);
  for (const course of [...COURSE_IDS, 'drift']) t.case(s, 'setCourse', [course], at);
  for (const choice of [0, 1, 2]) t.case(s, 'answerCall', [choice], at);
}

/** One bot day turned into states that reach the refusal branches the bot rarely causes. */
function variants(s: GameState, i: number): [string, GameState][] {
  const call = CALLS[i % CALLS.length];
  const out: [string, GameState][] = [
    ['as played', s],
    ['broke', edit(s, (d) => (d.cash = 0))],
    [
      'learned, rich, worn sites',
      edit(s, (d) => {
        learnAll(d);
        d.cash = BALANCE.sites.openCost * BALANCE.sites.openGrowth ** (LOCATION_IDS.length + 1);
        for (const site of d.sites) site.health = 1 / (2 + (site.id % 3));
      }),
    ],
    [
      'learned, broke, worn sites',
      edit(s, (d) => {
        learnAll(d);
        d.cash = 1;
        for (const site of d.sites) site.health = 0;
      }),
    ],
    [
      'learned, rich, fresh sites',
      edit(s, (d) => {
        learnAll(d);
        d.cash = BALANCE.sites.openCost * BALANCE.sites.openGrowth ** (LOCATION_IDS.length + 1);
        for (const site of d.sites) site.health = 1;
      }),
    ],
    ['bankrupt', edit(s, (d) => (d.flags.gameOver = true))],
    ['sold', edit(s, (d) => (d.flags.betweenRuns = true))],
    [
      'turning',
      edit(s, (d) => {
        learnAll(d);
        d.company.course = COURSE_IDS[i % COURSE_IDS.length] ?? null;
        d.company.courseSetAt = d.tick - (i % (BALANCE.course.cooldownDays * DAY + 2));
      }),
    ],
    [
      'never set a course',
      edit(s, (d) => {
        learnAll(d);
        d.company.course = null;
        d.company.courseSetAt = d.tick;
      }),
    ],
  ];
  if (call) out.push([`call ${call.id}`, edit(s, (d) => forceCall(d, call.id))]);
  out.push(['unknown call', edit(s, (d) => (d.story.call = { id: 'noSuchCall', until: d.tick + DAY }))]);
  out.push(['unlock all', edit(s, (d) => (d.flags.unlockAll = true))]);
  return out;
}

describe('sites commands: synthetic coverage', () => {
  it(
    'every action, every argument, on bot days and their variants; every refusal branch is reached',
    () => {
      const tally = new Tally();
      const days = sampleDays(7);
      days.forEach((day, i) => {
        for (const [label, s] of variants(day, i)) everyAction(tally, s, `day ${i} (${label}, tick ${s.tick})`, label === 'as played');
      });
      for (const code of ALL_CODES) expect(tally.codes.get(code) ?? 0, `reason ${code} reached`).toBeGreaterThan(0);
      for (const name of NAMES) expect(tally.accepted.get(name) ?? 0, `${name} accepted`).toBeGreaterThan(0);
      // answerCall's second "No decision is waiting": a call is pending but its rule is unknown.
      expect(tally.unknownCallRule).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );

  it('every Founder\'s Call can be answered either way, with the same result as the legacy answer', () => {
    const tally = new Tally();
    const days = sampleDays(7).filter((s) => s.tier >= 2);
    for (const call of CALLS) {
      for (const choice of [0, 1]) {
        days.slice(0, 20).forEach((day, i) => {
          const s = edit(day, (d) => forceCall(d, call.id));
          tally.case(s, 'answerCall', [choice], `day ${i} call ${call.id}`);
        });
      }
    }
    expect(tally.accepted.get('answerCall') ?? 0).toBe(CALLS.length * 2 * Math.min(20, days.length));
  }, TIMEOUT_MS);
});
