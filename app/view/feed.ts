// The feed (rebuild step 8.2): the old toasts, short-lived, never over the controls (DESIGN §25.9). Events and
// refusals become items with a lifetime; the clock is passed in, so all of it is testable without timers.
import { BALANCE } from '../../content/index';
import type { GameEvent } from '../../core/index';
import { eventText, type EventLevel } from '../text/en';

export interface FeedItem {
  id: number;
  /** A moment card has a title; a note has an icon and one line. */
  title?: string;
  level: EventLevel | 'card';
  icon: string;
  text: string;
  /** performance.now()-style milliseconds after which the item goes. */
  until: number;
}

const LEADING_ICON = /^(\p{Extended_Pictographic}️?)\s*/u;
const FALLBACK_ICON: Record<EventLevel, string> = { bad: '⚠', warn: '•', info: '·' };

let nextId = 1;

/** One line of text as a note: a leading emoji becomes the icon. */
export function noteItem(level: EventLevel, text: string, now: number): FeedItem {
  const m = LEADING_ICON.exec(text);
  return { id: nextId++, level, icon: m?.[1] ?? FALLBACK_ICON[level], text: m ? text.slice(m[0].length) : text, until: now + BALANCE.ui.toastMs };
}

/** What the sentence catalogue says about these events, as feed items. Events with no sentence are skipped. */
export function itemsFor(events: readonly GameEvent[], now: number): FeedItem[] {
  const out: FeedItem[] = [];
  for (const e of events) {
    const line = eventText(e);
    if (!line) continue;
    if (line.level === 'card') out.push({ id: nextId++, level: 'card', icon: '', title: line.title, text: line.text, until: now + BALANCE.ui.momentMs });
    else out.push(noteItem(line.level, line.text, now));
  }
  return out;
}

/** The list after adding items: newest last, at most maxToasts kept. */
export function pushItems(list: readonly FeedItem[], items: readonly FeedItem[]): FeedItem[] {
  return [...list, ...items].slice(-BALANCE.ui.maxToasts);
}

/** The list without what has expired. Returns the same array when nothing did, so a signal does not fire. */
export function pruneItems(list: readonly FeedItem[], now: number): readonly FeedItem[] {
  return list.some((x) => x.until <= now) ? list.filter((x) => x.until > now) : list;
}
