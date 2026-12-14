// Settings kept on the device (DESIGN §27.5): read back field by field, never trusting the stored shape.
import { describe, expect, it } from 'vitest';
import { defaultSettings, readSettings } from '../../app/view/settings';

describe('settings', () => {
  it('start with reduced motion as the system has it, and short numbers', () => {
    expect(defaultSettings()).toEqual({ reducedMotion: false, numbers: 'short' });
    expect(defaultSettings(true)).toEqual({ reducedMotion: true, numbers: 'short' });
  });

  it('read back what was saved, dropping the retired CRT filter (V24)', () => {
    expect(readSettings({ reducedMotion: true, numbers: 'scientific' })).toEqual({ reducedMotion: true, numbers: 'scientific' });
    expect(readSettings({ crt: true, reducedMotion: true })).toEqual({ reducedMotion: true, numbers: 'short' });
  });

  it('fall back field by field on anything else', () => {
    const fb = defaultSettings(true);
    expect(readSettings(undefined, fb)).toEqual(fb);
    expect(readSettings('crt', fb)).toEqual(fb);
    expect(readSettings({ reducedMotion: 'yes', numbers: 'roman', extra: 1 }, fb)).toEqual({ reducedMotion: true, numbers: 'short' });
    expect(readSettings({ reducedMotion: false, extra: 1 }, fb)).toEqual({ reducedMotion: false, numbers: 'short' });
  });

  it('never hand back the fallback itself, so a change to one does not change the other', () => {
    const fb = defaultSettings();
    expect(readSettings(null, fb)).not.toBe(fb);
  });
});
