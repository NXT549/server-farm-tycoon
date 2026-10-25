// Which sounds a batch of sim events plays (DESIGN §18.4). Pure: the caller passes the time and the
// throttle memory, so this runs under Node for tests. Synthesis lives in audio.ts.
import { BALANCE } from '../balance';
import type { SimEvent } from '../state';

export type SoundId =
  | 'click'
  | 'place'
  | 'error'
  | 'chime'
  | 'ding'
  | 'warn'
  | 'alarm'
  | 'siren'
  | 'crackle'
  | 'worn'
  | 'fanfare'
  | 'achievement'
  | 'powerDown'
  | 'stamp'
  | 'gem'
  | 'swell'
  | 'gameOver';

/** Last time (ms) each sound played, for throttling. */
export type SoundMemory = Partial<Record<SoundId, number>>;

/** The sound one event asks for, before throttling. Toasts are matched by level plus a few keywords. */
export function soundForEvent(ev: SimEvent): SoundId | null {
  switch (ev.type) {
    case 'income':
      return null; // every tick: far too often to hear
    case 'serverFailed':
      return 'crackle';
    case 'serverWorn':
      return 'worn';
    case 'tierUp':
    case 'won':
      return 'fanfare';
    case 'breakthrough':
      return 'chime';
    case 'moment':
      return 'swell';
    case 'gameOver':
      return 'gameOver';
    case 'toast': {
      const t = ev.text;
      if (t.startsWith('🏆')) return 'achievement';
      if (t.includes('DDoS')) return 'siren';
      if (ev.level === 'info') return /complete|\+\$/.test(t) ? 'chime' : 'ding';
      if (ev.level === 'warn') return 'warn';
      return 'alarm';
    }
  }
}

/** A failure toast follows its crackle; the alarm would only double it. */
const COVERED_BY: Partial<Record<SoundId, SoundId>> = { alarm: 'crackle', warn: 'worn' };

/**
 * Sounds to play now for these events: each id at most once per batch and once per its throttle,
 * the loudest few first, never more than `maxVoices`. Updates `memory`.
 */
export function soundsFor(events: readonly SimEvent[], now: number, memory: SoundMemory): SoundId[] {
  const A = BALANCE.audio;
  const wanted = new Set<SoundId>();
  for (const ev of events) {
    const id = soundForEvent(ev);
    if (id) wanted.add(id);
  }
  for (const [id, cover] of Object.entries(COVERED_BY) as [SoundId, SoundId][]) if (wanted.has(cover)) wanted.delete(id);
  const out: SoundId[] = [];
  for (const id of A.priority as readonly SoundId[]) {
    if (!wanted.has(id) || out.length >= A.maxVoices) continue;
    const lastAt = memory[id];
    if (lastAt !== undefined && now - lastAt < (A.throttleMs[id] ?? A.defaultThrottleMs)) continue;
    memory[id] = now;
    out.push(id);
  }
  return out;
}
