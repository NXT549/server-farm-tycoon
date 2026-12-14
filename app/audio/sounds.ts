// Which sounds a batch of game events plays (DESIGN §18.4; M100). Pure: the caller passes the time and the throttle
// memory, so this runs under Node for tests. Synthesis is engine.ts. Events with no sentence of their own fall back to
// the level of the Log line they make: info dings, warnings warn, bad news sounds the alarm.
import { BALANCE } from '../../content/index';
import type { GameEvent } from '../../core/index';
import { eventText } from '../text/en';

export type SoundId =
  | 'click' | 'place' | 'error' | 'chime' | 'ding' | 'warn' | 'alarm' | 'siren' | 'crackle' | 'worn'
  | 'fanfare' | 'achievement' | 'powerDown' | 'stamp' | 'gem' | 'swell' | 'gameOver';

/** Last time (ms) each sound played, for throttling. */
export type SoundMemory = Partial<Record<SoundId, number>>;

/** The sound one event asks for, before throttling. */
export function soundForEvent(ev: GameEvent): SoundId | null {
  switch (ev.t) {
    case 'income':
      return null; // every tick: far too often to hear
    case 'server.failed':
      return 'crackle';
    case 'server.worn':
    case 'wear.warning':
      return 'worn';
    case 'power.fuse':
      return 'powerDown';
    case 'era':
    case 'won':
      return 'fanfare';
    case 'breakthrough':
    case 'research.done':
    case 'infra.done':
    case 'contract.completed':
      return 'chime';
    case 'achievement':
    case 'milestone':
      return 'achievement';
    case 'moment':
      return 'swell';
    case 'bankrupt':
      return 'gameOver';
    case 'ddos.started':
    case 'ddos.warned':
      return 'siren';
    default: {
      const line = eventText(ev);
      if (!line || line.level === 'card') return null;
      return line.level === 'info' ? 'ding' : line.level === 'warn' ? 'warn' : 'alarm';
    }
  }
}

/** A failure line follows its crackle; the alarm would only double it. */
const COVERED_BY: Partial<Record<SoundId, SoundId>> = { alarm: 'crackle', warn: 'worn' };

/**
 * Sounds to play now for these events: each id at most once per batch and once per its throttle, the loudest few
 * first, never more than `maxVoices`. Updates `memory`.
 */
export function soundsFor(events: readonly GameEvent[], now: number, memory: SoundMemory): SoundId[] {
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
