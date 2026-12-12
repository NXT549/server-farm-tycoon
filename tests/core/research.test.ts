// Research (M94, DESIGN §27.8.2, decision B17): you study from the Basement, staff from the Garage; output goes to
// the first open item of a queue, an empty queue picks the closest item of its kind, a queue with nothing open
// hands its hours on; a tech is learned at exp / need + study / hours ≥ 1 in its era; finance studies work through
// the mods. Numbers come from BALANCE.
import { describe, expect, it } from 'vitest';
import { BALANCE, QUEUE_IDS, STUDY_IDS, TECH_IDS, type QueueId, type ScriptId, type StudyId, type TechId } from '../../content/index';
import { apply, check, createGame, derive, freshResearch, tick, verifyDerived, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { techDef } from '../../core/queries/progression';
import { loanAmount, moveCost } from '../../core/queries/progressionActs';
import { HIRE_ERA, QUEUE_ITEMS, hoursOf, isOpen, payroll, signingFee, staffCap, targetOf } from '../../core/queries/research';
import { defaultQueue } from '../../core/commands/research';
import { drawCandidates } from '../../core/systems/research';
import { gameWith } from './helpers';

const R = BALANCE.research;
const DAY = BALANCE.time.ticksPerDay;

/** A game in `era` with lots of cash, so hiring is never short. */
function inEra(era: 1 | 2 | 3 | 4 | 5 | 6, cash = 1_000_000): Game {
  const g = gameWith({ era, cash });
  touchMods(g.world);
  return g;
}

/** Marks every tech and script of a queue learned (and so closed), but those in `except`. */
function learnAll(g: Game, queue: QueueId, except: readonly string[] = []): void {
  for (const id of QUEUE_ITEMS[queue]) {
    if (except.includes(id)) continue;
    if (TECH_IDS.includes(id as TechId) && !g.world.progress.tech.includes(id as TechId)) g.world.progress.tech.push(id as TechId);
    if (id in BALANCE.scripts) g.world.automation.scripts[id as ScriptId] = { level: 1, on: false, nextAt: 0, jobs: 0 };
  }
}

describe('the content', () => {
  it('puts every tech learned from doing in exactly one queue, and every queue item has hours', () => {
    const doing = TECH_IDS.filter((id) => techDef(id).exp !== 'kit');
    const queued = QUEUE_IDS.flatMap((q) => QUEUE_ITEMS[q]);
    expect(new Set(queued).size).toBe(queued.length);
    expect([...queued].sort()).toEqual([...STUDY_IDS].sort());
    for (const id of doing) expect(queued).toContain(id);
    for (const id of STUDY_IDS) expect(hoursOf(id)).toBeGreaterThan(0);
    expect(R.staffCap).toHaveLength(BALANCE.progression.eras.length);
  });
});

describe('output', () => {
  it('you study from the Basement, on the idle path, at your skill an hour, with no salary', () => {
    const g = createGame(1);
    const target = targetOf(g.world, 'hardware');
    expect(target).not.toBeNull();
    const cash = (): number => g.world.cash;
    for (let i = 0; i < DAY; i++) tick(g);
    expect(g.world.research.study[target as StudyId]).toBeCloseTo(DAY * R.youSkill * R.perSkill);
    expect(staffCap(g.world)).toBe(0);
    expect(g.world.research.candidates).toEqual([]);
    expect(payroll(g.world)).toBe(0);
    expect(cash()).toBeGreaterThan(0);
  });

  it('works the queue its list names first, and drops what is learned from it', () => {
    const g = inEra(3);
    expect(apply(g, { t: 'research.queue', queue: 'hardware', items: ['crac', 'pro'] }).ok).toBe(true);
    tick(g);
    expect(g.world.research.study.crac).toBeCloseTo(R.youSkill * R.perSkill);
    g.world.progress.tech.push('crac');
    tick(g);
    expect(g.world.research.queues.hardware).toEqual(['pro']);
    expect(g.world.research.study.pro).toBeCloseTo(R.youSkill * R.perSkill);
  });

  it('on the idle path picks the open item of its kind closest to done, this era or the next', () => {
    const g = inEra(2);
    const w = g.world;
    // Half of Fan Wall's experience: the closest Hardware item.
    w.progress.exp.hotHours = techDef('fanWall').need / 2;
    expect(targetOf(w, 'hardware')).toBe('fanWall');
    // A Blade Server half studied is two eras off: the idle path leaves it.
    w.research.study.blade = hoursOf('blade') * 0.9;
    expect(targetOf(w, 'hardware')).toBe('fanWall');
  });

  it('hands a queue with nothing open to the next one, and loses nothing while anything is left', () => {
    const g = inEra(2);
    learnAll(g, 'hardware');
    expect(targetOf(g.world, 'hardware')).toBe(targetOf(g.world, 'operations'));
    learnAll(g, 'operations');
    expect(QUEUE_ITEMS.finance).toContain(targetOf(g.world, 'hardware'));
    for (const id of QUEUE_ITEMS.finance) g.world.research.finance.push(id as never);
    expect(targetOf(g.world, 'hardware')).toBeNull();
  });
});

describe('far ahead', () => {
  it('hands a queue whose open items are all two eras ahead to one with work for now, and hires onto that', () => {
    const g = inEra(3);
    const w = g.world;
    // The Data Hall with every script but the Orchestrator learned: it is two eras ahead, so Operations helps another queue.
    learnAll(g, 'operations', ['orchestrator']);
    const now = targetOf(w, 'operations');
    expect(now).not.toBeNull();
    expect(QUEUE_ITEMS.operations).not.toContain(now);
    expect(defaultQueue(w)).not.toBe('operations');
    // With nothing within an era anywhere, it studies ahead rather than lose the hour.
    learnAll(g, 'hardware');
    for (const id of QUEUE_ITEMS.finance) w.research.finance.push(id as never);
    expect(targetOf(w, 'operations')).toBe('orchestrator');
  });
});

describe('learning', () => {
  it('learns a tech when experience and study together reach it, in its era', () => {
    const g = inEra(2);
    const w = g.world;
    const def = techDef('fanWall');
    w.progress.exp.hotHours = def.need / 2;
    w.research.study.fanWall = hoursOf('fanWall') / 2;
    expect(isOpen(w, 'fanWall')).toBe(false);
    const events = tick(g);
    expect(w.progress.tech).toContain('fanWall');
    expect(events).toContainEqual({ t: 'breakthrough', tech: 'fanWall' });
  });

  it('waits for the era: study before it counts, as experience does', () => {
    const g = createGame(1);
    g.world.research.study.fanWall = hoursOf('fanWall');
    tick(g);
    expect(g.world.progress.tech).not.toContain('fanWall');
    expect(techDef('fanWall').era).toBeGreaterThan(g.world.era);
  });

  it('a finance study is done when complete: an event, the mods, and the cache kept sound', () => {
    const g = inEra(2);
    const w = g.world;
    expect(apply(g, { t: 'staff.assign', staff: 'you', queue: 'finance' }).ok).toBe(true);
    expect(apply(g, { t: 'research.queue', queue: 'finance', items: ['bookkeeping'] }).ok).toBe(true);
    w.research.study.bookkeeping = hoursOf('bookkeeping') - R.youSkill * R.perSkill;
    const before = derive(g).mods.electricityMult;
    const events = tick(g);
    expect(w.research.finance).toEqual(['bookkeeping']);
    expect(events).toContainEqual({ t: 'research.done', study: 'bookkeeping' });
    expect(derive(g).mods.electricityMult).toBeCloseTo(before * R.finance.bookkeeping.electricityMult);
    expect(verifyDerived(g)).toEqual([]);
    expect(w.research.queues.finance).toEqual([]);
  });

  it('Investor Relations and Credit Rating change the era move and the loan', () => {
    const g = inEra(3);
    const move = moveCost(4, derive(g).mods);
    const loan = loanAmount(g.world, derive(g).mods);
    g.world.research.finance.push('investorRelations', 'creditRating');
    touchMods(g.world);
    expect(moveCost(4, derive(g).mods)).toBe(Math.round(move * R.finance.investorRelations.moveMult));
    expect(loanAmount(g.world, derive(g).mods)).toBe(Math.round(loan * R.finance.creditRating.loanMult));
  });
});

describe('staff', () => {
  it('draws the board on the staff stream only, every day from the Garage', () => {
    const g = inEra(HIRE_ERA as 2);
    const w = g.world;
    const others = JSON.stringify([w.rng.main, w.rng.ddos, w.rng.wear, w.rng.story]);
    const staff = JSON.stringify(w.rng.staff);
    const id = w.nextId;
    drawCandidates(g);
    expect(JSON.stringify([w.rng.main, w.rng.ddos, w.rng.wear, w.rng.story])).toBe(others);
    expect(JSON.stringify(w.rng.staff)).not.toBe(staff);
    expect(w.research.candidates.map((c) => c.id)).toEqual(Array.from({ length: R.candidates }, (_, i) => id + i));
    for (const c of w.research.candidates) {
      expect(c.skill).toBeGreaterThanOrEqual(R.skillMin);
      expect(c.skill).toBeLessThanOrEqual(R.skillMax);
      const base = R.salary[c.skill - 1] ?? 0;
      expect(c.salary).toBeGreaterThanOrEqual(base * (1 - R.salaryJitter) - 0.01);
      expect(c.salary).toBeLessThanOrEqual(base * (1 + R.salaryJitter) + 0.01);
    }
    // The tick draws it once a day.
    const g2 = inEra(2);
    tick(g2);
    const first = g2.world.research.candidates.map((c) => c.id);
    expect(first).toHaveLength(R.candidates);
    for (let i = 1; i < R.refreshEvery; i++) tick(g2);
    expect(g2.world.research.candidates.map((c) => c.id)).toEqual(first);
    tick(g2);
    expect(g2.world.research.candidates.map((c) => c.id)).not.toEqual(first);
  });

  it('hires from the Garage up to the era cap, for a day of salary, onto the emptiest open queue', () => {
    const basement = createGame(1);
    expect(check(basement, { t: 'staff.hire', candidate: 1 })).toEqual({ code: 'staffLocked', era: HIRE_ERA });
    const g = inEra(2);
    tick(g);
    const w = g.world;
    const [a, b] = w.research.candidates;
    if (!a || !b) throw new Error('no board');
    const cash = w.cash;
    const queue = defaultQueue(w);
    expect(apply(g, { t: 'staff.hire', candidate: a.id })).toEqual({ ok: true, events: [{ t: 'staff.hired', name: a.name, skill: a.skill, salary: a.salary }] });
    expect(w.cash).toBeCloseTo(cash - signingFee(a.salary));
    expect(w.research.staff).toEqual([{ ...a, queue, hiredAt: w.tick }]);
    expect(queue).not.toBe(w.research.you);
    expect(w.research.candidates.map((c) => c.id)).not.toContain(a.id);
    expect(check(g, { t: 'staff.hire', candidate: b.id })).toEqual({ code: 'staffFull', cap: staffCap(w) });
    expect(check(g, { t: 'staff.hire', candidate: a.id })).toEqual({ code: 'noSuchCandidate' });
  });

  it('refuses a hire the cash cannot sign', () => {
    const g = inEra(2, 0);
    tick(g);
    const c = g.world.research.candidates[0];
    if (!c) throw new Error('no board');
    g.world.cash = 0;
    expect(check(g, { t: 'staff.hire', candidate: c.id })).toEqual({ code: 'noCash', need: signingFee(c.salary) });
  });

  it('pays the staff every hour with the running costs, and study grows by their skill', () => {
    const a = inEra(2);
    const b = inEra(2);
    tick(a);
    tick(b);
    const c = a.world.research.candidates[0];
    if (!c) throw new Error('no board');
    expect(apply(a, { t: 'staff.hire', candidate: c.id }).ok).toBe(true);
    a.world.cash = b.world.cash;
    tick(a);
    tick(b);
    expect(b.world.cash - a.world.cash).toBeCloseTo(c.salary);
  });

  it('lets someone go, and moves people between queues', () => {
    const g = inEra(2);
    tick(g);
    const c = g.world.research.candidates[0];
    if (!c) throw new Error('no board');
    apply(g, { t: 'staff.hire', candidate: c.id });
    const now = g.world.research.staff[0]?.queue ?? 'hardware';
    expect(check(g, { t: 'staff.assign', staff: c.id, queue: now })).toEqual({ code: 'alreadyOnQueue' });
    const other: QueueId = now === 'finance' ? 'hardware' : 'finance';
    expect(apply(g, { t: 'staff.assign', staff: c.id, queue: other }).ok).toBe(true);
    expect(g.world.research.staff[0]?.queue).toBe(other);
    expect(check(g, { t: 'staff.assign', staff: 999_999, queue: 'hardware' })).toEqual({ code: 'noSuchStaff' });
    expect(apply(g, { t: 'staff.fire', staff: c.id })).toEqual({ ok: true, events: [{ t: 'staff.left', name: c.name }] });
    expect(g.world.research.staff).toEqual([]);
    expect(check(g, { t: 'staff.fire', staff: c.id })).toEqual({ code: 'noSuchStaff' });
  });
});

describe('queues and the all-nighter', () => {
  it('holds a queue to its own items, unlearned, each once', () => {
    const g = inEra(2);
    expect(check(g, { t: 'research.queue', queue: 'hardware', items: ['firewall'] })).toEqual({ code: 'notInQueue', item: 'firewall', queue: 'hardware' });
    expect(check(g, { t: 'research.queue', queue: 'hardware', items: ['crac', 'crac'] })).toEqual({ code: 'repeatedItem', item: 'crac' });
    g.world.progress.tech.push('crac');
    expect(check(g, { t: 'research.queue', queue: 'hardware', items: ['crac'] })).toEqual({ code: 'alreadyStudied', item: 'crac' });
    expect(apply(g, { t: 'research.queue', queue: 'hardware', items: [] }).ok).toBe(true);
  });

  it('doubles every researcher for its hours, then rests before the next', () => {
    const g = inEra(2);
    expect(apply(g, { t: 'research.boost' })).toEqual({ ok: true, events: [{ t: 'research.boosted', ticks: R.boost.ticks }] });
    expect(check(g, { t: 'research.boost' })).toEqual({ code: 'boostRunning', left: R.boost.ticks });
    const target = targetOf(g.world, g.world.research.you) as StudyId;
    const before = g.world.research.study[target];
    for (let i = 0; i < R.boost.ticks; i++) tick(g);
    expect(g.world.research.study[target] - before).toBeCloseTo(R.boost.ticks * R.youSkill * R.perSkill * R.boost.mult);
    expect(g.world.research.boostTicks).toBe(0);
    expect(check(g, { t: 'research.boost' })).toEqual({ code: 'boostResting', wait: R.boost.rest });
    for (let i = 0; i < R.boost.rest; i++) tick(g);
    expect(check(g, { t: 'research.boost' })).toBeNull();
  });

  it('a new company starts Research fresh', () => {
    expect(createGame(5).world.research).toEqual(freshResearch());
  });
});
