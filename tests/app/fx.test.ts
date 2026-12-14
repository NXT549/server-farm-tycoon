// The effects layer (V23 M112, decision UI7): two fixed pools, fed by the tick's events and by what stands in the
// room. The pictures are checked in the browser; this holds the rules: the pools never grow, income comes as one
// floater a cluster every few seconds, bonuses are gold, scripts mark where they worked, trouble smokes and sparks,
// and nothing plays while the effects are off (Reduced motion, a frozen clock).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import type { Game, GameEvent } from '../../core/index';
import { anchorOf } from '../../core/queries/contracts';
import { touchTopology } from '../../core/ops/_rev';
import { BONUS_COLOUR, floatText, Fx, INCOME_COLOUR, INCOME_EVERY_S, SPARKS } from '../../app/canvas/layers/fx';
import { HALF_T, T } from '../../app/canvas/frame';
import { SCRIPT_ICON } from '../../app/icons/maps';
import { gameWith, type ServerSpec } from '../core/helpers';

const MS_PER_SECOND = 1000;
/** One frame at 60 a second. */
const FRAME_MS = 16;
/** Long enough for any particle to have lived its life. */
const LONG_MS = 10 * MS_PER_SECOND;

/** Runs the layer for `ms` of real time, a frame at a time. */
function run(fx: Fx, g: Game, ms: number): void {
  for (let t = 0; t < ms; t += FRAME_MS) fx.update(g, FRAME_MS);
}

/** Two racks at (2, 2) and (4, 2); `link` cables them into one cluster. */
function racks(): { g: Game; a: number; b: number; link: () => void } {
  const g = gameWith({ holders: [{ x: 2, y: 2, servers: ['basic'] }, { x: 4, y: 2, servers: ['basic'] }] });
  const [a, b] = Object.values(g.world.entities)
    .filter((e) => e.slots)
    .map((e) => e.id);
  if (a === undefined || b === undefined) throw new Error('no racks');
  const link = (): void => {
    const id = g.world.nextId++;
    g.world.cables[id] = { id, a, b };
    touchTopology(g.world);
  };
  return { g, a, b, link };
}

const income = (rack: number, amount: number): GameEvent => ({ t: 'income', rack, amount });
/** A tile's middle in world pixels, where its effects rise from. */
const centreOf = (tx: number): number => tx * T + HALF_T;

describe('the effects layer', () => {
  it('never grows: a flood of events and a room full of trouble fill the pools, and the oldest give way', () => {
    const g = gameWith({
      holders: Array.from({ length: 8 }, (_, i) => ({ x: i, y: 0, servers: [['basic', 'failed'], ['basic', 'failed']] satisfies ServerSpec[] })),
      entities: Array.from({ length: 8 }, (_, i) => ({ kind: 'crac' as const, x: i, y: 2 })),
    });
    const fx = new Fx();
    const size = fx.size;
    for (let i = 0; i < 100; i++) fx.feed(g, [{ t: 'server.failed', rack: 0, cause: 'heat', x: 1, y: 1 }]);
    run(fx, g, 2 * MS_PER_SECOND);
    expect(fx.size).toBe(size);
    expect(fx.live).toBeGreaterThan(0);
    expect(fx.live).toBeLessThanOrEqual(size);
  });

  it("sums a cluster's income into one floater every few seconds, rising from its racks in turn", () => {
    const { g, a, b, link } = racks();
    link();
    const fx = new Fx();
    fx.feed(g, [income(a, 10), income(b, 5)]);
    fx.feed(g, [income(a, 10), income(b, 5)]);
    run(fx, g, INCOME_EVERY_S * MS_PER_SECOND - 2 * FRAME_MS);
    expect(fx.census().floats).toEqual([]);
    run(fx, g, 2 * FRAME_MS);
    expect(fx.census().floats).toEqual([{ text: floatText(30), colour: INCOME_COLOUR, x: centreOf(2) }]);
    fx.feed(g, [income(a, 3), income(b, 4)]);
    run(fx, g, INCOME_EVERY_S * MS_PER_SECOND);
    // The next floater rises from the cluster's next rack.
    expect(fx.census().floats.at(-1)).toEqual({ text: floatText(7), colour: INCOME_COLOUR, x: centreOf(4) });
  });

  it('gives each cluster its own floater', () => {
    const { g, a, b } = racks();
    const fx = new Fx();
    fx.feed(g, [income(a, 20), income(b, 0.5)]);
    run(fx, g, INCOME_EVERY_S * MS_PER_SECOND);
    expect(fx.census().floats.map((f) => [f.text, f.x])).toEqual([
      [floatText(20), centreOf(2)],
      [floatText(0.5), centreOf(4)],
    ]);
  });

  it('shows a completed contract\'s bonus in gold over the rack it ran on, though it has left the list', () => {
    const { g, b } = racks();
    const fx = new Fx();
    const mmo = anchorOf(g.world);
    if (!mmo) throw new Error('no MMO');
    mmo.host = b;
    fx.feed(g, []);
    g.world.contracts.active = g.world.contracts.active.filter((c) => c.id !== mmo.id);
    fx.feed(g, [{ t: 'contract.completed', contract: mmo.id, client: mmo.client, bonus: 1064, rep: 1 }]);
    expect(fx.census().floats).toEqual([{ text: '+$1,064', colour: BONUS_COLOUR, x: centreOf(4) }]);
  });

  it("pops a script's icon over each holder its run worked on", () => {
    const { g } = racks();
    const fx = new Fx();
    fx.feed(g, [{ t: 'script.ran', script: 'autoRepair', jobs: 2, at: [{ x: 2, y: 2 }, { x: 4, y: 2 }] }]);
    const icon = SCRIPT_ICON.autoRepair;
    expect(fx.census().marks.map((m) => m.icon)).toEqual([icon, icon]);
    run(fx, g, LONG_MS);
    expect(fx.census().marks).toEqual([]);
  });

  it('throws sparks when a server fails, and smokes over a holder with a failed server until it is repaired', () => {
    const g = gameWith({ holders: [{ x: 2, y: 2, servers: [['basic', 'failed']] }] });
    const fx = new Fx();
    fx.feed(g, [{ t: 'server.failed', rack: 0, cause: 'wear', x: 2, y: 2 }]);
    expect(fx.census().kinds.spark).toBe(SPARKS);
    run(fx, g, 2 * MS_PER_SECOND);
    expect(fx.census().kinds.spark).toBe(0);
    expect(fx.census().kinds.smoke).toBeGreaterThan(0);
    for (const e of Object.values(g.world.entities)) for (const s of e.slots ?? []) if (s) s.status = 'online';
    run(fx, g, LONG_MS);
    expect(fx.census().kinds.smoke).toBe(0);
  });

  it('gives off mist from cooling units, and shimmers only over racks with servers above the warn line', () => {
    const g = gameWith({ holders: [{ x: 2, y: 2, servers: ['basic'] }, { x: 5, y: 2 }], entities: [{ kind: 'chiller', x: 8, y: 2 }] });
    const w = g.world;
    const fx = new Fx();
    run(fx, g, 2 * MS_PER_SECOND);
    expect(fx.census().kinds).toMatchObject({ mist: expect.any(Number), shimmer: 0, smoke: 0 });
    expect(fx.census().kinds.mist).toBeGreaterThan(0);
    for (const x of [2, 5]) w.room.temps[2 * w.room.cols + x] = BALANCE.heat.warn + 1;
    run(fx, g, 2 * MS_PER_SECOND);
    expect(fx.census().kinds.shimmer).toBeGreaterThan(0);
    // A holder with no servers doesn't shimmer, however hot its tile.
    const empty = gameWith({ holders: [{ x: 5, y: 2 }] });
    empty.world.room.temps[2 * empty.world.room.cols + 5] = BALANCE.heat.crit;
    const quiet = new Fx();
    run(quiet, empty, 2 * MS_PER_SECOND);
    expect(quiet.live).toBe(0);
  });

  it('plays nothing while off (Reduced motion, a frozen clock), and empties when turned off', () => {
    const { g, a } = racks();
    const fx = new Fx();
    fx.on = false;
    fx.feed(g, [income(a, 50), { t: 'server.failed', rack: a, cause: 'heat', x: 2, y: 2 }, { t: 'script.ran', script: 'provisioner', jobs: 1, at: [{ x: 2, y: 2 }] }]);
    run(fx, g, LONG_MS);
    expect(fx.live).toBe(0);
    fx.on = true;
    fx.feed(g, [{ t: 'server.failed', rack: a, cause: 'heat', x: 2, y: 2 }]);
    expect(fx.live).toBe(SPARKS);
    fx.on = false;
    expect(fx.live).toBe(0);
  });

  it('writes amounts short enough for the room: cents under $10, then dollars, thousands and millions', () => {
    expect(floatText(0.45)).toBe('+$0.45');
    expect(floatText(1234)).toBe('+$1,234');
    expect(floatText(12_345)).toBe('+$12.3K');
    expect(floatText(2_500_000)).toBe('+$2.50M');
  });
});
