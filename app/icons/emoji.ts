// The emoji bridge (decision RB-L8). Until M93 retires the parity tests, the sentences in app/text and the era
// icons in content/ must stay word for word what the legacy said, emoji included. Nothing on screen may show an
// emoji, so the UI draws each one as its pixel icon instead (richParts, for text the player reads) or drops it
// (plainText, for tooltips, which can't hold an image). tests/app/no-emoji.test.ts fails if an emoji in app/text
// or content has no icon here. ★ ☆ stay: they are typographic stars the font draws in one colour (RB-L8).
import type { IconId } from './index';

export const EMOJI_ICON: Readonly<Record<string, IconId>> = {
  '🎮': 'gamepad', '🕹': 'gamepad', '💡': 'idea', '🏆': 'trophy', '🥈': 'medal', '⚡': 'bolt', '🧰': 'toolbox',
  '🌐': 'network', '🌍': 'globe', '🤝': 'briefcase', '🛡': 'shield', '🔌': 'plug', '📰': 'news', '📜': 'scroll',
  '📈': 'trendUp', '📉': 'trendDown', '🏢': 'building', '🎉': 'party', '🚀': 'rocket', '🔧': 'wrench', '🛠': 'wrench',
  '🔨': 'hammer', '☰': 'tower', '🔒': 'lock', '🏦': 'bank', '❤': 'heart', '❄': 'snow', '☀': 'sun', '🧩': 'puzzle',
  '🔥': 'fire', '📣': 'megaphone', '💰': 'moneyBag', '💵': 'cash', '🎁': 'gift', '🌡': 'thermo', '🪂': 'parachute',
  '🤖': 'robot', '🗄': 'shelf', '🔋': 'battery', '🔊': 'speaker', '🔇': 'speakerOff', '👥': 'people', '🎨': 'palette',
  '⭐': 'star', '✂': 'scissors', '⚠': 'warning', '🧱': 'brick', '🧊': 'ice', '🚪': 'door', '🗺': 'map', '🗡': 'sword',
  '🖥': 'computer', '🔄': 'ups', '🔀': 'netSwitch', '📦': 'box', '📊': 'chart', '📄': 'page', '💨': 'fanWall',
  '💥': 'boom', '🐌': 'snail', '🏭': 'factory', '🏠': 'house', '🏚': 'house', '🏙': 'city', '🏗': 'crane',
  '🏖': 'beach', '🏎': 'car', '🏁': 'flag', '🎲': 'dice', '🎯': 'target', '🎬': 'clapper', '🎪': 'tent',
  '🎄': 'xmas', '🍄': 'mushroom', '🍂': 'leaf', '🌸': 'flower', '🌳': 'oak', '🌀': 'boxFan', '⬆': 'upgrade',
  '☂': 'umbrella', '⏸': 'pause', '⏱': 'stopwatch', '⏩': 'fast', '⌨': 'keyboard',
};

/** Typographic glyphs that stay as text (RB-L8): rating stars. ◆ is not pictographic, so it never matches. */
export const KEEP_AS_TEXT: ReadonlySet<string> = new Set(['★', '☆']);

/** One pictograph, with the variation selector that may follow it. */
const EMOJI = /\p{Extended_Pictographic}️?/gu;

export type RichPart = { k: 'text'; text: string } | { k: 'icon'; id: IconId };

const bare = (e: string): string => e.replace('️', '');

/** Keycap emoji (a digit with a combining keycap), which the pictograph class does not cover: drawn as the digit. */
const KEYCAP = /([0-9#*])️?⃣/gu;
const unkey = (text: string): string => text.replace(KEYCAP, '$1');

/** True for a keycap emoji, which the UI draws as its plain digit (so it needs no icon). */
export function isKeycap(e: string): boolean {
  return /^[0-9#*]️?⃣$/u.test(e);
}

/** The icon for one emoji, or null when it has none (the guard test makes sure that never happens). */
export function iconForEmoji(emoji: string): IconId | null {
  return EMOJI_ICON[bare(emoji)] ?? null;
}

/** Text split into runs of words and the icons that stand for its emoji. Kept glyphs stay in the text. */
export function richParts(raw: string): RichPart[] {
  const text = unkey(raw);
  const out: RichPart[] = [];
  let at = 0;
  for (const m of text.matchAll(EMOJI)) {
    if (KEEP_AS_TEXT.has(bare(m[0]))) continue;
    const i = m.index;
    if (i > at) out.push({ k: 'text', text: text.slice(at, i) });
    const id = iconForEmoji(m[0]);
    if (id) out.push({ k: 'icon', id });
    at = i + m[0].length;
  }
  if (at < text.length) out.push({ k: 'text', text: text.slice(at) });
  return out;
}

/** Text with its emoji removed (and the space each one leaves), for tooltips and the document title. */
export function plainText(text: string): string {
  return unkey(text)
    .replace(EMOJI, (e) => (KEEP_AS_TEXT.has(bare(e)) ? e : '\u0000'))
    .replace(/\u0000 ?/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** A leading emoji as an icon and the rest of the line, for log lines ("💡 Fan Walls learned"). */
export function leadingIcon(text: string): { icon: IconId | null; rest: string } {
  const m = /^(\p{Extended_Pictographic}️?)\s*/u.exec(text);
  if (!m || KEEP_AS_TEXT.has(bare(m[1] ?? ''))) return { icon: null, rest: text };
  return { icon: iconForEmoji(m[1] ?? ''), rest: text.slice(m[0].length) };
}

/** Every emoji in a text, keycaps included, for the guard test. */
export function emojiIn(text: string): string[] {
  return [...[...text.matchAll(EMOJI)].map((m) => bare(m[0])).filter((e) => !KEEP_AS_TEXT.has(e)), ...[...text.matchAll(KEYCAP)].map((m) => m[0])];
}
