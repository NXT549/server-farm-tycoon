// Rebuild step 8.7: the Company tab's Progress and Improve view-models, and the tab's dot. Every button carries the
// command it sends, so the tests apply them.
import { describe, expect, it } from 'vitest';
import { BALANCE, COURSE_IDS, SCRIPT_IDS, UPGRADE_IDS, type EraId } from '../../content/index';
import { apply, check, createGame, derive, eraDef, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { nextEra } from '../../core/queries/goals';
import { upgradePrice } from '../../core/queries/prices';
import { loanAmount, loanOwed, moveCost } from '../../core/queries/progressionActs';
import { reasonText } from '../../app/text/en';
import { formatMoney } from '../../app/text/format';
import { CALL_TEXT } from '../../app/text/story';
import { improveVM, lenderName, progressVM } from '../../app/vm/company';
import { companyNeedsYou } from '../../app/vm/tabs';

/** A company in `era`, with nothing learned beyond what the era brings. */
function inEra(era: EraId, seed = 5): Game {
  const g = createGame(seed);
  g.world.era = era;
  touchMods(g.world);
  return g;
}

function unlocked(): Game {
  const g = createGame(5);
  g.world.debug.unlockAll = true;
  g.world.cash = 10_000_000;
  touchMods(g.world);
  return g;
}

function upgradeRow(g: Game, id: (typeof UPGRADE_IDS)[number]) {
  const row = improveVM(g).upgrades.find((u) => u.id === id);
  if (!row) throw new Error(`no ${id} row`);
  return row;
}

describe('Progress', () => {
  it('shows the era, and the next move with its goals, refused until they are met', () => {
    const g = createGame(5);
    const vm = progressVM(g);
    expect(vm.era.of).toBe(`1 / ${BALANCE.progression.eras.length}`);
    expect(vm.era.copy?.place).toBe("Your parents' basement");
    expect(vm.era.debug).toBe(false);
    const next = nextEra(g.world);
    if (!next) throw new Error('no next era');
    const move = vm.move;
    expect(move?.label).toBe(`${eraDef(next).act} · ${formatMoney(moveCost(next, derive(g).mods))}`);
    expect(move?.goals.length).toBeGreaterThan(0);
    expect(move?.blocked).toBe(true);
    const reason = check(g, { t: 'era.advance' });
    expect(reason).not.toBeNull();
    if (reason) expect(move?.tip).toBe(reasonText(reason, 'era.advance'));
    expect(move?.lead).toMatch(/\. Brings .+\.$/);
  });

  it('has no Call or Course on a new company, and every script still to learn', () => {
    const vm = progressVM(createGame(5));
    expect(vm.call).toBeNull();
    expect(vm.course).toBeNull();
    expect(vm.scripts.level).toBe(`0 / ${SCRIPT_IDS.length * BALANCE.automation.maxLevel}`);
    expect(vm.scripts.handsOff).toBe('—');
    expect(vm.scripts.rows.every((r) => !r.learned && r.action.k === 'pct' && r.fee === null && r.next === null)).toBe(true);
  });

  it('shows a pending Founder’s Call with both answers, and answering clears it', () => {
    const g = createGame(5);
    g.world.story.call = { id: 'guild', until: g.world.tick + 10 };
    const call = progressVM(g).call;
    const text = CALL_TEXT.guild;
    if (!call || !text) throw new Error('no call');
    expect(call.title).toBe(text.title);
    expect(call.hours).toBe(10);
    expect(call.options.map((o) => o.label)).toEqual(text.options.map((o) => o.label));
    expect(call.fallback).toMatch(/^If you don't answer, /);
    expect(companyNeedsYou(g)).toBe(true);
    const first = call.options[0];
    if (!first) throw new Error('no option');
    expect(apply(g, first.cmd).ok).toBe(true);
    expect(g.world.story.call).toBeNull();
    expect(progressVM(g).call).toBeNull();
  });

  it('offers the four Courses once Directives is known, and setting one marks it', () => {
    const g = unlocked();
    const course = progressVM(g).course;
    expect(course?.options.map((o) => o.id)).toEqual([...COURSE_IDS]);
    expect(course?.options.some((o) => o.current)).toBe(false);
    const growth = course?.options.find((o) => o.id === 'growth');
    if (!growth) throw new Error('no growth');
    expect(apply(g, growth.cmd).ok).toBe(true);
    const after = progressVM(g).course?.options.find((o) => o.id === 'growth');
    expect(after).toMatchObject({ current: true, title: 'The course now' });
  });

  it('lists every script, how to learn the ones still to learn, and when a later era opens one (V22)', () => {
    const g = createGame(5);
    const rows = progressVM(g).scripts.rows;
    expect(rows.map((r) => r.id)).toEqual([...SCRIPT_IDS]);
    const repair = rows.find((r) => r.id === 'autoRepair');
    expect(repair?.sub).toBe(`Repair ${BALANCE.scripts.autoRepair.need} failed servers`);
    expect(rows.find((r) => r.id === 'scheduler')?.sub).toMatch(/, from Era 2/);
    g.world.progress.exp.repairs = BALANCE.scripts.autoRepair.need / 2;
    const half = progressVM(g).scripts.rows.find((r) => r.id === 'autoRepair');
    expect(half?.action).toEqual({ k: 'pct', pct: 50 });
  });

  it('switches a learned script on and off, shows its fee, and buys its next level', () => {
    const g = createGame(5);
    g.world.cash = 100_000;
    g.world.automation.scripts.autoRepair = { level: 1, on: false, nextAt: 0, jobs: 0 };
    touchMods(g.world);
    const row = progressVM(g).scripts.rows.find((r) => r.id === 'autoRepair');
    if (row?.action.k !== 'switch') throw new Error('no switch');
    expect(row.learned).toBe(true);
    expect(row.action.on).toBe(false);
    expect(row.fee).toBe(`${formatMoney(BALANCE.scripts.autoRepair.fee[0], 2)}/h`);
    expect(progressVM(g).scripts.fee).toBe(`${formatMoney(0, 2)}/h`);
    expect(apply(g, row.action.cmd).ok).toBe(true);
    const vm = progressVM(g).scripts;
    expect(vm.rows.find((r) => r.id === 'autoRepair')?.action).toMatchObject({ k: 'switch', on: true });
    expect(vm.fee).toBe(`${formatMoney(BALANCE.scripts.autoRepair.fee[0], 2)}/h`);
    expect(vm.level).toBe(`1 / ${SCRIPT_IDS.length * BALANCE.automation.maxLevel}`);
    const next = vm.rows.find((r) => r.id === 'autoRepair')?.next;
    expect(next?.label).toBe(`Level 2 · ${formatMoney(BALANCE.scripts.autoRepair.priceBase)}`);
    if (!next?.cmd) throw new Error('no level button');
    expect(apply(g, next.cmd).ok).toBe(true);
    expect(g.world.automation.scripts.autoRepair.level).toBe(2);
  });

  it('shows learned scripts as always on from the Autonomy era', () => {
    const g = inEra(BALANCE.automation.alwaysOnEra as EraId);
    g.world.automation.scripts.autoRepair = { level: 1, on: false, nextAt: 0, jobs: 0 };
    touchMods(g.world);
    const rows = progressVM(g).scripts.rows;
    expect(rows.find((r) => r.id === 'autoRepair')?.action).toEqual({ k: 'always' });
    expect(rows.filter((r) => r.id !== 'autoRepair').every((r) => r.action.k === 'pct')).toBe(true);
  });

  it('lists the closest breakthroughs and the tech learned, newest first', () => {
    const g = createGame(5);
    const vm = progressVM(g);
    expect(vm.ideas.length).toBeGreaterThan(0);
    expect(vm.ideas.length).toBeLessThanOrEqual(3);
    for (const i of vm.ideas) expect(i.pct).toBeGreaterThanOrEqual(0);
    const learned = g.world.progress.tech;
    expect(vm.learned.map((t) => t.label).length).toBe(learned.length);
  });
});

describe('Improve', () => {
  it('lists the Improvements of this era and the next, and Buy raises the level', () => {
    expect(improveVM(createGame(5)).upgrades.every((u) => u.locked)).toBe(true);
    const g = inEra(2);
    g.world.cash = 1_000_000;
    const vm = improveVM(g);
    expect(vm.upgrades.map((u) => u.id)).toEqual(UPGRADE_IDS.filter((id) => BALANCE.upgrades[id].tier <= 3));
    const open = vm.upgrades.find((u) => !u.locked && u.action.k === 'buy');
    if (!open || open.action.k !== 'buy') throw new Error('nothing to buy');
    expect(open.action.b.label).toBe(formatMoney(upgradePrice(g.world, open.id, derive(g).mods)));
    expect(open.sub).toMatch(/→/);
    expect(apply(g, open.action.b.cmd).ok).toBe(true);
    expect(g.world.progress.upgrades[open.id]).toBe(1);
    expect(upgradeRow(g, open.id).pips.startsWith('●')).toBe(true);
    const locked = vm.upgrades.find((u) => u.locked);
    if (locked) expect(locked.action).toEqual({ k: 'era', text: eraDef(BALANCE.upgrades[locked.id].tier as EraId).name });
  });

  it('shows Max at the top level', () => {
    const g = unlocked();
    const id = UPGRADE_IDS[0];
    if (!id) throw new Error('no upgrades');
    g.world.progress.upgrades[id] = BALANCE.upgrades[id].max;
    touchMods(g.world);
    expect(upgradeRow(g, id).action).toEqual({ k: 'max' });
    expect(upgradeRow(g, id).sub).not.toMatch(/→/);
  });

  it('refuses a buy with the reason as its tooltip when cash is short', () => {
    const g = inEra(2);
    g.world.cash = 0;
    const row = improveVM(g).upgrades.find((u) => u.action.k === 'buy');
    if (!row || row.action.k !== 'buy') throw new Error('nothing to buy');
    const reason = check(g, row.action.b.cmd);
    expect(reason).not.toBeNull();
    expect(row.action.b).toMatchObject({ off: true, title: reason ? reasonText(reason, 'upgrade.buy') : '' });
  });

  it('lends, then shows the loan with its repay button', () => {
    const g = createGame(5);
    const offer = improveVM(g).bank.offer;
    if (!offer) throw new Error('no loan offer');
    const amount = loanAmount(g.world, derive(g).mods);
    expect(offer.take.label).toBe(`Borrow ${formatMoney(amount)} · repay ${formatMoney(loanOwed(amount))}`);
    expect(apply(g, offer.take.cmd).ok).toBe(true);
    const bank = improveVM(g).bank;
    expect(bank.offer).toBeNull();
    expect(bank.loan?.owed).toBe(formatMoney(loanOwed(amount)));
    expect(bank.loan?.paidPct).toBe(0);
    g.world.cash = 0;
    expect(improveVM(g).bank.loan?.repay.off).toBe(true);
  });

  it('names the lender for the era', () => {
    expect(lenderName(inEra(1))).toBe('Mum and Dad');
    expect(lenderName(inEra(3))).toBe('The bank');
    expect(lenderName(inEra(5))).toBe('Investors');
  });

  it('shows the sale from the era before selling opens, locked until then', () => {
    const min = BALANCE.rebirth.minTier;
    expect(improveVM(inEra((min - 2) as EraId)).sell).toBeNull();
    const before = improveVM(inEra((min - 1) as EraId)).sell;
    expect(before).toMatchObject({ off: true, label: `From the ${eraDef(min as EraId).name}` });
    const open = improveVM(inEra(min as EraId)).sell;
    expect(open?.label).toBe('Sell the company…');
  });
});

describe('the Company dot', () => {
  it('is off on a new company, on while a Call waits, and off again in the last era with no Call', () => {
    const g = createGame(5);
    expect(companyNeedsYou(g)).toBe(false);
    g.world.story.call = { id: 'guild', until: g.world.tick + 1 };
    expect(companyNeedsYou(g)).toBe(true);
    const last = inEra(BALANCE.progression.eras.length as EraId);
    expect(companyNeedsYou(last)).toBe(false);
  });
});
