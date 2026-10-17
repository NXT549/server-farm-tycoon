import { describe, expect, it } from 'vitest';
import { dismissHints } from '../src/actions';
import { createInitialState } from '../src/state';
import { runSeed } from '../tools/balance-sim';

describe('balance sim (spec §13)', () => {
  it('runs headless and is deterministic per seed', () => {
    const a = runSeed(3, 40);
    const b = runSeed(3, 40);
    expect(a).toEqual(b);
    expect(a.firstServed).toBeDefined();
    expect(a.gross).toBeGreaterThan(0);
    expect(runSeed(4, 40)).not.toEqual(a);
  });
});

describe('first-run hints (spec §9)', () => {
  it('can be dismissed', () => {
    const r = dismissHints(createInitialState(1));
    expect(r.ok && r.state.flags.hintsDismissed).toBe(true);
  });
});
