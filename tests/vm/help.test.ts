// The Help viewer's view-model (rebuild step 8.10, DESIGN §27.7, decision RB-L11): pages with their neighbours and
// their "opens later" badge, Search, and the figures.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { apply, createGame } from '../../core/index';
import { isIconId } from '../../app/icons/index';
import { HANDBOOK, type FigureId } from '../../app/text/handbook';
import { ENERGY_CAPTION, FIGURES, FIRST_CHAPTER, MAX_HITS, energyDay, helpPage, searchHelp, wordsOf } from '../../app/vm/help';

const SEED = 7;

describe('Help pages', () => {
  it('open on any chapter, with the one before and after it', () => {
    const g = createGame(SEED);
    const first = helpPage(g, FIRST_CHAPTER);
    expect(first.chapter.id).toBe(HANDBOOK[0]?.id);
    expect(first.prev).toBeNull();
    expect(first.next?.id).toBe(HANDBOOK[1]?.id);
    const last = HANDBOOK[HANDBOOK.length - 1];
    expect(helpPage(g, last?.id ?? '').next).toBeNull();
    expect(helpPage(g, 'no such chapter').chapter.id).toBe(HANDBOOK[0]?.id);
  });

  it('say which era a chapter opens in while it is still ahead', () => {
    const g = createGame(SEED);
    const tier = BALANCE.energy.tariffFromTier;
    expect(helpPage(g, 'energy').badge).toBe(`Opens in Era ${tier} ${BALANCE.progression.eras[tier - 1]?.name ?? ''}`);
    while (g.world.era < tier) expect(apply(g, { t: 'debug', op: 'eraUp' }).ok).toBe(true);
    expect(helpPage(g, 'energy').badge).toBeNull();
    expect(helpPage(g, FIRST_CHAPTER).badge).toBeNull();
  });
});

describe('Help search', () => {
  it('finds every chapter holding all the words, title matches first', () => {
    const hits = searchHelp('energy');
    expect(hits[0]?.id).toBe('energy');
    for (const ch of searchHelp('fuse circuit')) {
      expect(wordsOf(ch)).toContain('fuse');
      expect(wordsOf(ch)).toContain('circuit');
    }
    expect(searchHelp('fuse').length).toBeGreaterThan(0);
    expect(searchHelp('fuse').length).toBeLessThanOrEqual(MAX_HITS);
  });

  it('ignores an empty or one-letter query, and markup', () => {
    expect(searchHelp('')).toEqual([]);
    expect(searchHelp('  a ')).toEqual([]);
    for (const ch of HANDBOOK) expect(wordsOf(ch)).not.toMatch(/\*\*|`/);
  });
});

describe('Help figures', () => {
  it('draw every figure the Handbook uses, with real icons and a caption', () => {
    const used = new Set<FigureId>();
    for (const ch of HANDBOOK) for (const b of ch.blocks) if ('figure' in b) used.add(b.figure);
    for (const id of used) {
      if (id === 'energy') continue;
      const f = FIGURES[id];
      expect(f.icons.length, id).toBeGreaterThan(0);
      for (const icon of f.icons) expect(isIconId(icon), `${id}: ${icon}`).toBe(true);
      expect(f.caption.length).toBeGreaterThan(0);
    }
    expect(ENERGY_CAPTION.length).toBeGreaterThan(0);
  });

  it('chart a day of prices as the core bills them, and the sun only by day', () => {
    const E = BALANCE.energy;
    const day = energyDay();
    expect(day).toHaveLength(BALANCE.time.ticksPerDay);
    for (const h of day) {
      const band = h.hour < E.nightUntil ? 'night' : h.hour >= E.peakFrom && h.hour < E.peakUntil ? 'peak' : 'day';
      expect(h.band, `hour ${h.hour}`).toBe(band);
      expect(h.mult).toBe(band === 'night' ? E.nightMult : band === 'peak' ? E.peakMult : 1);
      if (h.hour <= E.sunrise || h.hour >= E.sunset) expect(h.sun).toBe(0);
      else expect(h.sun).toBeGreaterThan(0);
    }
  });
});
