// M36 Handbook (DESIGN §21): the content is complete (every system is explained) and well-formed
// (no broken numbers). Rendering is checked in the browser.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/balance';
import { BUILD_DEFS, CLIENT_LABEL, GENRE_LABEL, LOCATION_LABEL, MODEL_LABEL, PART_LABEL, PERK_LABEL, SERVER_LABEL, SIZE_LABEL, UPGRADE_LABEL, TECH_LABEL } from '../src/entities';
import { formatMoney } from '../src/format';
import { chapterById, HANDBOOK, HANDBOOK_GROUPS, type HandbookBlock } from '../src/handbook';
import { GENRE_IDS, SIZE_IDS, TECH_IDS } from '../src/state';

function texts(b: HandbookBlock): string[] {
  if ('p' in b) return [b.p];
  if ('h' in b) return [b.h];
  if ('tip' in b) return [b.tip];
  if ('list' in b) return b.list;
  if ('table' in b) return [...b.table.head, ...b.table.rows.flat()];
  return [];
}

const all = HANDBOOK.flatMap((c) => [c.title, ...c.blocks.flatMap(texts)]).join('\n');

describe('handbook structure', () => {
  it('has unique chapter ids, each in a group, each with content', () => {
    expect(new Set(HANDBOOK.map((c) => c.id)).size).toBe(HANDBOOK.length);
    for (const c of HANDBOOK) {
      expect(HANDBOOK_GROUPS).toContain(c.group);
      expect(c.blocks.length).toBeGreaterThan(0);
      expect(chapterById(c.id)).toBe(c);
    }
  });

  it('has no broken values', () => {
    for (const bad of ['undefined', 'NaN', '[object', '$0 per', '$0 an', '$0.00', 'Infinity']) expect(all).not.toContain(bad);
    for (const c of HANDBOOK) for (const b of c.blocks) if ('table' in b) for (const r of b.table.rows) expect(r).toHaveLength(b.table.head.length);
  });

  it('shows small per-hour rates in cents', () => {
    // M44: the mining and training rates went with the rack jobs; electricity is the per-hour rate left.
    const rate = BALANCE.power.electricityPerW * 1000;
    expect(rate).toBeLessThan(10);
    expect(all).toContain(`$${rate.toFixed(2)}`);
  });
});

describe('handbook coverage: every feature is explained', () => {
  const named = (label: string) => expect(all, label).toContain(label);
  it('every building, server, genre, game size, business model, client type and upgrade', () => {
    Object.values(BUILD_DEFS).forEach((d) => named(d.label));
    Object.values(SERVER_LABEL).forEach(named);
    Object.values(GENRE_LABEL).forEach(named);
    Object.values(SIZE_LABEL).forEach(named);
    Object.values(MODEL_LABEL).forEach(named);
    Object.values(CLIENT_LABEL).forEach(named);
    Object.values(UPGRADE_LABEL).forEach(named);
  });

  it('every part, skill and location', () => {
    Object.entries(PART_LABEL)
      .filter(([id]) => id !== 'standard' && id !== 'none')
      .forEach(([, label]) => named(label));
    Object.values(PERK_LABEL).forEach(named);
    Object.values(LOCATION_LABEL).forEach(named);
  });

  it('every era and tech, and the core rules with their numbers', () => {
    BALANCE.progression.eras.forEach((t) => named(t.name));
    Object.values(TECH_LABEL).forEach(named);
    for (const s of [`${BALANCE.heat.warn}°C`, `${BALANCE.heat.crit}°C`, `${BALANCE.economy.bankruptTicks} hours`, 'Founder Points', 'bank', 'DDoS', 'wear']) expect(all.toLowerCase()).toContain(s.toLowerCase());
  });

  it('the studio, with its numbers (M44 replaced the Rack jobs chapter)', () => {
    expect(chapterById('jobs')).toBeUndefined();
    expect(chapterById('studio')?.group).toBe('Studio');
    expect(chapterById('liveGames')?.group).toBe('Studio');
    const SG = BALANCE.studio;
    // The genre and size tables are built from BALANCE, so they can't drift from the game. Checked per
    // row: a bare substring match would let rpg's 0.1 pass on battle royale's 0.12.
    const tables = (chapterById('studio')?.blocks ?? []).flatMap((b) => ('table' in b ? [b.table] : []));
    const genres = tables.find((t) => t.head.includes('Compute per player'));
    const sizes = tables.find((t) => t.head.includes('Budget'));
    expect(genres?.rows).toHaveLength(GENRE_IDS.length);
    expect(sizes?.rows).toHaveLength(SIZE_IDS.length);
    GENRE_IDS.forEach((g, i) => {
      const row = genres?.rows[i] ?? [];
      expect(row[0]).toContain(GENRE_LABEL[g]);
      expect(row[genres?.head.indexOf('Compute per player') ?? -1]).toBe(String(SG.genres[g].computePerPlayer));
    });
    SIZE_IDS.forEach((z, i) => {
      const row = sizes?.rows[i] ?? [];
      expect(row[0]).toBe(SIZE_LABEL[z]);
      expect(row[sizes?.head.indexOf('Budget') ?? -1]).toBe(formatMoney(SG.sizes[z].cost));
    });
    for (const s of ['DLC', 'Update', 'Sequel', 'Retire', 'Fans', 'viral', 'lag', 'cluster']) expect(all.toLowerCase()).toContain(s.toLowerCase());
  });

  it('lists every era with its goals and move, and every tech with how it is learned (DESIGN §25.1–25.2)', () => {
    const tables = (chapterById('tiers')?.blocks ?? []).flatMap((b) => ('table' in b ? [b.table] : []));
    const eras = tables.find((t) => t.head.includes('Goals'));
    const tech = tables.find((t) => t.head.includes('How you learn it'));
    expect(eras?.rows).toHaveLength(BALANCE.progression.eras.length);
    BALANCE.progression.eras.forEach((t, i) => {
      expect(eras?.rows[i]?.[0]).toContain(t.name);
      if (i > 0) expect(eras?.rows[i]?.[2]).toBe(`${t.act}: ${formatMoney(t.moveCost)}`);
    });
    expect(tech?.rows).toHaveLength(TECH_IDS.length);
    TECH_IDS.forEach((id, i) => expect(tech?.rows[i]?.[0]).toBe(TECH_LABEL[id]));
  });
});
