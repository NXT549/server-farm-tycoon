// Writes tests/persist/fixtures/v1.json … v12.json (rebuild step 6.2, docs/ARCHITECTURE.md Part 3):
// one legacy save per schema version, for tests/persist/legacy.test.ts and tests/parity/persist-legacy.
//
// Where they come from: the v12 saves are real states of the current bot (src/ + tools/balance-sim.ts,
// serialised by src/save.ts). Older versions cannot be played any more (their commits predate the
// tooling and a 30-day bot run on each would need a different checkout of everything), so each is
// built from the v12 state by undoing, field by field, what the migration for that version adds.
// That is the "build from the V*State types" fallback of the plan: the shapes are those of the types
// in app/persist/legacy/v1-v12.ts, the values are a real game's. The README beside them says the same.
//
//   npx tsx tools/legacy-fixtures.ts
//
// Two states feed them: an early one (tier 1, a few days in) for v1–v8 and the tier-1 v11 case, and a
// richer one (a studio with live games and a loan, eras on) for v9–v12.
import { mkdirSync, writeFileSync } from 'node:fs';
import { PERK_IDS, UPGRADE_IDS } from '../content/index';
import { serialize } from '../src/save';
import { runProfile } from './balance-sim';
import type { GameState } from '../src/state';

const OUT = 'tests/persist/fixtures';
const EARLY_DAY = 4;
const RICH_DAY = 90;
const SEED = 1;
/** v1 saves are only granted licences by lifetime earnings (SV2): enough for all three v0.1 unlocks. */
const V1_LIFETIME = 30_000;
/** A save taken mid-tutorial in v0.9 (step 'power', index 7 of the v0.9 list). */
const V9_TUTORIAL_POWER = 7;

type Raw = Record<string, any>; // eslint-disable-line -- fixtures are untyped JSON by nature

function states(): { early: GameState; rich: GameState } {
  let day = 0;
  let early: GameState | undefined;
  let rich: GameState | undefined;
  runProfile(SEED, {
    days: RICH_DAY + 1,
    runs: 1,
    rebirthAt: Infinity,
    loans: true,
    trace: (s) => {
      day += 1;
      if (day === EARLY_DAY) early = structuredClone(s);
      if (day === RICH_DAY) rich = structuredClone(s);
    },
  });
  if (!early || !rich) throw new Error('bot run too short');
  return { early, rich };
}

const clone = (x: unknown): Raw => JSON.parse(JSON.stringify(x)) as Raw;

/** v12 → v11: before eras and tech. Licences replace tech; experience, company, sites, story and the fuse are new in v12. */
function toV11(s: Raw): Raw {
  const { tech, exp: _e, company: _c, sites: _s, story: _st, ...rest } = s;
  const known = ['ups', 'firewall', 'battery', 'crac', 'pro', 'substation', 'chiller', 'blade'];
  const { fuseTicks: _f, ...power } = rest.power;
  return { ...rest, saveVersion: 11, licences: (tech as string[]).filter((t) => known.includes(t)), power, flags: { ...rest.flags, tutorialStep: rest.flags.tutorialStep } };
}

/** v11 → v10: no hype, campaigns, live events, rivals, year or awards. */
function toV10(s: Raw): Raw {
  const studio = { ...s.studio };
  delete studio.rivals;
  delete studio.year;
  delete studio.awards;
  studio.projects = s.studio.projects.map(({ hype: _h, campaigns: _c, ...p }: Raw) => p);
  studio.games = s.studio.games.map(({ hype: _h, overhyped: _o, eventTicks: _t, eventReadyAt: _r, events: _e, ...g }: Raw) => g);
  return { ...s, saveVersion: 10, studio };
}

/** v10 → v9: the retired rack jobs are back (a job on every rack, an ASIC build, the job counters), and no income split. */
function toV9(s: Raw, tutorialStep: number | null): Raw {
  const { income: _i, ...rest } = s;
  let asic = false;
  const entities = s.entities.map((e: Raw) => {
    if (e.kind !== 'rack') return e;
    const out: Raw = { ...e, job: 'hosting' };
    if (!asic && e.build) {
      asic = true;
      out.build = { ...e.build, accel: 'asic' };
    }
    return out;
  });
  return { ...rest, saveVersion: 9, entities, market: { price: 1 }, hosting: {}, botfarm: {}, training: {}, trading: {}, jobIncome: 0, flags: { ...s.flags, tutorialStep } };
}

/** v9 → v8: no cables and no studio. */
function toV8(s: Raw): Raw {
  const { cables: _c, studio: _s, ...rest } = s;
  return { ...rest, saveVersion: 8 };
}

/** v8 → v7: no energy pool. */
function toV7(s: Raw): Raw {
  const { energy: _e, ...rest } = s;
  return { ...rest, saveVersion: 7 };
}

/** v7 → v6: no location, no bank, no list of locations on the profile. */
function toV6(s: Raw): Raw {
  const { location: _l, bank: _b, ...rest } = s;
  const { locations: _ls, ...meta } = s.meta;
  return { ...rest, saveVersion: 6, meta };
}

/** v6 → v5: no wear on servers, no wear stream, nothing serviced. */
function toV5(s: Raw): Raw {
  const { wear: _w, ...rest } = s;
  const { serviced: _sv, ...meta } = s.meta;
  const entities = s.entities.map((e: Raw) => (e.slots ? { ...e, slots: e.slots.map((x: Raw | null) => (x ? Object.fromEntries(Object.entries(x).filter(([k]) => k !== 'wear')) : null)) } : e));
  return { ...rest, saveVersion: 5, entities, meta };
}

/** v5 → v4: the three newest perks of the skill tree do not exist yet. */
function toV4(s: Raw): Raw {
  const perks = { ...s.meta.perks };
  for (const id of PERK_IDS.slice(-3)) delete perks[id];
  return { ...s, saveVersion: 4, meta: { ...s.meta, perks } };
}

/** v4 → v3: no DDoS state, and the newest upgrades are missing. */
function toV3(s: Raw): Raw {
  const { ddos: _d, ...rest } = s;
  const upgrades = { ...s.upgrades };
  for (const id of UPGRADE_IDS.slice(-2)) delete upgrades[id];
  return { ...rest, saveVersion: 3, upgrades };
}

/** v3 → v2: contracts and offers have no client type. */
function toV2(s: Raw): Raw {
  const strip = ({ type: _t, ...c }: Raw): Raw => c;
  return { ...s, saveVersion: 2, contracts: s.contracts.map(strip), offers: s.offers.map(strip) };
}

/** v2 → v1: no tiers, licences, upgrades or profile; the run is not "between runs". */
function toV1(s: Raw): Raw {
  const { tier: _t, licences: _l, upgrades: _u, meta: _m, ...rest } = s;
  const flags = { ...s.flags };
  delete flags.betweenRuns;
  return { ...rest, saveVersion: 1, flags, lifetimeEarnings: V1_LIFETIME, unlocksAnnounced: ['ups'] };
}

function main(): void {
  const { early, rich } = states();
  mkdirSync(OUT, { recursive: true });
  const write = (name: string, s: Raw): void => writeFileSync(`${OUT}/${name}.json`, JSON.stringify(s));

  write('v12', clone(JSON.parse(serialize(rich))));
  const v11 = toV11(clone(rich));
  write('v11', v11);
  // The tier-1 case of decision SV14: a Garage-era v1.0 save, mid-tutorial, lands in era 2 with the Fan Wall and PDU.
  const early11 = toV11(clone(early));
  early11.tier = 1;
  early11.flags.tutorialStep = 5;
  write('v11-tier1', early11);
  const v10 = toV10(v11);
  write('v10', v10);
  write('v9', toV9(v10, V9_TUTORIAL_POWER));

  // v1–v8 predate the studio and cables: built from the early state.
  const e11 = toV10(toV11(clone(early)));
  const v9e = toV9(e11, null);
  let s = toV8(v9e);
  write('v8', s);
  s = toV7(s);
  write('v7', s);
  s = toV6(s);
  write('v6', s);
  s = toV5(s);
  write('v5', s);
  s = toV4(s);
  write('v4', s);
  s = toV3(s);
  write('v3', s);
  s = toV2(s);
  write('v2', s);
  s = toV1(s);
  write('v1', s);
  console.log(`wrote ${OUT}/v1.json … v12.json and v11-tier1.json`);
}

main();
