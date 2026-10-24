// M36 Handbook (DESIGN §21): the content is complete (every system is explained) and well-formed
// (no broken numbers). Rendering is checked in the browser.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../src/balance';
import { BUILD_DEFS, CLIENT_LABEL, JOB_LABEL, LOCATION_LABEL, PART_LABEL, PERK_LABEL, SERVER_LABEL, UPGRADE_LABEL } from '../src/entities';
import { chapterById, HANDBOOK, HANDBOOK_GROUPS, type HandbookBlock } from '../src/handbook';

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
    expect(all).toContain(`$${BALANCE.mining.base.toFixed(2)}`);
    expect(all).toContain(`$${BALANCE.training.payPerCompute.toFixed(2)}`);
    expect(all).toContain(`$${(BALANCE.power.electricityPerW * 1000).toFixed(2)}`);
  });
});

describe('handbook coverage: every feature is explained', () => {
  const named = (label: string) => expect(all, label).toContain(label);
  it('every building, server, job, client type and upgrade', () => {
    Object.values(BUILD_DEFS).forEach((d) => named(d.label));
    Object.values(SERVER_LABEL).forEach(named);
    Object.values(JOB_LABEL).forEach(named);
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

  it('every tier, and the core rules with their numbers', () => {
    BALANCE.progression.tiers.forEach((t) => named(t.name));
    for (const s of [`${BALANCE.heat.warn}°C`, `${BALANCE.heat.crit}°C`, `${BALANCE.economy.bankruptTicks} hours`, 'Founder Points', 'bank', 'DDoS', 'wear']) expect(all.toLowerCase()).toContain(s.toLowerCase());
  });
});
