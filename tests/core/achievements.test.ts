// Achievements (V22, DESIGN §28.5.3): the studio's retire and are never earned again; three new ones follow the
// scripts (Hello, Cron; Maxed Out; Lights Out), checked in the stats step after lights out is recorded.
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_IDS, BALANCE, RETIRED_ACHIEVEMENTS, SCRIPT_IDS, type ScriptId } from '../../content/index';
import { createGame, tick, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { ACHIEVED } from '../../core/queries/achievements';
import { ACHIEVEMENT_TEXT } from '../../app/text/achievements';

const AU = BALANCE.automation;

/** Learns `id` at `level`, switched on, as a bought level leaves it. */
function learn(g: Game, id: ScriptId, level: number): void {
  g.world.automation.scripts[id] = { level, on: true, nextAt: g.world.tick + BALANCE.time.ticksPerDay, jobs: 0 };
  touchMods(g.world);
}

describe('the scripts achievements', () => {
  it('Hello, Cron: the first script learned', () => {
    const g = createGame(1);
    expect(SCRIPT_IDS.every((id) => g.world.automation.scripts[id].level === 0)).toBe(true);
    expect(ACHIEVED.helloCron(g)).toBe(false);
    learn(g, 'autoRepair', 1);
    expect(ACHIEVED.helloCron(g)).toBe(true);
  });

  it('Maxed Out: one script at its last level', () => {
    const g = createGame(1);
    learn(g, 'salesDesk', AU.maxLevel - 1);
    expect(ACHIEVED.maxedOut(g)).toBe(false);
    learn(g, 'salesDesk', AU.maxLevel);
    expect(ACHIEVED.maxedOut(g)).toBe(true);
  });

  it('Lights Out: earned in the tick lights out is recorded, in Autonomy with every script at its last level', () => {
    const g = createGame(1);
    g.world.era = AU.alwaysOnEra;
    g.world.cash = BALANCE.economy.winLifetime; // the scripts' fees must not bankrupt the company first
    for (const id of SCRIPT_IDS) learn(g, id, AU.maxLevel);
    expect(ACHIEVED.lightsOut(g)).toBe(false);
    const events = tick(g);
    expect(g.world.automation.lightsOutAt).not.toBeNull();
    expect(g.profile.achievements).toEqual(expect.arrayContaining(['helloCron', 'maxedOut', 'lightsOut', 'handsOff']));
    const told = events.flatMap((e) => (e.t === 'achievement' ? [e.id] : []));
    expect(told).toEqual(expect.arrayContaining(['helloCron', 'maxedOut', 'lightsOut']));
  });

  it('is not lights out one level short', () => {
    const g = createGame(1);
    g.world.era = AU.alwaysOnEra;
    g.world.cash = BALANCE.economy.winLifetime;
    for (const id of SCRIPT_IDS) learn(g, id, AU.maxLevel);
    learn(g, 'orchestrator', AU.maxLevel - 1);
    tick(g);
    expect(g.world.automation.lightsOutAt).toBeNull();
    expect(g.profile.achievements).not.toContain('lightsOut');
  });
});

describe('the retired achievements', () => {
  it('can never be earned again', () => {
    const g = createGame(1);
    for (const id of SCRIPT_IDS) learn(g, id, AU.maxLevel);
    for (const id of RETIRED_ACHIEVEMENTS) expect(ACHIEVED[id](g)).toBe(false);
  });

  it('say so in their goal, and the others do not', () => {
    for (const id of ACHIEVEMENT_IDS) {
      expect(ACHIEVEMENT_TEXT[id].goal.includes('(retired)')).toBe(RETIRED_ACHIEVEMENTS.includes(id));
    }
  });
});
