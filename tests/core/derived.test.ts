// The Derived cache (rebuild step 2.3, docs/ARCHITECTURE.md §2.5): it holds between changes, rebuilds only what
// moved, and is never stale. Until Decision 1 (M93) tests/parity checked it against the legacy helpers and after
// every ported step; since then these tests guard it on the core alone. Every command of three recorded games is
// played back with the cache checked after each command and each tick, so a command or a system that forgets its
// touchLayout / touchTopology / touchMods fails here, at the tick it happened.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { apply, createGame, tick, type Game, type LogEntry } from '../../core/index';
import { derive, derivedStats, entityAt, verifyDerived } from '../../core/derived/index';
import { touchLayout, touchMods, touchTopology } from '../../core/ops/_rev';
import { SCENARIOS, logFile, type Scenario } from '../../tools/bot/golden';

const CALLS = 1000;
const REPLAY_TIMEOUT_MS = 300_000;
/** Ticks played with no command at the end of a late game, to show the cache holds while the clock runs. */
const QUIET_TICKS = 1000;
/**
 * At most this many rebuilds of any part in those ticks. Measured at M93: bot-400d seed 1 rebuilds nothing in them;
 * the Autonomy-era autopilots reassign a cluster now and then, which moves topology (up to 10 times in the metro
 * game), so a little room is left. A cache that rebuilt every tick would be 1,000.
 */
const QUIET_REBUILDS = 10;

const scenario = (name: string, seed: number): Scenario => {
  const sc = SCENARIOS.find((x) => x.name === name && x.seed === seed);
  if (!sc) throw new Error(`no scenario ${name} seed ${seed}`);
  return sc;
};

/**
 * Plays a recorded log (the bot's commands, no bot). With `checked`, the cache is compared with a fresh rebuild
 * after every command and every tick. Returns the last company, how many checks ran and on how many ticks the
 * room had a cable (so topology was exercised).
 */
function play(sc: Scenario, checked: boolean): { g: Game; checks: number; cabledTicks: number } {
  const log = JSON.parse(readFileSync(logFile(sc), 'utf8')) as LogEntry[];
  const g = createGame(sc.seed, undefined, { location: sc.location ?? 'hometown' });
  let checks = 0;
  let cabledTicks = 0;
  const check = (at: string): void => {
    if (!checked) return;
    checks += 1;
    const stale = verifyDerived(g);
    if (stale.length) expect(stale, `${sc.name}-s${sc.seed} ${at}, tick ${g.world.tick}: Derived is stale (a missing touchLayout/touchTopology/touchMods)`).toEqual([]);
  };
  for (const entry of log) {
    if (typeof entry === 'number') {
      for (let i = 0; i < entry; i++) {
        tick(g);
        check('after a tick');
        if (checked && Object.keys(g.world.cables).length) cabledTicks += 1;
      }
      continue;
    }
    if (!apply(g, entry).ok) throw new Error(`${entry.t} refused at tick ${g.world.tick}`);
    check(`after ${entry.t}`);
  }
  return { g, checks, cabledTicks };
}

describe('Derived cache', () => {
  it('rebuilds nothing until a counter moves, then only what moved', () => {
    const g = createGame(1);
    const first = derive(g);
    const before = { ...derivedStats };
    for (let i = 0; i < CALLS; i++) expect(derive(g)).toBe(first);
    expect(derivedStats).toEqual(before);

    touchMods(g.world);
    const second = derive(g);
    expect(second).not.toBe(first);
    expect(derivedStats).toEqual({ ...before, mods: before.mods + 1 });
    expect(second.clusters).toBe(first.clusters);

    touchTopology(g.world);
    derive(g);
    expect(derivedStats).toEqual({ layout: before.layout, topology: before.topology + 1, mods: before.mods + 1 });

    touchLayout(g.world);
    derive(g);
    // A layout change can remove a node, so topology follows it.
    expect(derivedStats).toEqual({ layout: before.layout + 1, topology: before.topology + 2, mods: before.mods + 1 });
  });

  it('verifyDerived names what a missed bump left stale', () => {
    const g = createGame(2);
    derive(g);
    g.world.entities[50] = { id: 50, kind: 'shelf', x: 0, y: 0, slots: [null, null, null] };
    expect(verifyDerived(g)).toEqual(expect.arrayContaining(['entities', 'byTile', 'holders', 'clusters']));
    touchLayout(g.world);
    expect(verifyDerived(g)).toEqual([]);
    expect(entityAt(g, 0, 0)?.id).toBe(50);
  });

  it('keeps a cache per world', () => {
    const a = createGame(1);
    const b = createGame(1);
    expect(derive(a)).not.toBe(derive(b));
    expect(derive(a).mods).toEqual(derive(b).mods);
  });
});

describe('the cache is never stale in a played game', () => {
  it.each([
    ['bot-400d', 1],
    ['bot-location-desert', 1],
    ['bot-rebirth', 2],
  ] as const)(
    'after every command and every tick of %s seed %i',
    (name, seed) => {
      const sc = scenario(name, seed);
      const { checks, cabledTicks } = play(sc, true);
      expect(checks).toBeGreaterThanOrEqual(sc.days * BALANCE.time.ticksPerDay);
      expect(cabledTicks, 'the game never had a cable, so topology went untested').toBeGreaterThan(0);
    },
    REPLAY_TIMEOUT_MS,
  );

  it(
    `holds while the clock runs: ${QUIET_TICKS} late-game ticks rebuild each part at most ${QUIET_REBUILDS} times`,
    () => {
      // This replaces the parity suite's timing guard (the core tick 3× faster than the legacy one): what made
      // the core fast was the cache holding between changes, and that is what is checked here, with no clock.
      const { g } = play(scenario('bot-400d', 1), false);
      const before = { ...derivedStats };
      for (let i = 0; i < QUIET_TICKS; i++) tick(g);
      for (const k of Object.keys(before) as (keyof typeof before)[]) expect(derivedStats[k] - before[k], k).toBeLessThanOrEqual(QUIET_REBUILDS);
    },
    REPLAY_TIMEOUT_MS,
  );
});
