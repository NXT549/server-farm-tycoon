// v0.6 sound mapping (DESIGN §18.4): which sim events make which sound, throttled and capped.
// render/sounds.ts is pure (no DOM, no clock); render/audio.ts is checked in the browser.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/balance';
import { soundForEvent, soundsFor, type SoundMemory } from '../src/render/sounds';
import type { SimEvent } from '../src/state';

const toast = (level: 'info' | 'warn' | 'bad', text: string): SimEvent => ({ type: 'toast', level, text });

describe('soundForEvent', () => {
  it('maps sim events to sounds', () => {
    expect(soundForEvent({ type: 'income', rackId: 1, amount: 5 })).toBeNull();
    expect(soundForEvent({ type: 'serverFailed', rackId: 1 })).toBe('crackle');
    expect(soundForEvent({ type: 'serverWorn', rackId: 1 })).toBe('worn');
    expect(soundForEvent({ type: 'tierUp', tier: 3 })).toBe('fanfare');
    expect(soundForEvent({ type: 'gameOver' })).toBe('gameOver');
    expect(soundForEvent(toast('info', '🏆 Achievement: Packed'))).toBe('achievement');
    expect(soundForEvent(toast('info', 'Acme contract complete: +$500 bonus'))).toBe('chime');
    expect(soundForEvent(toast('info', 'Perfect uptime today'))).toBe('ding');
    expect(soundForEvent(toast('warn', 'DDoS attack incoming'))).toBe('siren');
    expect(soundForEvent(toast('warn', 'Crypto crash!'))).toBe('warn');
    expect(soundForEvent(toast('bad', 'Power overload: servers tripped'))).toBe('alarm');
  });
});

describe('soundsFor', () => {
  it('plays each sound once per batch, and a failure crackle replaces its alarm toast', () => {
    const mem: SoundMemory = {};
    const out = soundsFor([{ type: 'serverFailed', rackId: 1 }, toast('bad', 'A server overheated'), { type: 'serverFailed', rackId: 2 }], 0, mem);
    expect(out).toEqual(['crackle']);
  });

  it('throttles repeats and lets them through again later', () => {
    const mem: SoundMemory = {};
    const ev = [toast('info', 'X contract complete: +$5')];
    const gap = BALANCE.audio.throttleMs.chime ?? BALANCE.audio.defaultThrottleMs;
    expect(soundsFor(ev, 1000, mem)).toEqual(['chime']);
    expect(soundsFor(ev, 1000 + gap - 1, mem)).toEqual([]);
    expect(soundsFor(ev, 1000 + gap, mem)).toEqual(['chime']);
  });

  it('caps a batch at maxVoices, most important first', () => {
    const batch: SimEvent[] = [
      toast('info', 'Perfect uptime today'),
      toast('warn', 'Crypto crash!'),
      { type: 'serverWorn', rackId: 1 },
      { type: 'serverFailed', rackId: 1 },
      { type: 'tierUp', tier: 2 },
      toast('info', 'A contract complete: +$9'),
    ];
    const out = soundsFor(batch, 0, {});
    expect(out).toHaveLength(BALANCE.audio.maxVoices);
    expect(out[0]).toBe('fanfare');
    expect(out).toContain('crackle');
  });

  it('is deterministic: same events, time and memory give the same sounds', () => {
    const batch: SimEvent[] = [toast('bad', 'Power overload'), { type: 'serverWorn', rackId: 3 }];
    expect(soundsFor(batch, 50, {})).toEqual(soundsFor(batch, 50, {}));
  });
});
