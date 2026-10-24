// M24: profile achievements (DESIGN §16.3, §16.4).
import { describe, expect, it } from 'vitest';
import { foundCompany, sellCompany } from '../src/actions';
import { BALANCE } from '../src/balance';
import { deserialize, serialize } from '../src/save';
import { ACHIEVEMENTS, type AchievementId } from '../src/sim/achievements';
import { runTicks, tick } from '../src/sim/tick';
import { type GameState, type Job } from '../src/state';
import { stateWith } from './helpers';

const A = BALANCE.achievements;

function quiet(s: GameState): GameState {
  s.events.nextAt = 1e9;
  s.ddos.nextAt = 1e9;
  return s;
}

/** A state that meets exactly one achievement's condition. */
const MEETS: Record<AchievementId, () => GameState> = {
  firstContract: () => Object.assign(stateWith(), { contractsCompleted: 1 }),
  colocation: () => stateWith({ tier: 3 }),
  hyperscaler: () => stateWith({ tier: 6 }),
  millionaire: () => stateWith({ lifetime: BALANCE.economy.winLifetime }),
  packed: () => {
    const s = stateWith({ racks: [{ x: 1, y: 1 }] });
    s.entities[0]!.slots = Array.from({ length: A.packedSlots }, (_, i) => ({ id: 1000 + i, kind: 'basic' as const, status: 'online' as const, timer: 0, wear: 0 }));
    return s;
  },
  cuttingEdge: () => stateWith({ racks: [{ x: 1, y: 1, servers: ['blade'] }] }),
  shieldsUp: () => {
    const s = stateWith();
    s.ddos.repelled = 1;
    return s;
  },
  fortress: () => {
    const s = stateWith();
    s.ddos.repelled = A.fortress;
    return s;
  },
  modelCitizen: () => {
    const s = stateWith();
    s.training.runs = 1;
    return s;
  },
  fiveNines: () => {
    const s = stateWith();
    s.trading.streak = BALANCE.trading.streakFull;
    return s;
  },
  goingViral: () => {
    const s = stateWith();
    s.hosting.users = A.viralUsers;
    return s;
  },
  busted: () => {
    const s = stateWith();
    s.botfarm.raids = 1;
    return s;
  },
  householdName: () => Object.assign(stateWith(), { reputation: A.householdRep }),
  secondAct: () => {
    const s = stateWith();
    s.meta.runs = 2;
    return s;
  },
  fullFloor: () => Object.assign(stateWith(), { roomCols: A.fullFloorCols }),
  diversified: () => {
    const jobs: Job[] = ['contracts', 'mining', 'hosting', 'science', 'training'];
    const s = stateWith({ racks: jobs.map((_, i) => ({ x: i * 2, y: 1, servers: ['basic' as const] })) });
    jobs.forEach((j, i) => (s.entities[i]!.job = j));
    return s;
  },
  wellOiled: () => {
    const s = stateWith();
    s.meta.serviced = A.wellOiled;
    return s;
  },
  silentRunning: () => stateWith({ tier: A.silentTier }),
  globetrotter: () => {
    const s = stateWith();
    s.meta.locations = ['hometown', 'nordic', 'desert', 'metro'];
    return s;
  },
  goodCredit: () => {
    const s = stateWith();
    s.bank.repaid = 1;
    return s;
  },
  offTheGrid: () => {
    const s = stateWith();
    s.power.draw = A.offGridW;
    s.energy.gridW = 0;
    return s;
  },
};

describe('achievement conditions', () => {
  for (const a of ACHIEVEMENTS) {
    it(`${a.id}: met only by its own condition`, () => {
      expect(a.done(MEETS[a.id]())).toBe(true);
      expect(a.done(stateWith())).toBe(false);
    });
  }

  it('there are 21 and the ids are unique', () => {
    expect(ACHIEVEMENTS).toHaveLength(21);
    expect(new Set(ACHIEVEMENTS.map((a) => a.id)).size).toBe(21);
  });
});

describe('unlocking', () => {
  it('unlocks in the stats step with a toast, only once', () => {
    const s = quiet(stateWith({ tier: 3 }));
    const first = tick(s);
    expect(first.state.meta.achievements).toContain('colocation');
    expect(first.events.some((e) => e.type === 'toast' && /Achievement: Colocation/.test(e.text))).toBe(true);
    const again = runTicks(first.state, 5);
    expect(again.state.meta.achievements.filter((x) => x === 'colocation')).toHaveLength(1);
    expect(again.events.some((e) => e.type === 'toast' && /Achievement/.test(e.text))).toBe(false);
  });

  it('is kept when the company is sold and the next one founded', () => {
    let s = quiet(stateWith({ tier: 4, lifetime: 100_000 }));
    s = tick(s).state;
    expect(s.meta.achievements).toContain('colocation');
    const sold = sellCompany(s);
    if (!sold.ok) throw new Error(sold.reason);
    const next = foundCompany(sold.state);
    if (!next.ok) throw new Error(next.reason);
    expect(next.state.meta.achievements).toContain('colocation');
    // The new company's first tick unlocks Second Act.
    expect(tick(quiet(next.state)).state.meta.achievements).toContain('secondAct');
  });

  it('an older v4 save without the list loads with none', () => {
    const raw = JSON.parse(serialize(stateWith())) as { meta: Record<string, unknown> };
    delete raw.meta.achievements;
    const r = deserialize(JSON.stringify(raw));
    expect(r.ok && r.state.meta.achievements).toEqual([]);
  });
});
