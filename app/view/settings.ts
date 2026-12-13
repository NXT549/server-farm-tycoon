// Settings kept on this computer (DESIGN §27.5, decision V21): the display choices from the Settings dialog, in
// the save store's kv under one key, so they outlive a new company and a reload but never travel with a save file.
// Pure: reading tolerates anything (an old build's value, a hand-edited one) and falls back field by field.

export interface Settings {
  /** Scanlines over the whole page (off by default). */
  crt: boolean;
  /** Fewer moving things: the marching ants stand still, cinematics skip to their end, and the room's effects (V23
   *  M112: floaters, script bubbles, sparks, smoke, mist, shimmer) are off. */
  reducedMotion: boolean;
}

/** The kv key the settings live under. */
export const SETTINGS_KEY = 'settings';

/** The first-run settings; reduced motion follows the system's own setting. */
export function defaultSettings(systemReducedMotion = false): Settings {
  return { crt: false, reducedMotion: systemReducedMotion };
}

/** Settings from whatever the kv holds: each field kept if it is the right type, else the default. */
export function readSettings(raw: unknown, fallback: Settings = defaultSettings()): Settings {
  if (raw === null || typeof raw !== 'object') return { ...fallback };
  const r = raw as Record<string, unknown>;
  return {
    crt: typeof r.crt === 'boolean' ? r.crt : fallback.crt,
    reducedMotion: typeof r.reducedMotion === 'boolean' ? r.reducedMotion : fallback.reducedMotion,
  };
}
