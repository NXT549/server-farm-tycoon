import { describe, expect, it } from 'vitest';
import { createRng, rngInt, rngNext } from '../src/rng';
import { formatClock, formatMoney } from '../src/format';
import { advance } from '../src/loop';
import { createInitialState } from '../src/state';
import { tick, runTicks } from '../src/sim/tick';
import { deepFreeze } from './helpers';

describe('rng (spec §2: same seed + same inputs = same game)', () => {
  it('produces the same sequence for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    for (let i = 0; i < 100; i++) expect(rngNext(a)).toBe(rngNext(b));
  });

  it('differs between seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    const seqA = Array.from({ length: 5 }, () => rngNext(a));
    const seqB = Array.from({ length: 5 }, () => rngNext(b));
    expect(seqA).not.toEqual(seqB);
  });

  it('continues identically after a JSON round-trip (save/load)', () => {
    const a = createRng(7);
    for (let i = 0; i < 10; i++) rngNext(a);
    const b = JSON.parse(JSON.stringify(a)) as typeof a;
    for (let i = 0; i < 50; i++) expect(rngNext(b)).toBe(rngNext(a));
  });

  it('rngInt stays within inclusive bounds and returns values in [0,1) for rngNext', () => {
    const r = createRng(3);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const v = rngInt(r, 48, 96);
      expect(v).toBeGreaterThanOrEqual(48);
      expect(v).toBeLessThanOrEqual(96);
      seen.add(v);
      const f = rngNext(r);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(1);
    }
    expect(seen.has(48) && seen.has(96)).toBe(true);
  });
});

describe('clock (spec §3)', () => {
  it('formats ticks as Day N, HH:00', () => {
    expect(formatClock(0)).toBe('Day 1, 00:00');
    expect(formatClock(23)).toBe('Day 1, 23:00');
    expect(formatClock(24)).toBe('Day 2, 00:00');
    expect(formatClock(2 * 24 + 14)).toBe('Day 3, 14:00');
  });

  it('formats money', () => {
    expect(formatMoney(12340)).toBe('$12,340');
    expect(formatMoney(-1200)).toBe('-$1,200');
    expect(formatMoney(7, 2)).toBe('$7.00');
  });
});

describe('fixed-timestep accumulator (spec §2)', () => {
  const ticksOver = (ms: number, speed: number, frame = 16) => {
    let acc = 0;
    let total = 0;
    for (let t = 0; t < ms; t += frame) {
      const r = advance(acc, frame, speed);
      acc = r.acc;
      total += r.ticks;
    }
    return total;
  };

  it('runs 1/2/4 ticks per second at 1×/2×/4× and none when paused', () => {
    expect(ticksOver(10_000, 0)).toBe(0);
    expect(ticksOver(10_000, 1)).toBeCloseTo(10, -0.5);
    expect(ticksOver(10_000, 2)).toBeCloseTo(20, -0.5);
    expect(ticksOver(10_000, 4)).toBeCloseTo(40, -0.5);
  });

  it('clamps a long frame so a sleeping tab does not burst', () => {
    expect(advance(0, 60_000, 4).ticks).toBe(1);
  });
});

describe('tick', () => {
  it('starts paused at Day 1 and advances one hour per tick without mutating input', () => {
    const s = deepFreeze(createInitialState(1));
    expect(s.speed).toBe(0);
    const next = tick(s).state;
    expect(next.tick).toBe(1);
    expect(s.tick).toBe(0);
    expect(runTicks(s, 24).state.tick).toBe(24);
  });

  it('is deterministic for the same seed', () => {
    const a = runTicks(createInitialState(99), 200).state;
    const b = runTicks(createInitialState(99), 200).state;
    expect(a).toEqual(b);
  });
});
