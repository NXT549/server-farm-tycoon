// Settings kept on the device (DESIGN §27.5): read back field by field, never trusting the stored shape.
import { describe, expect, it } from 'vitest';
import { defaultSettings, readSettings } from '../../app/view/settings';

describe('settings', () => {
  it('start with the CRT filter off, and reduced motion as the system has it', () => {
    expect(defaultSettings()).toEqual({ crt: false, reducedMotion: false });
    expect(defaultSettings(true)).toEqual({ crt: false, reducedMotion: true });
  });

  it('read back what was saved', () => {
    expect(readSettings({ crt: true, reducedMotion: true })).toEqual({ crt: true, reducedMotion: true });
  });

  it('fall back field by field on anything else', () => {
    const fb = defaultSettings(true);
    expect(readSettings(undefined, fb)).toEqual(fb);
    expect(readSettings('crt', fb)).toEqual(fb);
    expect(readSettings({ crt: 'yes', reducedMotion: false, extra: 1 }, fb)).toEqual({ crt: false, reducedMotion: false });
    expect(readSettings({ crt: true }, fb)).toEqual({ crt: true, reducedMotion: true });
  });

  it('never hand back the fallback itself, so a change to one does not change the other', () => {
    const fb = defaultSettings();
    expect(readSettings(null, fb)).not.toBe(fb);
  });
});
