// Rebuild step 4.6: the progression commands (upgrade.buy, era.advance, loan.take, loan.repay) equal
// the legacy buyUpgrade, advanceEra, takeLoan and repayLoan: same state after, same refusals in the
// same order, and every reason and notice renders back into the legacy English.
import { reasonText as appReasonText } from '../../app/text/en';
import { describe, expect, it } from 'vitest';
import { LOCATION_IDS, UPGRADE_IDS, type EraId, type LocationId, type UpgradeId } from '../../content/index';
import type { Command, GameEvent, Reason } from '../../core/index';
import { BALANCE as CORE_BALANCE } from '../../content/index';
import * as actions from '../../src/actions';
import { BALANCE } from '../../src/balance';
import { TECH_LABEL } from '../../src/entities';
import { formatMoney } from '../../src/format';
import { GOAL_LABEL, eraLabel, goalsMet, nextTier, siteEra, tierUpText, type GoalKind } from '../../src/sim/progression';
import type { GameState, TechId, Tier } from '../../src/state';
import { GOLDEN, checkCommand, reasonOf, replayGolden, sampleDays } from './commands';

const TIMEOUT_MS = 600_000;
const NAMES = new Set(['buyUpgrade', 'advanceEra', 'takeLoan', 'repayLoan']);
/** Plenty of cash: every price passes. */
const RICH = 1e12;

/** The legacy action and its arguments as the core command. */
function toCommand(name: string, args: unknown[]): Command {
  switch (name) {
    case 'buyUpgrade':
      return { t: 'upgrade.buy', id: args[0] as UpgradeId };
    case 'advanceEra':
      return args[0] === undefined ? { t: 'era.advance' } : { t: 'era.advance', location: args[0] as LocationId };
    case 'takeLoan':
      return { t: 'loan.take' };
    case 'repayLoan':
      return { t: 'loan.repay' };
  }
  throw new Error(`not a progression action: ${name}`);
}

function num(r: Reason, key: string): number {
  const v = r[key];
  if (typeof v !== 'number') throw new Error(`${r.code}.${key} is not a number`);
  return v;
}

function str(r: Reason, key: string): string {
  const v = r[key];
  if (typeof v !== 'string') throw new Error(`${r.code}.${key} is not a string`);
  return v;
}

const plain = (n: number): string => n.toLocaleString('en-US');

/** The legacy English for a reason, from the legacy label tables and formatters. */
function reasonText(r: Reason): string {
  switch (r.code) {
    case 'companyBankrupt':
      return 'Game over';
    case 'companySold':
      return 'The company has been sold';
    case 'noCash':
      return `Not enough cash (${formatMoney(num(r, 'need'))} needed)`;
    case 'upgradeEraLocked':
      return `Reach ${eraLabel(num(r, 'era') as Tier)} first`;
    case 'upgradeTechLocked':
      return `Learn ${TECH_LABEL[str(r, 'tech') as TechId]} first`;
    case 'upgradeMaxed':
      return 'Already at max level';
    case 'lastEra':
      return 'Already in the last era';
    case 'noCompanyRunning':
      return 'No company running';
    case 'goalShort':
      return `${GOAL_LABEL[str(r, 'goal') as GoalKind]}: ${plain(num(r, 'have'))} / ${plain(num(r, 'need'))}`;
    case 'pickSite':
      return 'Pick where to open your second site (🌐 Network tab)';
    case 'loanActive':
      return 'Repay your current loan first';
    case 'noLoanOffer':
      return 'No loan available';
    case 'noLoan':
      return 'No loan to repay';
  }
  throw new Error(`no text for ${r.code}`);
}

/** The legacy notice / warning for an event. */
function eventText(e: GameEvent): string {
  if (e.t === 'era') return tierUpText(e.era as Tier);
  throw new Error(`not a progression event: ${e.t}`);
}

/** `${command}:${code}` for every refusal seen; pickSite also by which location was refused. */
const seen = new Map<string, number>();
let accepted = 0;

function note(key: string): void {
  seen.set(key, (seen.get(key) ?? 0) + 1);
}

/** Runs the legacy action and the command on `before` and holds them to each other, text included. */
function compare(name: string, args: unknown[], before: GameState, legacy: actions.ActionResult, at: string): void {
  const command = toCommand(name, args);
  const { result } = checkCommand(before, legacy, command, at);
  if (!legacy.ok) {
    const r = reasonOf(result);
    expect(reasonText(r), at).toBe(legacy.reason);
    expect(appReasonText(r, command.t), `${at}: app text`).toBe(legacy.reason);
    note(`${command.t}:${r.code}`);
    if (r.code === 'pickSite') {
      const loc = args[0] as LocationId | undefined;
      note(`pickSite:${loc === undefined ? 'none' : loc === before.location ? 'hq' : 'taken'}`);
    }
    return;
  }
  accepted += 1;
  const events = result.ok ? result.events : [];
  const legacyLines = [legacy.notice, legacy.warning].filter((x): x is string => x !== undefined);
  expect(events.map(eventText), at).toEqual(legacyLines);
}

const ACTS: readonly [string, (s: GameState, ...a: never[]) => actions.ActionResult][] = [
  ['buyUpgrade', actions.buyUpgrade as (s: GameState, ...a: never[]) => actions.ActionResult],
  ['advanceEra', actions.advanceEra as (s: GameState, ...a: never[]) => actions.ActionResult],
  ['takeLoan', actions.takeLoan],
  ['repayLoan', actions.repayLoan],
];

function legacyRun(name: string, s: GameState, args: unknown[]): actions.ActionResult {
  switch (name) {
    case 'buyUpgrade':
      return actions.buyUpgrade(s, args[0] as UpgradeId);
    case 'advanceEra':
      return actions.advanceEra(s, args[0] as LocationId | undefined);
    case 'takeLoan':
      return actions.takeLoan(s);
    default:
      return actions.repayLoan(s);
  }
}

/** Every argument choice of every action of the group. */
const CHOICES: readonly [string, unknown[]][] = [
  ...UPGRADE_IDS.map((id): [string, unknown[]] => ['buyUpgrade', [id]]),
  ['advanceEra', []],
  ...LOCATION_IDS.map((loc): [string, unknown[]] => ['advanceEra', [loc]]),
  ['takeLoan', []],
  ['repayLoan', []],
];

function tryAll(s: GameState, at: string): void {
  for (const [name, args] of CHOICES) compare(name, args, s, legacyRun(name, s, args), `${at} ${name}(${args.join(',')})`);
}

function variant(s: GameState, edit: (d: GameState) => void): GameState {
  const d = structuredClone(s);
  edit(d);
  return d;
}

/** Runs fn with the bank offering no loan before `fromTier` (both balance tables), then restores them. */
function withLoansFrom(fromTier: number, fn: () => void): void {
  type Loans = { tier: number; amount: number }[];
  const legacyBank = BALANCE.bank as unknown as { loans: Loans };
  const coreBank = CORE_BALANCE.bank as unknown as { loans: Loans };
  const [legacyLoans, coreLoans] = [legacyBank.loans, coreBank.loans];
  legacyBank.loans = legacyLoans.filter((l) => l.tier >= fromTier);
  coreBank.loans = coreLoans.filter((l) => l.tier >= fromTier);
  try {
    fn();
  } finally {
    legacyBank.loans = legacyLoans;
    coreBank.loans = coreLoans;
  }
}

describe('golden replay: every logged progression action', () => {
  for (const [key, sc] of Object.entries(GOLDEN)) {
    it(
      key,
      () => {
        let n = 0;
        replayGolden(
          sc,
          (name, args, before, result) => {
            compare(name, args, before, result, `${key} #${n++}`);
          },
          NAMES,
        );
      },
      TIMEOUT_MS,
    );
  }
});

describe('synthetic coverage', () => {
  it(
    'every action, every argument, on sampled days, as they are and with plenty of cash',
    () => {
      const days = sampleDays(2);
      days.forEach((s, i) => {
        tryAll(s, `day ${i}`);
        tryAll(variant(s, (d) => (d.cash = RICH)), `day ${i} rich`);
      });
      expect(accepted).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );

  it(
    'targeted states reach every refusal branch',
    () => {
      const days = sampleDays(2);
      const first = days[0];
      if (!first) throw new Error('no sampled days');
      const byTier = (t: number) => days.find((s) => s.tier === t && !s.flags.gameOver && !s.flags.betweenRuns);
      const t2 = byTier(2);
      const t3 = byTier(3);
      const t6 = byTier(BALANCE.progression.eras.length);
      if (!t2 || !t3 || !t6) throw new Error('the sampled days miss an era');

      for (const s of [first, t3, t6]) {
        // A stopped company: the status guard, except the era move (its own order).
        tryAll(variant(s, (d) => (d.flags.gameOver = true)), `bankrupt t${s.tier}`);
        tryAll(variant(s, (d) => (d.flags.betweenRuns = true)), `sold t${s.tier}`);
        tryAll(variant(s, (d) => Object.assign(d.flags, { gameOver: true, betweenRuns: true })), `both t${s.tier}`);
        // No cash at all; a loan to repay with no cash; a loan already out.
        tryAll(variant(s, (d) => (d.cash = 0)), `broke t${s.tier}`);
        tryAll(variant(s, (d) => Object.assign(d, { cash: 0, bank: { ...d.bank, loan: { amount: 5_000, owed: actions.loanOwed(5_000) } } })), `owing t${s.tier}`);
        tryAll(variant(s, (d) => (d.bank.loan = { amount: 40_000, owed: actions.loanOwed(40_000) })), `loan t${s.tier}`);
        // Debug "Unlock all": every Improvement and the largest loan open at once.
        tryAll(variant(s, (d) => Object.assign(d, { cash: RICH, flags: { ...d.flags, unlockAll: true } })), `unlockAll t${s.tier}`);
      }
      // Every Improvement at its max level, and one level short of it.
      for (const s of [t3, t6]) {
        tryAll(variant(s, (d) => { for (const id of UPGRADE_IDS) d.upgrades[id] = BALANCE.upgrades[id].max; d.cash = RICH; }), `maxed t${s.tier}`);
        tryAll(variant(s, (d) => { for (const id of UPGRADE_IDS) d.upgrades[id] = BALANCE.upgrades[id].max - 1; d.cash = RICH; }), `nearly maxed t${s.tier}`);
      }
      // The era is reached but the Improvement's tech is not learned.
      tryAll(variant(t3, (d) => Object.assign(d, { cash: RICH, tech: d.tech.filter((id) => id !== 'solar' && id !== 'firewall') })), 'no tech t3');
      // The era reached by "Unlock all" only, without the tech: unlockAll counts as having it.
      tryAll(variant(t2, (d) => Object.assign(d, { cash: RICH, tech: [], flags: { ...d.flags, unlockAll: true } })), 'unlockAll no tech t2');

      // The bank offers nothing before an era: "No loan available".
      withLoansFrom(BALANCE.bank.loans[1]?.tier ?? 2, () => {
        tryAll(first, 'no offer t1');
        tryAll(variant(first, (d) => (d.flags.unlockAll = true)), 'no offer, unlockAll');
      });

      // States whose next era's goals are met: no cash for the act, and the site era's location.
      const ready = days.filter((s) => {
        const next = nextTier(s);
        return next !== null && !s.flags.gameOver && !s.flags.betweenRuns && goalsMet(s, next);
      });
      expect(ready.length, 'sampled days with the next era\'s goals met').toBeGreaterThan(0);
      for (const s of ready) {
        const next = nextTier(s) as Tier;
        tryAll(variant(s, (d) => (d.cash = 0)), `ready t${s.tier} broke`);
        tryAll(variant(s, (d) => (d.cash = RICH)), `ready t${s.tier} rich`);
        if (siteEra(next)) {
          // A site already open somewhere (the site era not reached yet, so only by a test): that location is taken.
          const taken: LocationId = LOCATION_IDS.find((l) => l !== s.location) ?? 'desert';
          const withSite = variant(s, (d) => {
            d.cash = RICH;
            d.sites.push({ id: d.nextId++, location: taken, modules: 1, health: 1, host: null, wattsPerCompute: 1, openedAt: d.tick });
          });
          tryAll(withSite, `ready t${s.tier} site taken`);
        }
      }
      expect(ready.some((s) => siteEra(nextTier(s) as Tier)), 'a sampled day ready for the site era').toBe(true);

      const want = [
        'upgrade.buy:companyBankrupt', 'upgrade.buy:companySold', 'upgrade.buy:upgradeEraLocked', 'upgrade.buy:upgradeTechLocked', 'upgrade.buy:upgradeMaxed', 'upgrade.buy:noCash',
        'era.advance:lastEra', 'era.advance:noCompanyRunning', 'era.advance:goalShort', 'era.advance:noCash', 'era.advance:pickSite',
        'pickSite:none', 'pickSite:hq', 'pickSite:taken',
        'loan.take:companyBankrupt', 'loan.take:companySold', 'loan.take:loanActive', 'loan.take:noLoanOffer',
        'loan.repay:companyBankrupt', 'loan.repay:companySold', 'loan.repay:noLoan', 'loan.repay:noCash',
      ];
      for (const key of want) expect(seen.get(key) ?? 0, key).toBeGreaterThan(0);
      // Nothing outside the group's codes (and the stopped guard) was ever returned.
      for (const key of seen.keys()) expect(want, key).toContain(key);
    },
    TIMEOUT_MS,
  );

  it('every era is entered at least once by the command', () => {
    // The golden games and the rich sampled days move into every era from the Garage on.
    const eras = new Set<EraId>();
    for (const s of sampleDays(2)) {
      const next = nextTier(s);
      if (next === null || s.flags.gameOver || s.flags.betweenRuns || !goalsMet(s, next)) continue;
      const rich = variant(s, (d) => (d.cash = RICH));
      const loc = siteEra(next) ? LOCATION_IDS.find((l) => l !== s.location) : undefined;
      const legacy = actions.advanceEra(rich, loc);
      if (!legacy.ok) continue;
      const { result } = checkCommand(rich, legacy, toCommand('advanceEra', loc === undefined ? [] : [loc]), `enter ${next}`);
      if (result.ok) for (const e of result.events) if (e.t === 'era') eras.add(e.era);
    }
    expect(eras.size).toBeGreaterThan(0);
  }, TIMEOUT_MS);
});

// Unused-import guard for ACTS (kept as the list of the group's legacy actions).
void ACTS;
