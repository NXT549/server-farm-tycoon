// The Log (DESIGN §27.4): the HQ window's console. It replaces v2.0's feed, whose notes faded after six seconds, so
// nothing the game says is missed while the player looks elsewhere. Events become lines through the sentence
// catalogue (eventText), each led by the pixel icon the catalogue gives it. Pure: the clock is
// passed in, and the tick stamps come from the game, so it is all testable without timers.
import { BALANCE } from '../../content/index';
import type { GameEvent } from '../../core/index';
import type { IconId } from '../icons/index';
import { eventText, type EventLevel } from '../text/en';

/** Who is speaking: the system to HQ, a story moment, the system answering the player, or a person (M97). */
export type LogSource = 'sys' | 'story' | 'you' | 'people';

export interface LogLine {
  id: number;
  /** The game tick it was logged at, for the stamp; null for the player's own notes ("SYS -> YOU"). */
  tick: number | null;
  source: LogSource;
  level: EventLevel;
  icon: IconId | null;
  /** A story moment's title. */
  title?: string;
  /** Who is speaking, for the people's lines (M97): a player's handle, a client, a researcher, a site. */
  who?: string;
  text: string;
}

/** A story moment shown for a while in its own small window, as well as in the Log. */
export interface MomentPop {
  line: LogLine;
  /** performance.now()-style milliseconds after which it closes by itself. */
  until: number;
}

let nextId = 1;

/** One line, led by its pixel icon when it has one. */
export function lineFor(level: EventLevel, text: string, tick: number | null, source: LogSource = 'sys', icon: IconId | null = null): LogLine {
  return { id: nextId++, tick, source, level, icon, text };
}

/** What the sentence catalogue says about these events, as lines. Events with no sentence are skipped. */
export function linesFor(events: readonly GameEvent[], tick: number): LogLine[] {
  const out: LogLine[] = [];
  for (const e of events) {
    const line = eventText(e);
    if (!line) continue;
    if (line.level === 'card') out.push({ id: nextId++, tick, source: 'story', level: 'info', icon: null, title: line.title, text: line.text });
    else out.push(lineFor(line.level, line.text, tick, 'sys', line.icon ?? null));
  }
  return out;
}

/** The log after adding lines: newest last, at most BALANCE.ui.logLines kept. */
export function pushLines(list: readonly LogLine[], lines: readonly LogLine[], max: number = BALANCE.ui.logLines): LogLine[] {
  const all = [...list, ...lines];
  return all.length > max ? all.slice(all.length - max) : all;
}

/** The newest story moment among these lines, as a popup that closes after BALANCE.ui.momentMs. */
export function momentFrom(lines: readonly LogLine[], now: number): MomentPop | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    if (l && l.source === 'story') return { line: l, until: now + BALANCE.ui.momentMs };
  }
  return null;
}

/** "D3 14:00": the day and hour a line was logged at. */
export function stampOf(tick: number): string {
  const perDay = BALANCE.time.ticksPerDay;
  return `D${Math.floor(tick / perDay) + 1} ${String(tick % perDay).padStart(2, '0')}:00`;
}

/** The speaker, as the console prints it. */
export function speakerOf(line: LogLine): string {
  switch (line.source) {
    case 'sys':
      return 'SYS -> HQ:';
    case 'you':
      return 'SYS -> YOU:';
    case 'story':
      return '';
    case 'people':
      return line.who ? `${line.who}:` : '';
  }
}
