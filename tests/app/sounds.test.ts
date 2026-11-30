// Sound mapping (DESIGN §18.4; ported to the core's events at M100): which game events make which sound, throttled
// and capped. app/audio/sounds.ts is pure (no DOM, no clock); app/audio/engine.ts is checked in the browser.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import type { GameEvent } from '../../core/index';
import { soundForEvent, soundsFor, type SoundMemory } from '../../app/audio/sounds';

const failed: GameEvent = { t: 'server.failed', rack: 1, cause: 'heat', x: 0, y: 0 };

describe('soundForEvent', () => {
  it('maps game events to sounds', () => {
    expect(soundForEvent({ t: 'income', rack: 1, amount: 5 })).toBeNull();
    expect(soundForEvent(failed)).toBe('crackle');
    expect(soundForEvent({ t: 'server.worn', rack: 1 })).toBe('worn');
    expect(soundForEvent({ t: 'era', era: 3 })).toBe('fanfare');
    expect(soundForEvent({ t: 'bankrupt' })).toBe('gameOver');
    expect(soundForEvent({ t: 'power.fuse' })).toBe('powerDown');
    expect(soundForEvent({ t: 'breakthrough', tech: 'fanWall' })).toBe('chime');
    expect(soundForEvent({ t: 'ddos.started', strength: 5, defence: 1 })).toBe('siren');
    expect(soundForEvent({ t: 'uptime.perfect', rep: 1 })).toBe('ding');
    expect(soundForEvent({ t: 'power.overload' })).toBe('alarm');
  });
});

describe('soundsFor', () => {
  it('plays each sound once per batch, and a failure crackle replaces the alarm after it', () => {
    expect(soundsFor([failed, { t: 'power.overload' }, { ...failed, rack: 2 }], 0, {})).toEqual(['crackle']);
  });

  it('throttles repeats and lets them through again later', () => {
    const mem: SoundMemory = {};
    const ev: GameEvent[] = [{ t: 'breakthrough', tech: 'pdu' }];
    const gap = BALANCE.audio.throttleMs.chime ?? BALANCE.audio.defaultThrottleMs;
    expect(soundsFor(ev, 1000, mem)).toEqual(['chime']);
    expect(soundsFor(ev, 1000 + gap - 1, mem)).toEqual([]);
    expect(soundsFor(ev, 1000 + gap, mem)).toEqual(['chime']);
  });

  it('caps a batch at maxVoices, most important first, and is deterministic', () => {
    const batch: GameEvent[] = [{ t: 'uptime.perfect', rep: 1 }, { t: 'server.worn', rack: 1 }, failed, { t: 'era', era: 2 }, { t: 'breakthrough', tech: 'ups' }];
    const out = soundsFor(batch, 0, {});
    expect(out).toHaveLength(BALANCE.audio.maxVoices);
    expect(out[0]).toBe('fanfare');
    expect(out).toContain('crackle');
    expect(soundsFor(batch, 0, {})).toEqual(out);
  });
});
