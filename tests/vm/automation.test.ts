// The Automation program (V22, DESIGN §28.6, M106): the scripts' list, its header, the property sheet's General,
// Level and History tabs, and the taskbar badge. Every button carries the command it sends, so the tests apply them.
import { describe, expect, it } from 'vitest';
import { BALANCE, SCRIPT_IDS, type EraId, type ScriptId } from '../../content/index';
import { apply, createGame, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { levelPrice } from '../../core/queries/automation';
import { formatMoney } from '../../app/text/format';
import { SCRIPT_TEXT } from '../../app/text/labels';
import { lineFor, type LogLine } from '../../app/view/log';
import { automationNeedsYou, automationVM, HISTORY_LINES } from '../../app/vm/automation';
import { progressVM } from '../../app/vm/company';
import { statisticsVM } from '../../app/vm/statistics';

const AU = BALANCE.automation;
const MAX = SCRIPT_IDS.length * AU.maxLevel;
const fee = (id: ScriptId, level: number): string => `${formatMoney(BALANCE.scripts[id].fee[level - 1] ?? 0, 2)}/h`;

/** A company with `id` learned at `level` (switched on or off). */
function learned(id: ScriptId, level = 1, on = false, g: Game = createGame(5)): Game {
  g.world.automation.scripts[id] = { level, on, nextAt: 0, jobs: 0 };
  touchMods(g.world);
  return g;
}

function inEra(era: EraId, g: Game = createGame(5)): Game {
  g.world.era = era;
  touchMods(g.world);
  return g;
}

describe('the list and its header', () => {
  it('lists every script in order: the first era\'s learning, the later ones locked to their era', () => {
    const vm = automationVM(createGame(5), 'autoRepair', 'general');
    expect(vm.rows.map((r) => r.id)).toEqual([...SCRIPT_IDS]);
    for (const r of vm.rows) {
      const era = BALANCE.scripts[r.id].era;
      expect(r.status).toBe(era <= 1 ? 'learning' : 'locked');
      expect(r.statusText).toMatch(era <= 1 ? /^Learning 0%$/ : new RegExp(`^From Era ${era} · `));
      expect(r).toMatchObject({ level: 0, fee: '—', today: 0, name: SCRIPT_TEXT[r.id].name });
    }
    expect(vm.rows.filter((r) => r.selected).map((r) => r.id)).toEqual(['autoRepair']);
    expect(vm.head).toMatchObject({ level: `0 / ${MAX}`, levelPct: 0, handsOff: '—', fee: `${formatMoney(0, 2)}/h` });
  });

  it("shows the next era's automation goal, and lights out when it comes", () => {
    const g = createGame(5);
    const goal = automationVM(g, 'autoRepair', 'general').head.goal;
    expect(goal?.era).toBe('Era 2 · Garage');
    expect(goal?.vm).toMatchObject({ kind: 'automation', have: 0, met: false });
    expect(goal?.vm.need).toBeGreaterThan(0);
    learned('autoRepair', 1, true, g);
    expect(automationVM(g, 'autoRepair', 'general').head.goal?.vm).toMatchObject({ have: 1 });
    expect(automationVM(g, 'autoRepair', 'general').head.lightsOut).toMatch(/^In Autonomy, every script at level /);
    g.world.automation.lightsOutAt = g.world.tick;
    expect(automationVM(g, 'autoRepair', 'general').head.lightsOut).toMatch(/^Lights out/);
  });

  it('counts how far learning is, with research counted in', () => {
    const g = createGame(5);
    const def = BALANCE.scripts.autoRepair;
    g.world.progress.exp[def.exp] = def.need / 2;
    expect(automationVM(g, 'autoRepair', 'general').rows[0]).toMatchObject({ status: 'learning', statusText: 'Learning 50%' });
    g.world.research.study.autoRepair = def.hours / 4;
    const learn = automationVM(g, 'autoRepair', 'general').sheet.general.learn;
    expect(learn?.pct).toBe(75);
    expect(learn?.hint).toBe(`Repair ${def.need} failed servers`);
    expect(learn?.opens).toBeNull();
  });
});

describe('General', () => {
  it('has no switch until a script is learned, and says from when a later one can be', () => {
    const sheet = automationVM(createGame(5), 'scheduler', 'general').sheet;
    expect(sheet.general.toggle).toBeNull();
    expect(sheet.general.learn?.opens).toMatch(/^It can be learned from Era 2 · Garage/);
    expect(sheet.general.lesson).toBeNull();
  });

  it('switches a learned script on and off, and the row and the fee follow', () => {
    const g = learned('autoRepair');
    let vm = automationVM(g, 'autoRepair', 'general');
    expect(vm.rows[0]).toMatchObject({ status: 'off', statusText: 'Off', level: 1, fee: fee('autoRepair', 1) });
    const on = vm.sheet.general.toggle;
    expect(on).toMatchObject({ label: 'Switch on', style: 'primary', off: false, cmd: { t: 'script.set', script: 'autoRepair', on: true } });
    if (!on) throw new Error('no switch');
    expect(apply(g, on.cmd).ok).toBe(true);
    vm = automationVM(g, 'autoRepair', 'general');
    expect(vm.rows[0]).toMatchObject({ status: 'running', statusText: 'Running' });
    expect(vm.head.fee).toBe(fee('autoRepair', 1));
    expect(vm.sheet.general.toggle).toMatchObject({ label: 'Switch off', cmd: { t: 'script.set', script: 'autoRepair', on: false } });
    expect(vm.sheet.general.lesson).toBe(SCRIPT_TEXT.autoRepair.lesson);
    expect(vm.sheet.general.done).toMatch(/^0 jobs done since it was learned, 0 today\.$/);
  });

  it('runs every learned script for good in Autonomy, with no switch', () => {
    const g = learned('autoRepair', 1, false, inEra(AU.alwaysOnEra as EraId));
    const vm = automationVM(g, 'autoRepair', 'general');
    expect(vm.rows[0]).toMatchObject({ status: 'running', statusText: 'Always on' });
    expect(vm.sheet.general.toggle).toBeNull();
    expect(vm.sheet.general.always).toMatch(/runs for good/);
  });
});

describe('Level', () => {
  it('sets the next level against this one, and buys it', () => {
    const g = learned('autoRepair');
    g.world.cash = 100_000;
    const def = BALANCE.scripts.autoRepair;
    const level = automationVM(g, 'autoRepair', 'level').sheet.level;
    expect(level.head).toBe('Level 1 → 2');
    expect(level.lines.map((l) => l.label)).toEqual(['Runs', 'Jobs a run', 'Fee']);
    const [runs, jobs, cost] = level.lines;
    expect(runs?.dir).toBe((def.every[1] ?? 0) < (def.every[0] ?? 0) ? 'up' : null);
    expect(runs?.value).toContain('→');
    expect(cost?.value).toBe(`${fee('autoRepair', 1)} → ${fee('autoRepair', 2)}`);
    expect(cost?.dir).toBe((def.fee[1] ?? 0) > (def.fee[0] ?? 0) ? 'down' : null);
    expect(jobs?.dir === 'up' || jobs?.dir === null).toBe(true);
    const price = levelPrice(g, 'autoRepair');
    expect(level.buy).toMatchObject({ label: `Buy level 2 · ${formatMoney(price ?? 0)}`, style: 'primary', off: false, cmd: { t: 'script.level', script: 'autoRepair' } });
    if (!level.buy) throw new Error('no buy');
    expect(apply(g, level.buy.cmd).ok).toBe(true);
    expect(automationVM(g, 'autoRepair', 'level').rows[0]?.level).toBe(2);
  });

  it('offers no level before a script is learned, or past its last', () => {
    expect(automationVM(createGame(5), 'autoRepair', 'level').sheet.level).toMatchObject({ buy: null, head: 'Level 1, once it is learned', note: 'Levels can be bought once it is learned.' });
    const top = automationVM(learned('autoRepair', AU.maxLevel), 'autoRepair', 'level').sheet.level;
    expect(top).toMatchObject({ buy: null, head: `Level ${AU.maxLevel}, its last`, note: 'Every level is bought.', rule: null });
    expect(top.lines.every((l) => l.dir === null && !l.value.includes('→'))).toBe(true);
  });

  it("shows the Orchestrator's cut, and that the others run every hour while it runs", () => {
    const g = learned('orchestrator', 1, true, learned('autoRepair'));
    const cut = BALANCE.scripts.orchestrator.cut;
    const lines = automationVM(g, 'orchestrator', 'level').sheet.level.lines;
    expect(lines[0]).toEqual({ label: "Cuts the others' fees by", value: `${Math.round((cut[0] ?? 0) * 100)}% → ${Math.round((cut[1] ?? 0) * 100)}%`, dir: 'up' });
    expect(automationVM(g, 'autoRepair', 'level').sheet.level.note).toBe('While the Orchestrator runs, it runs every hour.');
  });
});

describe('History', () => {
  it("lists the script's own lines from the Log, newest first", () => {
    const g = learned('autoRepair', 1, true);
    const mine = (n: number): LogLine => ({ ...lineFor('info', `job ${n}`, n), source: 'script', script: 'autoRepair' });
    const log: LogLine[] = [mine(1), lineFor('info', 'other', 2), { ...lineFor('info', 'sales', 3), source: 'script', script: 'salesDesk' }, mine(4)];
    const h = automationVM(g, 'autoRepair', 'history', log).sheet.history;
    expect(h.lines.map((l) => l.text)).toEqual(['job 4', 'job 1']);
    expect(h.lines[0]?.stamp).toBe('D1 04:00');
    const many = Array.from({ length: HISTORY_LINES + 5 }, (_, i) => mine(i));
    expect(automationVM(g, 'autoRepair', 'history', many).sheet.history.lines).toHaveLength(HISTORY_LINES);
    expect(automationVM(g, 'autoRepair', 'history', []).sheet.history.empty).toMatch(/^Nothing in the Log yet/);
  });
});

describe('the badge, the Dashboard and Statistics', () => {
  it('lights the badge while a learned script waits to be switched on', () => {
    const g = learned('autoRepair');
    expect(automationNeedsYou(g)).toBe(true);
    g.world.automation.scripts.autoRepair.on = true;
    expect(automationNeedsYou(g)).toBe(false);
  });

  it("lights it when the next era's automation goal is short and a level is affordable", () => {
    const g = learned('autoRepair', 1, true);
    g.world.automation.scripts.autoRepair.jobs = 3;
    g.world.era = 2;
    touchMods(g.world);
    g.world.cash = 0;
    expect(automationNeedsYou(g)).toBe(false);
    g.world.cash = 100_000;
    expect(automationNeedsYou(g)).toBe(true);
  });

  it('sums the scripts up on the Dashboard, naming the ones learned and off', () => {
    const g = learned('autoService', 1, true, learned('autoRepair'));
    const s = progressVM(g).scripts;
    expect(s).toMatchObject({ level: `2 / ${MAX}`, running: `1 running · 2 of ${SCRIPT_IDS.length} learned`, waiting: `Learned and switched off: ${SCRIPT_TEXT.autoRepair.name}.` });
    expect(s.levelPct).toBeCloseTo((100 * 2) / MAX);
    expect(progressVM(createGame(5)).scripts.waiting).toBeNull();
  });

  it('has an Automation section in Statistics', () => {
    const sec = statisticsVM(learned('autoRepair', 2, true)).sections.find((x) => x.id === 'automation');
    expect(sec?.rows.map((r) => r.label)).toEqual(['Level:', 'Hands-off:', 'Fees:']);
    expect(sec?.rows[0]?.value).toBe(`2 / ${MAX}`);
    expect(sec?.rows[2]?.value).toBe(fee('autoRepair', 2));
  });
});
