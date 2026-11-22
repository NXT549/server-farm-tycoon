// Rebuild step 7.2 (docs/ARCHITECTURE.md Part 3, Phase 7): the app's wording equals the legacy wording.
// Labels, blurbs, perk effects, era notes, achievements, moments and calls are compared with src/ on the same
// inputs; refusals are held to the legacy errors inside the commands-*.test.ts parity tests.
import { describe, expect, it } from 'vitest';
import { ACHIEVEMENT_TEXT } from '../../app/text/achievements';
import { EXP_HINT, GOAL_LABEL, arrivalText, eraLabel, eraName, techHint, unlockLines } from '../../app/text/era';
import { formatClock, formatMoney, formatNumber, formatSignedMoney, stars } from '../../app/text/format';
import * as L from '../../app/text/labels';
import { CALL_TEXT, MOMENT_TEXT } from '../../app/text/story';
import { ACHIEVEMENT_IDS, ENTITY_KINDS, PERK_IDS, TECH_IDS, type EraId } from '../../content/index';
import { MOMENTS as CORE_MOMENTS, CALLS as CORE_CALLS } from '../../core/systems/story';
import { BALANCE } from '../../src/balance';
import * as E from '../../src/entities';
import * as F from '../../src/format';
import { ACHIEVEMENTS } from '../../src/sim/achievements';
import { EXP_HINT as LEGACY_EXP_HINT, GOAL_LABEL as LEGACY_GOAL_LABEL, eraLabel as legacyEraLabel, eraName as legacyEraName, techHint as legacyTechHint, tierUpText, v03UnlockLines } from '../../src/sim/progression';
import { CALLS, MOMENTS, publisherOffer } from '../../src/sim/story';
import { stars as legacyStars } from '../../src/sim/studio';
import type { Tier } from '../../src/state';
import { stateWith } from '../helpers';

const ERAS = [1, 2, 3, 4, 5, 6] as const;

describe('labels', () => {
  it('build labels and blurbs', () => {
    for (const k of ENTITY_KINDS) {
      expect(L.BUILD_DEFS[k].label, k).toBe(E.BUILD_DEFS[k].label);
      expect(L.BUILD_DEFS[k].blurb, k).toBe(E.BUILD_DEFS[k].blurb);
    }
  });

  it('the plain tables', () => {
    expect(L.TECH_LABEL).toEqual(E.TECH_LABEL);
    expect(L.TECH_LESSON).toEqual(E.TECH_LESSON);
    expect(L.SERVER_LABEL).toEqual(E.SERVER_LABEL);
    expect(L.SERVER_SHORT).toEqual(E.SERVER_SHORT);
    expect(L.UPGRADE_LABEL).toEqual(E.UPGRADE_LABEL);
    expect(L.LOCATION_LABEL).toEqual(E.LOCATION_LABEL);
    expect(L.LOCATION_ICON).toEqual(E.LOCATION_ICON);
    expect(L.LOCATION_BLURB).toEqual(E.LOCATION_BLURB);
    expect(L.PERK_LABEL).toEqual(E.PERK_LABEL);
    expect(L.PART_SLOT_LABEL).toEqual(E.PART_SLOT_LABEL);
    expect(L.PART_LABEL).toEqual(E.PART_LABEL);
    expect(L.PART_BLURB).toEqual(E.PART_BLURB);
    expect(L.CLIENT_LABEL).toEqual(E.CLIENT_LABEL);
    expect(L.CLIENT_RULE).toEqual(E.CLIENT_RULE);
    expect(L.ROLE_LABEL).toEqual(E.ROLE_LABEL);
    expect(L.ROLE_BLURB).toEqual(E.ROLE_BLURB);
    expect(L.GENRE_LABEL).toEqual(E.GENRE_LABEL);
    expect(L.GENRE_ICON).toEqual(E.GENRE_ICON);
    expect(L.GENRE_BLURB).toEqual(E.GENRE_BLURB);
    expect(L.SIZE_LABEL).toEqual(E.SIZE_LABEL);
    expect(L.MODEL_LABEL).toEqual(E.MODEL_LABEL);
    expect(L.MODEL_BLURB).toEqual(E.MODEL_BLURB);
    expect(L.CAMPAIGN_LABEL).toEqual(E.CAMPAIGN_LABEL);
    expect(L.CAMPAIGN_ICON).toEqual(E.CAMPAIGN_ICON);
    expect(L.CAMPAIGN_BLURB).toEqual(E.CAMPAIGN_BLURB);
    expect(L.SEASON_LABEL).toEqual(E.SEASON_LABEL);
    expect(L.SEASON_ICON).toEqual(E.SEASON_ICON);
    expect(L.HOLIDAY_LABEL).toEqual(E.HOLIDAY_LABEL);
    expect(L.HOLIDAY_ICON).toEqual(E.HOLIDAY_ICON);
    expect(L.EVENT_NAME).toEqual(E.EVENT_NAME);
    expect(L.AWARD_LABEL).toEqual(E.AWARD_LABEL);
    expect(L.ERA_COPY).toEqual(E.ERA_COPY);
  });

  it('what a location changes, and what a perk gives at every level', () => {
    for (const id of Object.keys(E.LOCATION_LABEL) as (keyof typeof E.LOCATION_LABEL)[]) expect(L.locationEffects(id), id).toEqual(E.locationEffects(id));
    for (const id of PERK_IDS) for (let level = 0; level <= BALANCE.perks[id].max; level++) expect(L.perkEffect(id, level), `${id} ${level}`).toBe(E.perkEffect(id, level));
  });

  it('review quotes', () => {
    for (let quality = 0; quality <= 100; quality += 5) for (let id = 0; id < 14; id++) expect(L.reviewQuote(quality, id), `${quality} ${id}`).toBe(E.reviewQuote(quality, id));
  });
});

describe('format', () => {
  it('money, numbers, clocks and stars', () => {
    for (const n of [0, 1, 999, 1000, 1234.5, -2500, 1_000_000, 0.004, -0.5]) {
      expect(formatMoney(n)).toBe(F.formatMoney(n));
      expect(formatMoney(n, 2)).toBe(F.formatMoney(n, 2));
      expect(formatSignedMoney(n)).toBe(F.formatSignedMoney(n));
      expect(formatNumber(n)).toBe(F.formatNumber(n));
    }
    for (const t of [0, 1, 23, 24, 25, 1000]) expect(formatClock(t)).toBe(F.formatClock(t));
    for (let score = -10; score <= 130; score += 7) expect(stars(score)).toBe(legacyStars(score));
  });
});

describe('eras, goals and tech hints', () => {
  it('names and labels', () => {
    for (const era of ERAS) {
      expect(eraName(era)).toBe(legacyEraName(era));
      expect(eraLabel(era)).toBe(legacyEraLabel(era));
    }
    expect(GOAL_LABEL).toEqual(LEGACY_GOAL_LABEL);
  });

  it('how each tech is learned', () => {
    for (const id of TECH_IDS) expect(techHint(id), id).toBe(legacyTechHint(id));
    for (const exp of Object.keys(LEGACY_EXP_HINT) as (keyof typeof LEGACY_EXP_HINT)[]) for (const need of [1, 30, 1500]) expect(EXP_HINT[exp](need)).toBe(LEGACY_EXP_HINT[exp](need));
  });

  it('what arriving in an era says', () => {
    for (const era of ERAS) {
      expect(unlockLines(era), `unlocks ${era}`).toEqual(era === 1 ? [] : v03UnlockLines(era as Tier));
      if (era > 1) expect(arrivalText(era), `arrival ${era}`).toBe(tierUpText(era as Tier));
    }
  });
});

describe('achievements', () => {
  it('every achievement has the legacy name and goal', () => {
    expect(Object.keys(ACHIEVEMENT_TEXT).sort()).toEqual([...ACHIEVEMENT_IDS].sort());
    for (const a of ACHIEVEMENTS) expect(ACHIEVEMENT_TEXT[a.id], a.id).toEqual({ name: a.name, goal: a.goal });
  });
});

describe('story', () => {
  const base = () => {
    const s = stateWith({ seed: 7 });
    s.company.firstPlayer = 'moss_witch';
    return s;
  };

  it('has wording for every moment and call the core knows', () => {
    for (const m of CORE_MOMENTS) expect(MOMENT_TEXT[m.id], m.id).toBeDefined();
    for (const c of CORE_CALLS) expect(CALL_TEXT[c.id], c.id).toBeDefined();
    expect(Object.keys(MOMENT_TEXT).sort()).toEqual(CORE_MOMENTS.map((m) => m.id).sort());
    expect(Object.keys(CALL_TEXT).sort()).toEqual(CORE_CALLS.map((c) => c.id).sort());
  });

  it('moments read as the legacy ones, for every fact they quote', () => {
    for (const m of MOMENTS) {
      for (const mmo of ['Emberfall Online', null]) {
        for (const firstPlayer of ['moss_witch', '']) {
          for (const course of [null, 'grow', 'craft', 'community', 'harvest'] as const) {
            for (const won of [true, false]) {
              for (const site of [null, 'nordic'] as const) {
                const s = base();
                s.company.firstPlayer = firstPlayer;
                s.company.course = course;
                if (mmo) {
                  s.studio.games.push({ id: 1, title: mmo } as never);
                  s.company.flagship = 1;
                }
                s.studio.awards = [{ year: 1, result: won ? 'won' : 'lost' }];
                s.sites = site ? ([{ location: site }] as never) : [];
                const t = MOMENT_TEXT[m.id];
                expect(t?.title, m.id).toBe(m.title);
                expect(t?.text({ firstPlayer, mmo, site, awardWon: won, course }), `${m.id} ${mmo} ${firstPlayer} ${course} ${won} ${site}`).toBe(m.text(s));
              }
            }
          }
        }
      }
    }
  });

  it('calls read as the legacy ones: title, text, button labels and summaries', () => {
    for (const c of CALLS) {
      for (const mmo of ['Emberfall Online', null]) {
        const s = base();
        if (mmo) {
          s.studio.games.push({ id: 1, title: mmo, lastRevenue: 3.5 } as never);
          s.company.flagship = 1;
        }
        s.studio.projects.push({ id: 2, kind: 'game', title: 'Neon Rally', work: 1, need: 10 } as never);
        const ctx = { firstPlayer: 'moss_witch', mmo, offer: publisherOffer(s), building: 'Neon Rally', rival: E.RIVAL_STUDIOS[s.studio.rivals.games[0]?.studio ?? 0] ?? null };
        const t = CALL_TEXT[c.id];
        expect(t?.title, c.id).toBe(c.title);
        expect(t?.text(ctx), `${c.id} ${mmo}`).toBe(c.text(s));
        c.options.forEach((o, i) => {
          expect(t?.options[i]?.label, `${c.id} ${i}`).toBe(o.label);
          expect(t?.options[i]?.summary(ctx), `${c.id} ${i} ${mmo}`).toBe(o.summary(s));
        });
      }
    }
  });

  it('the era voice lines the Handbook and briefings read are the legacy ones', () => {
    for (const era of ERAS as readonly EraId[]) expect(L.ERA_COPY[era - 1]).toEqual(E.ERA_COPY[era - 1]);
  });
});
