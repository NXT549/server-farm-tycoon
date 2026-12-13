// The Log (DESIGN §27.4): the HQ window's console. It replaces v2.0's feed, whose notes faded after six seconds, so
// nothing the game says is missed while the player looks elsewhere. Events become lines through the sentence
// catalogue (eventText), each led by the pixel icon the catalogue gives it. Pure: the clock is
// passed in, and the tick stamps come from the game, so it is all testable without timers.
import { BALANCE, type ScriptId } from '../../content/index';
import type { GameEvent } from '../../core/index';
import type { IconId } from '../icons/index';
import { SCRIPT_ICON } from '../icons/maps';
import { eventText, scriptRanText, type EventLevel } from '../text/en';
import { SCRIPT_TEXT } from '../text/labels';

/** Who is speaking: the system to HQ, a story moment, the system answering the player, a person (M97), or a script (V22, M106). */
export type LogSource = 'sys' | 'story' | 'you' | 'people' | 'script';

export interface LogLine {
  id: number;
  /** The game tick it was logged at, for the stamp; null for the player's own notes ("SYS -> YOU"). */
  tick: number | null;
  source: LogSource;
  level: EventLevel;
  icon: IconId | null;
  /** A story moment's title. */
  title?: string;
  /** Who is speaking, for the people's lines (M97): a player's handle, a client, a researcher, a site; a script's name. */
  who?: string;
  /** The script that did it, for a script's line: the Automation program's History tab lists them. */
  script?: ScriptId;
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

/** One event as a line, or null when the sentence catalogue has nothing to say about it. */
function lineOf(e: GameEvent, tick: number): LogLine | null {
  const line = eventText(e);
  if (!line) return null;
  if (line.level === 'card') return { id: nextId++, tick, source: 'story', level: 'info', icon: null, title: line.title, text: line.text };
  return lineFor(line.level, line.text, tick, 'sys', line.icon ?? null);
}

/**
 * The events a script's job reports, one a job: a client placed (accepted, renewed or moved), a rack tuned. A script
 * runs its jobs as commands (core/systems/automation.ts), and only commands report these, so in a tick's events the
 * ones since the last script.ran are the next script's own.
 */
const CHORE_EVENTS: ReadonlySet<GameEvent['t']> = new Set(['client.placed', 'rack.tuned']);

/**
 * What the sentence catalogue says about these events, as lines. Events with no sentence are skipped. A script's run
 * is one line of its own, which tells its jobs' events (V22, M106): those are held back until the script.ran that
 * follows them, and told as lines of their own only when none does (a command the player gave).
 */
export function linesFor(events: readonly GameEvent[], tick: number): LogLine[] {
  const out: LogLine[] = [];
  let held: GameEvent[] = [];
  const tell = (list: readonly GameEvent[]): void => {
    for (const e of list) {
      const line = lineOf(e, tick);
      if (line) out.push(line);
    }
  };
  for (const e of events) {
    if (e.t === 'script.ran') {
      out.push({ id: nextId++, tick, source: 'script', level: 'info', icon: SCRIPT_ICON[e.script], who: SCRIPT_TEXT[e.script].name, script: e.script, text: scriptRanText(e, held) });
      held = [];
    } else if (CHORE_EVENTS.has(e.t)) {
      held.push(e);
    } else {
      tell(held);
      held = [];
      tell([e]);
    }
  }
  tell(held);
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
    case 'script':
      return line.who ? `${line.who}:` : '';
  }
}
