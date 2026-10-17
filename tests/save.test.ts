import { describe, expect, it } from 'vitest';
import { keepPlaying, setSpeed, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { runTicks, tick } from '../src/sim/tick';
import { type GameState } from '../src/state';
import { stateWith } from './helpers';

function ok(r: ActionResult): GameState {
  if (!r.ok) throw new Error(`expected ok, got: ${r.reason}`);
  return r.state;
}

describe('save/load (spec §11)', () => {
  it('round-trips the full state, and the game continues identically', () => {
    const s = runTicks(stateWith({ seed: 11, racks: [{ x: 2, y: 2, servers: ['basic', 'basic'] }] }), 150).state;
    const r = deserialize(serialize(s));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.state).toEqual(s);
    expect(runTicks(r.state, 200).state).toEqual(runTicks(s, 200).state);
  });

  it('reports a version mismatch instead of crashing', () => {
    const s = stateWith({}) as unknown as Record<string, unknown>;
    s.saveVersion = 0;
    expect(deserialize(JSON.stringify(s))).toEqual({ ok: false, reason: 'version' });
  });

  it('handles missing and corrupt saves', () => {
    expect(deserialize(null)).toEqual({ ok: false, reason: 'missing' });
    expect(deserialize('{not json')).toEqual({ ok: false, reason: 'corrupt' });
    expect(deserialize('42')).toEqual({ ok: false, reason: 'corrupt' });
    expect(deserialize(JSON.stringify({ saveVersion: 1 }))).toEqual({ ok: false, reason: 'corrupt' });
  });
});

describe('bankruptcy (spec §10)', () => {
  it('ends the game after 48 consecutive ticks below $0', () => {
    let s = stateWith({ cash: -1 });
    s.events.nextAt = 1e9;
    s = runTicks(s, 47).state;
    expect(s.flags.gameOver).toBe(false);
    expect(s.negativeCashTicks).toBe(47);
    const r = tick(s);
    expect(r.state.flags.gameOver).toBe(true);
    expect(r.events.some((e) => e.type === 'gameOver')).toBe(true);
    // A finished game no longer ticks or accepts actions.
    expect(tick(r.state).state.tick).toBe(r.state.tick);
    expect(setSpeed(r.state, 1).ok).toBe(false);
  });

  it('resets the countdown when cash recovers', () => {
    let s = stateWith({ cash: -1 });
    s.events.nextAt = 1e9;
    s = runTicks(s, 30).state;
    s = { ...s, cash: 100 };
    s = tick(s).state;
    expect(s.negativeCashTicks).toBe(0);
  });
});

describe('winning (spec §10)', () => {
  it('flags the win once at $1M lifetime, pauses, and Keep playing resumes', () => {
    let s = stateWith({ lifetime: BALANCE.economy.winLifetime });
    s.speed = 2;
    const r = tick(s);
    expect(r.state.flags.won).toBe(true);
    expect(r.state.speed).toBe(0);
    expect(r.events.some((e) => e.type === 'won')).toBe(true);
    s = ok(keepPlaying(r.state));
    s = ok(setSpeed(s, 1));
    const again = tick(s);
    expect(again.events.some((e) => e.type === 'won')).toBe(false);
    expect(again.state.speed).toBe(1);
  });
});
