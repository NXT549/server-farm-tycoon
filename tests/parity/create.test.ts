// Rebuild steps 2.1–2.2 (docs/ARCHITECTURE.md): a new company from the rebuilt core is the legacy
// createInitialState + foundStudio, field for field and RNG draw for RNG draw; and the adapter
// carries any legacy state into the new shape and back without loss (bar the dropped fields).
import { describe, expect, it } from 'vitest';
import { fromLegacy, toLegacy } from '../../app/persist/legacy/adapter';
import type { LegacyV12State } from '../../app/persist/legacy/v12';
import { LOCATION_IDS, TECH_IDS, type PerkId } from '../../content/index';
import { createGame, newProfile } from '../../core/create';
import { computeMods } from '../../core/derived/mods';
import { mods } from '../../src/sim/modifiers';
import { foundStudio } from '../../src/sim/studio';
import { createInitialState, freshMeta, type GameState } from '../../src/state';
import { botDays, withoutDropped } from './helpers';

const SEEDS = 50;
const BOT_TIMEOUT_MS = 120_000;
const PERK_SETS: Partial<Record<PerkId, number>>[] = [{}, { headStart: 1 }, { prefab: 2, grid: 1, seed: 3, brand: 2 }];

// The frozen v12 shape and the legacy GameState are the same type, both ways.
const shapeParity = (a: GameState, b: LegacyV12State): [LegacyV12State, GameState] => [a, b];

describe('newWorld parity with createInitialState + foundStudio', () => {
  it(`matches for seeds 1–${SEEDS} × every location × three perk sets`, () => {
    for (let seed = 1; seed <= SEEDS; seed++) {
      for (const location of LOCATION_IDS) {
        for (const perks of PERK_SETS) {
          const meta = { ...freshMeta(), perks: { ...freshMeta().perks, ...perks } };
          const legacy = foundStudio(createInitialState(seed, meta, [], location));
          const profile = { ...newProfile(), perks: { ...newProfile().perks, ...perks } };
          const game = createGame(seed, profile, { location });
          expect(toLegacy(game), `seed ${seed} ${location} ${JSON.stringify(perks)}`).toEqual(withoutDropped(legacy));
        }
      }
    }
    expect(shapeParity).toBeTypeOf('function');
  });

  it('carries Patents tech: usable at once in its era, waiting otherwise', () => {
    for (const perks of PERK_SETS) {
      const meta = { ...freshMeta(), perks: { ...freshMeta().perks, ...perks } };
      const legacy = foundStudio(createInitialState(7, meta, [...TECH_IDS], 'nordic'));
      const game = createGame(7, { ...newProfile(), perks: { ...newProfile().perks, ...perks } }, { location: 'nordic', patents: TECH_IDS });
      expect(toLegacy(game)).toEqual(withoutDropped(legacy));
      expect(game.world.progress.patents.length).toBeGreaterThan(0);
    }
  });

  it('does not share the profile it was given with a second company', () => {
    const profile = newProfile();
    const a = createGame(1, profile, { location: 'desert' });
    expect(a.profile).toBe(profile);
    expect(profile.locations).toEqual(['desert']);
    createGame(2, profile, { location: 'desert' });
    expect(profile.locations).toEqual(['desert']);
  });
});

describe('legacy adapter', () => {
  it(
    'round-trips every day of a bot run and a rebirth loop, and gives the same modifiers',
    () => {
      const states = [...botDays(1, { days: 160 }), ...botDays(2, { days: 500, runs: 3, rebirthAt: 300_000, location: 'metro', loans: true })];
      expect(states.length).toBeGreaterThan(300);
      const eras = new Set<number>();
      for (const s of states) {
        eras.add(s.tier);
        const game = fromLegacy(s);
        expect(toLegacy(game), `seed ${s.seed} tick ${s.tick}`).toEqual(withoutDropped(s));
        expect(computeMods(game), `mods at tick ${s.tick}`).toEqual(mods(s));
      }
      expect(eras.size).toBeGreaterThanOrEqual(5);
    },
    BOT_TIMEOUT_MS,
  );

  it('does not alias the state it converts', () => {
    const legacy = foundStudio(createInitialState(3));
    const game = fromLegacy(legacy);
    game.world.room.temps[0] = -1;
    game.profile.perks.seed = 9;
    expect(legacy.temps[0]).not.toBe(-1);
    expect(legacy.meta.perks.seed).toBe(0);
    const back = toLegacy(game);
    back.entities.push({ id: 99, kind: 'rack', x: 0, y: 0 });
    expect(game.world.entities[99]).toBeUndefined();
  });

  it('maps the run flags, the tutorial step, briefings and call answers', () => {
    const legacy = foundStudio(createInitialState(5));
    legacy.flags.gameOver = true;
    legacy.flags.tutorialStep = 3;
    legacy.flags.guidesSeen = ['era1', 'power', 'era2'];
    legacy.story.calls = ['guild:yes', 'streamer:no'];
    const game = fromLegacy(legacy);
    expect(game.world.status).toBe('bankrupt');
    expect(game.profile.onboarding).toEqual({ tutorialStep: 'addTower', briefingsSeen: [1, 2] });
    expect(game.world.story.answers).toEqual({ guild: 'yes', streamer: 'no' });
    expect(toLegacy(game).story.calls).toEqual(['guild:yes', 'streamer:no']);
    // A repeated call id (only a hand-edited save has one) keeps its first answer, as Array.find did.
    legacy.story.calls = ['pledge:1', 'pledge:0'];
    expect(fromLegacy(legacy).world.story.answers).toEqual({ pledge: '1' });
    legacy.flags.gameOver = false;
    legacy.flags.betweenRuns = true;
    expect(fromLegacy(legacy).world.status).toBe('sold');
  });
});
