// Rebuild step 4.8 (docs/ARCHITECTURE.md Part 3, Phase 4): the company and profile group (company.sell /
// found / abandon, perk.buy, tutorial.*, briefing.seen, keepPlaying, debug) against the legacy sellCompany,
// foundCompany, abandonCompany, buyPerk, the tutorial actions, markBriefingSeen, keepPlaying and the eight
// debug actions. Cases: every such action in the golden games (the bot-rebirth games sell, buy skills and
// found), then every action and argument on sampled bot days and on sold, bankrupt, rich and poor variants.
// Refusals are rendered back into the legacy English and must match it.
import { reasonText as appReasonText } from '../../app/text/en';
import { describe, expect, it } from 'vitest';
import { ERA_IDS, EVENT_KINDS, LOCATION_IDS, PERK_IDS, TUTORIAL_STEPS, type EraId, type LocationId, type PerkId, type TutorialStepId } from '../../content/index';
import type { ApplyResult, Command, Reason } from '../../core/index';
import * as actions from '../../src/actions';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import { apply, hashState } from '../../core/index';
import { BALANCE } from '../../src/balance';
import { PERK_LABEL } from '../../src/entities';
import { eraLabel } from '../../src/sim/progression';
import type { GameState, Tier } from '../../src/state';
import { GOLDEN, checkCommand, reasonOf, replayGolden, sampleDays } from './commands';
import { withoutDropped } from './helpers';

const TIMEOUT_MS = 600_000;
const NAMES = new Set(['sellCompany', 'buyPerk', 'foundCompany', 'setTutorialStep', 'completeTutorial', 'skipTutorial', 'restartTutorial', 'markBriefingSeen', 'keepPlaying']);
const EVERY = 6;
const SEEDS = [1, 7, 123456];

// ---- the legacy English, from the codes ----

function reasonText(r: Reason): string {
  switch (r.code) {
    case 'companyBankrupt':
      return 'Game over';
    case 'companySold':
      return 'The company has been sold';
    case 'alreadySold':
      return 'Already sold';
    case 'sellNeedsEra':
      return `Reach ${eraLabel(r.era as Tier)} to sell the company`;
    case 'sellFirst':
      return 'Sell the company first';
    case 'unknownLocation':
      return 'Unknown location';
    case 'perksBetweenCompanies':
      return 'Skills are bought between companies';
    case 'perkMaxed':
      return 'Already at max level';
    case 'perkNeedsParent':
      return `Needs ${PERK_LABEL[r.parent as PerkId]} first`;
    case 'noFounderPoints':
      return `Not enough Founder Points (◆ ${String(r.need)} needed)`;
    case 'noTutorialStep':
      return 'No such tutorial step';
    case 'lastEra':
      return 'Already in the last era';
    case 'debugNotRunning':
      return 'Not in a running company';
    default:
      return `unrendered reason ${r.code}`;
  }
}

// ---- running one case ----

const seen = new Map<string, number>();
const note = (key: string) => seen.set(key, (seen.get(key) ?? 0) + 1);

/** The first legacy toast of a debug event, as the core event that replaces it. */
function eventOfWarning(text: string): string {
  if (text.startsWith('Heatwave')) return 'event.heatwave';
  if (text.startsWith('UPS absorbed') || text.startsWith('Power flicker')) return 'event.flicker';
  if (text.startsWith('Traffic spike')) return 'event.spike';
  return 'ddos.warned';
}

function commandFor(name: string, args: unknown[]): Command {
  switch (name) {
    case 'sellCompany':
      return { t: 'company.sell' };
    case 'buyPerk':
      return { t: 'perk.buy', id: args[0] as PerkId };
    case 'foundCompany':
      return { t: 'company.found', location: (args[0] ?? 'hometown') as LocationId };
    case 'setTutorialStep':
      return { t: 'tutorial.set', step: TUTORIAL_STEPS[args[0] as number] as TutorialStepId };
    case 'completeTutorial':
      return { t: 'tutorial.complete' };
    case 'skipTutorial':
      return { t: 'tutorial.skip' };
    case 'restartTutorial':
      return { t: 'tutorial.restart' };
    case 'markBriefingSeen':
      return { t: 'briefing.seen', era: args[0] as EraId };
    case 'keepPlaying':
      return { t: 'keepPlaying' };
  }
  throw new Error(`not a company action: ${name}`);
}

function legacyRun(s: GameState, c: Command): actions.ActionResult {
  switch (c.t) {
    case 'company.sell':
      return actions.sellCompany(s);
    case 'perk.buy':
      return actions.buyPerk(s, c.id);
    case 'company.found':
      return actions.foundCompany(s, c.location);
    case 'tutorial.set':
      return actions.setTutorialStep(s, TUTORIAL_STEPS.indexOf(c.step));
    case 'tutorial.complete':
      return actions.completeTutorial(s);
    case 'tutorial.skip':
      return actions.skipTutorial(s);
    case 'tutorial.restart':
      return actions.restartTutorial(s);
    case 'briefing.seen':
      return actions.markBriefingSeen(s, c.era);
    case 'keepPlaying':
      return actions.keepPlaying(s);
    case 'company.abandon':
      return { ok: true, state: actions.abandonCompany(s, c.seed) };
    case 'debug':
      switch (c.op) {
        case 'addCash':
          return actions.debugAddCash(s);
        case 'unlockAll':
          return actions.debugUnlockAll(s);
        case 'eraUp':
          return actions.debugTierUp(s);
        case 'maxUpgrades':
          return actions.debugMaxUpgrades(s);
        case 'addPoints':
          return actions.debugAddPoints(s);
        case 'sellCompany':
          return actions.debugSellCompany(s);
        case 'ddos':
          return actions.debugDdos(s);
        case 'event':
          return actions.debugTriggerEvent(s, c.kind);
      }
  }
  throw new Error(`not a company command: ${c.t}`);
}

function compare(before: GameState, legacy: actions.ActionResult, c: Command, at: string): ApplyResult {
  const { result } = checkCommand(before, legacy, c, at);
  if (legacy.ok) {
    if (!result.ok) throw new Error(`${at}: refused`);
    expect(legacy.notice, `${at}: notice`).toBeUndefined();
    if (c.t === 'debug' && (c.op === 'ddos' || c.op === 'event')) {
      // The debug triggers report through the tick's own events: the first one stands for the toast.
      const first = result.events[0];
      expect(first?.t, `${at}: event`).toBe(legacy.warning === undefined ? undefined : eventOfWarning(legacy.warning));
    } else {
      expect(legacy.warning, `${at}: warning`).toBeUndefined();
      expect(result.events, `${at}: events`).toEqual([]);
    }
    note(`${c.t}${c.t === 'debug' ? `.${c.op}` : ''}:ok`);
    for (const e of result.events) note(`event:${e.t}`);
  } else {
    const r = reasonOf(result);
    expect(reasonText(r), `${at}: reason text`).toBe(legacy.reason);
    expect(appReasonText(r, c.t), `${at}: app text`).toBe(legacy.reason);
    note(`${c.t}${c.t === 'debug' ? `.${c.op}` : ''}:${r.code}`);
  }
  return result;
}

function check(s: GameState, c: Command, at: string): void {
  compare(s, legacyRun(s, c), c, at);
}

// ---- building cases ----

function edit(s: GameState, f: (d: GameState) => void): GameState {
  const d = structuredClone(s);
  f(d);
  return d;
}

/** Every action of the group with every argument on `s`. */
function everything(s: GameState, at: string): void {
  check(s, { t: 'company.sell' }, `${at} sell`);
  for (const location of LOCATION_IDS) check(s, { t: 'company.found', location }, `${at} found ${location}`);
  check(s, { t: 'company.found', location: 'nowhere' as LocationId }, `${at} found unknown`);
  for (const id of PERK_IDS) check(s, { t: 'perk.buy', id }, `${at} perk ${id}`);
  for (const step of TUTORIAL_STEPS) check(s, { t: 'tutorial.set', step }, `${at} tutorial ${step}`);
  check(s, { t: 'tutorial.complete' }, `${at} tutorial complete`);
  check(s, { t: 'tutorial.skip' }, `${at} tutorial skip`);
  check(s, { t: 'tutorial.restart' }, `${at} tutorial restart`);
  for (const era of ERA_IDS) check(s, { t: 'briefing.seen', era }, `${at} briefing ${era}`);
  check(s, { t: 'keepPlaying' }, `${at} keepPlaying`);
  for (const seed of SEEDS) check(s, { t: 'company.abandon', seed }, `${at} abandon ${seed}`);
  for (const op of ['addCash', 'unlockAll', 'eraUp', 'maxUpgrades', 'addPoints', 'sellCompany', 'ddos'] as const) check(s, { t: 'debug', op }, `${at} debug ${op}`);
  for (const kind of EVENT_KINDS) check(s, { t: 'debug', op: 'event', kind }, `${at} debug event ${kind}`);
}

/** Variants that reach the between-companies refusals the bot's days never are. */
function variants(s: GameState, i: number): [string, GameState][] {
  const perks = (d: GameState, level: number): void => {
    for (const id of PERK_IDS) d.meta.perks[id] = Math.min(level, BALANCE.perks[id].max);
  };
  return [
    ['as played', s],
    ['high tier', edit(s, (d) => (d.tier = BALANCE.progression.eras.length as Tier))],
    [
      'sold, rich',
      edit(s, (d) => {
        d.flags.betweenRuns = true;
        d.meta.founderPoints = 1e6;
        d.tier = Math.max(d.tier, BALANCE.rebirth.minTier) as Tier;
      }),
    ],
    [
      'sold, poor, some skills',
      edit(s, (d) => {
        d.flags.betweenRuns = true;
        d.meta.founderPoints = i % 4;
        perks(d, i % 3);
      }),
    ],
    [
      'bankrupt, rich, patents',
      edit(s, (d) => {
        d.flags.gameOver = true;
        d.meta.founderPoints = 1e6;
        d.meta.perks.patents = 1;
      }),
    ],
    [
      'sold, every skill maxed',
      edit(s, (d) => {
        d.flags.betweenRuns = true;
        d.meta.founderPoints = 1e9;
        for (const id of PERK_IDS) d.meta.perks[id] = BALANCE.perks[id].max;
      }),
    ],
    ['in the tutorial', edit(s, (d) => (d.flags.tutorialStep = i % TUTORIAL_STEPS.length))],
    ['tutorial over', edit(s, (d) => (d.flags.tutorialStep = null))],
    ['no spike target', edit(s, (d) => (d.contracts = []))],
  ];
}

describe('company commands: golden replay', () => {
  for (const [key, sc] of Object.entries(GOLDEN)) {
    it(
      `${key}: every logged company, skill and tutorial action`,
      () => {
        let calls = 0;
        replayGolden(
          sc,
          (name, args, before, result) => {
            calls += 1;
            compare(before, result, commandFor(name, args), `${key} #${calls} ${name}(${JSON.stringify(args)})`);
          },
          NAMES,
        );
        if (sc.name === 'bot-rebirth') expect(calls).toBeGreaterThan(0);
      },
      TIMEOUT_MS,
    );
  }
});

describe('company commands: sampled states', () => {
  it(
    'every action and argument on bot days and their variants; every refusal is reached',
    () => {
      sampleDays(EVERY).forEach((day, i) => {
        variants(day, i).forEach(([label, v]) => everything(v, `day ${i} ${label}`));
        everything(edit(day, (d) => (d.flags.gameOver = true)), `day ${i} bankrupt`);
      });
      const accepted = [
        'company.sell', 'company.found', 'company.abandon', 'perk.buy', 'tutorial.set', 'tutorial.complete', 'tutorial.skip', 'tutorial.restart', 'briefing.seen', 'keepPlaying', 'debug.addCash', 'debug.unlockAll', 'debug.eraUp',
        'debug.maxUpgrades', 'debug.addPoints', 'debug.sellCompany', 'debug.ddos', 'debug.event',
      ];
      for (const c of accepted) expect(seen.get(`${c}:ok`) ?? 0, `${c} never accepted`).toBeGreaterThan(0);
      const codes = ['companyBankrupt', 'alreadySold', 'sellNeedsEra', 'sellFirst', 'unknownLocation', 'perksBetweenCompanies', 'perkMaxed', 'perkNeedsParent', 'noFounderPoints', 'lastEra', 'debugNotRunning'];
      for (const code of codes) expect([...seen.keys()].some((k) => k.endsWith(`:${code}`)), `refusal ${code} never reached`).toBe(true);
      for (const e of ['event.heatwave', 'event.flicker', 'event.spike', 'ddos.warned']) expect(seen.get(`event:${e}`) ?? 0, `event ${e} never reported`).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );

  it('an unknown tutorial step and a legacy-invalid era are refused or unrepresentable', () => {
    const s = sampleDays(40)[0];
    const g = fromLegacy(s);
    const before = hashState(g);
    const r = apply(g, { t: 'tutorial.set', step: 'nope' as TutorialStepId });
    expect(r.ok).toBe(false);
    expect(hashState(g)).toBe(before);
    expect(toLegacy(g)).toEqual(withoutDropped(s));
    // companyBankrupt / companySold guard the commands that are not anyStatus (tutorial.restart).
    const bankrupt = fromLegacy(edit(s, (d) => (d.flags.gameOver = true)));
    expect(reasonOf(apply(bankrupt, { t: 'tutorial.restart' })).code).toBe('companyBankrupt');
    const sold = fromLegacy(edit(s, (d) => (d.flags.betweenRuns = true)));
    expect(reasonOf(apply(sold, { t: 'tutorial.restart' })).code).toBe('companySold');
  }, TIMEOUT_MS);
});
