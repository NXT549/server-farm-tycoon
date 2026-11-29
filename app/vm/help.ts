// The Help viewer's view-model (rebuild step 8.10, DESIGN §27.7, decision RB-L11): the Handbook's chapters as pages
// of a Windows 98 help window. Pure: a chapter with its neighbours (Previous, Next) and its "opens later" badge,
// Search over the chapters' words, and the figures (pixel icons with a caption; the Energy chapter's figure is a
// day of prices drawn from BALANCE). The words are app/text/handbook.ts; app/ui/help/Help.tsx draws them.
import { BALANCE } from '../../content/index';
import { effectiveEra, type Game } from '../../core/index';
import { bandMult, daylight, type TariffBand } from '../../core/queries/energy';
import { plainText } from '../icons/emoji';
import type { IconId } from '../icons/index';
import { HANDBOOK, chapterById, type Chapter, type FigureId } from '../text/handbook';

/** The chapter Help opens on when it has not been asked for another. */
export const FIRST_CHAPTER = 'welcome';
/** Search lists at most this many chapters. */
export const MAX_HITS = 12;
/** A search word shorter than this is ignored (it would match nearly everything). */
const MIN_WORD = 2;

export interface HelpLink {
  id: string;
  title: string;
}

export interface HelpPageVM {
  chapter: Chapter;
  prev: HelpLink | null;
  next: HelpLink | null;
  /** While the chapter's feature is still ahead: "Opens in Era 3 Data Hall". */
  badge: string | null;
}

const link = (c: Chapter | undefined): HelpLink | null => (c ? { id: c.id, title: c.title } : null);

/** The page for `id` (the first chapter when there is no such chapter). */
export function helpPage(g: Game, id: string): HelpPageVM {
  const chapter = chapterById(id) ?? HANDBOOK[0];
  if (!chapter) throw new Error('the Handbook has no chapters');
  const i = HANDBOOK.indexOf(chapter);
  const era = chapter.tier;
  const ahead = era !== undefined && effectiveEra(g.world) < era;
  const name = era !== undefined ? BALANCE.progression.eras[era - 1]?.name : undefined;
  return {
    chapter,
    prev: link(HANDBOOK[i - 1]),
    next: link(HANDBOOK[i + 1]),
    badge: ahead && era !== undefined ? `Opens in Era ${era}${name ? ` ${name}` : ''}` : null,
  };
}

/** A chapter's words as Search reads them: its title and every block's text, without markup or emoji. */
export function wordsOf(ch: Chapter): string {
  const parts: string[] = [ch.title];
  for (const b of ch.blocks) {
    if ('p' in b) parts.push(b.p);
    else if ('h' in b) parts.push(b.h);
    else if ('list' in b) parts.push(...b.list);
    else if ('tip' in b) parts.push(b.tip);
    else if ('table' in b) parts.push(...b.table.head, ...b.table.rows.flat());
  }
  return plainText(parts.join(' ')).replace(/\*\*|`/g, '').toLowerCase();
}

/** Chapters that hold every word of the query, those with a word in their title first. */
export function searchHelp(query: string): Chapter[] {
  const words = query.toLowerCase().split(/\s+/).filter((w) => w.length >= MIN_WORD);
  if (!words.length) return [];
  const hits = HANDBOOK.filter((ch) => {
    const text = wordsOf(ch);
    return words.every((w) => text.includes(w));
  });
  const inTitle = (ch: Chapter): boolean => words.some((w) => ch.title.toLowerCase().includes(w));
  return [...hits.filter(inTitle), ...hits.filter((ch) => !inTitle(ch))].slice(0, MAX_HITS);
}

/** Each figure: pixel icons in a row and a caption (the legacy's animated drawings, redrawn small and still). */
export const FIGURES: Readonly<Record<Exclude<FigureId, 'energy'>, { icons: readonly IconId[]; caption: string }>> = {
  rack: { icons: ['rack', 'tower', 'computer'], caption: 'A rack holds servers; each one adds compute, power draw and heat.' },
  power: { icons: ['bolt', 'pdu', 'rack'], caption: 'Draw against capacity: over it, the newest server trips.' },
  heat: { icons: ['thermo', 'boxFan', 'crac'], caption: 'Heat spreads; a cooler pulls the area back down.' },
  contract: { icons: ['briefcase', 'computer'], caption: 'Short of compute, satisfaction falls; served, it recovers.' },
  wear: { icons: ['wrench', 'rack'], caption: 'Wear builds up; a service restores it.' },
  ddos: { icons: ['shield', 'firewall'], caption: 'Firewalls and Traffic Filtering absorb the flood.' },
  tiers: { icons: ['house', 'door', 'building', 'network', 'globe', 'robot'], caption: 'Six eras, from a basement to a company that runs itself.' },
  tree: { icons: ['gem', 'star', 'flag'], caption: 'The skills bought with ◆ last for every company you found.' },
};

/** One hour of the Energy figure: its price band and multiplier, and the sun (0–1). */
export interface EnergyHour {
  hour: number;
  band: Exclude<TariffBand, 'flat'>;
  mult: number;
  sun: number;
}

/** A day of time-of-use prices and sunshine, hour by hour (from BALANCE.energy, as the core bills them). */
export function energyDay(): EnergyHour[] {
  const E = BALANCE.energy;
  return Array.from({ length: BALANCE.time.ticksPerDay }, (_, hour) => {
    const band = hour < E.nightUntil ? 'night' : hour >= E.peakFrom && hour < E.peakUntil ? 'peak' : 'day';
    return { hour, band, mult: bandMult(band), sun: daylight(hour) };
  });
}

/** The Energy figure's caption. */
export const ENERGY_CAPTION = 'Bars: the price each hour (night cheap, evening peak dear). Yellow: the sun.';
