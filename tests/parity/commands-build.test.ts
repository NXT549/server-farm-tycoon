// Rebuild step 4.1 (docs/ARCHITECTURE.md Part 3, Phase 4): place, sell and room.expand equal the legacy
// placeEntity, sellEntity and expandRoom. Three sources of cases: every such action in the golden games,
// every entity kind / id on sampled bot days, and states built to reach each refusal branch. Every
// refusal's code is rendered back into the legacy English with the legacy tables and must match it,
// and so must the one warning (the power-over-capacity notice).
import { reasonText as appReasonText } from '../../app/text/en';
import { describe, expect, it } from 'vitest';
import { ENTITY_KINDS, type EntityKind } from '../../content/index';
import type { ApplyResult, Command, GameEvent, Reason } from '../../core/index';
import * as actions from '../../src/actions';
import { BALANCE } from '../../src/balance';
import { BUILD_DEFS } from '../../src/entities';
import { formatMoney } from '../../src/format';
import { MAX_TIER, mods, priceOf, tierDef } from '../../src/sim/modifiers';
import { eraLabel, lockText } from '../../src/sim/progression';
import type { GameState, TechId, Tier } from '../../src/state';
import { GOLDEN, checkCommand, reasonOf, replayGolden, sampleDays } from './commands';
import { stressed } from './helpers';

const TIMEOUT_MS = 600_000;
const NAMES = new Set(['placeEntity', 'sellEntity', 'expandRoom']);
/** Days of the bot runs to sample: every 4th keeps the file inside its timeout. */
const EVERY = 4;
/** Every SELL_ALL_EVERYth sampled day sells each entity in turn; the others sell a few. */
const SELL_ALL_EVERY = 10;
const RICH = 1e12;

// ---- the legacy English, from the codes ----

/** The legacy refusal text for a core reason, built only from the reason's params and the legacy label tables. */
function reasonText(r: Reason): string {
  switch (r.code) {
    case 'companyBankrupt':
      return 'Game over';
    case 'companySold':
      return 'The company has been sold';
    case 'locked': {
      const avail = r.era !== null ? { ok: false as const, reason: 'era' as const, tier: r.era as Tier } : { ok: false as const, reason: 'tech' as const, tech: r.tech as TechId };
      return `${BUILD_DEFS[r.item as EntityKind].label}: ${lockText(avail)}`;
    }
    case 'outOfRoom':
      return "Can't build there";
    case 'occupied':
      return 'Tile is occupied';
    case 'noCash':
      return `Not enough cash (${formatMoney(r.need as number)} needed)`;
    case 'nothingToSell':
      return 'Nothing to sell';
    case 'roomNeedsEra':
      return `Reach ${eraLabel(r.era as Tier)} to expand further`;
    case 'roomAtMax':
      return 'The room is already at its maximum size';
    default:
      return `unrendered reason ${r.code}`;
  }
}

/** The legacy warning text for this group's events (undefined when there is none). */
function warningText(events: GameEvent[]): string | undefined {
  const texts = events.flatMap((e) => (e.t === 'place.overloaded' ? ['Power draw is now over capacity: servers will trip'] : []));
  return texts.length ? texts.join(' ') : undefined;
}

// ---- running one case ----

const seen = new Map<string, number>();
const note = (key: string) => seen.set(key, (seen.get(key) ?? 0) + 1);

/** The core command for a logged legacy action. */
function commandFor(name: string, args: unknown[]): Command {
  if (name === 'placeEntity') return { t: 'place', kind: args[0] as EntityKind, x: args[1] as number, y: args[2] as number };
  if (name === 'sellEntity') return { t: 'sell', id: args[0] as number };
  if (name === 'expandRoom') return { t: 'room.expand' };
  throw new Error(`not a build action: ${name}`);
}

function legacyRun(s: GameState, c: Command): actions.ActionResult {
  if (c.t === 'place') return actions.placeEntity(s, c.kind, c.x, c.y);
  if (c.t === 'sell') return actions.sellEntity(s, c.id);
  if (c.t === 'room.expand') return actions.expandRoom(s);
  throw new Error(`not a build command: ${c.t}`);
}

/** Holds the core to the legacy on `before`, checks the text, and counts what was reached. */
function compare(before: GameState, legacy: actions.ActionResult, c: Command, at: string): ApplyResult {
  const { result } = checkCommand(before, legacy, c, at);
  if (legacy.ok) {
    if (!result.ok) throw new Error(`${at}: refused`);
    expect(warningText(result.events), `${at}: warning`).toBe(legacy.warning);
    expect(legacy.notice, `${at}: notice`).toBeUndefined();
    note(`${c.t}:ok`);
    for (const e of result.events) note(`event:${e.t}`);
  } else {
    const r = reasonOf(result);
    expect(reasonText(r), `${at}: reason text`).toBe(legacy.reason);
    expect(appReasonText(r, c.t), `${at}: app text`).toBe(legacy.reason);
    const detail = r.code === 'locked' ? (r.era !== null ? ':era' : ':tech') : '';
    note(`${c.t}:${r.code}${detail}`);
  }
  return result;
}

function check(s: GameState, c: Command, at: string): actions.ActionResult {
  const legacy = legacyRun(s, c);
  compare(s, legacy, c, at);
  return legacy;
}

// ---- building cases ----

function edit(s: GameState, f: (d: GameState) => void): GameState {
  const d = structuredClone(s);
  f(d);
  return d;
}

function freeTiles(s: GameState): { x: number; y: number }[] {
  const taken = new Set(s.entities.map((e) => `${e.x},${e.y}`));
  const out: { x: number; y: number }[] = [];
  for (let y = 0; y < s.roomRows; y++) for (let x = 0; x < s.roomCols; x++) if (!taken.has(`${x},${y}`)) out.push({ x, y });
  return out;
}

/** Every kind on a free tile, an occupied one and off the floor; with the cash it has, and with none. */
function placeCases(s: GameState, at: string): void {
  const free = freeTiles(s);
  const spots = [free[0], free[free.length - 1], s.entities[0] && { x: s.entities[0].x, y: s.entities[0].y }, { x: -1, y: 0 }, { x: s.roomCols, y: 0 }, { x: 0, y: s.roomRows }, { x: 0.5, y: 0 }].filter(
    (p): p is { x: number; y: number } => p !== undefined,
  );
  const poor = edit(s, (d) => (d.cash = 0));
  const rich = edit(s, (d) => (d.cash = RICH));
  for (const kind of ENTITY_KINDS) {
    for (const p of spots) check(s, { t: 'place', kind, x: p.x, y: p.y }, `${at} place ${kind} (${p.x},${p.y})`);
    if (free[0]) {
      check(poor, { t: 'place', kind, x: free[0].x, y: free[0].y }, `${at} poor place ${kind}`);
      check(rich, { t: 'place', kind, x: free[0].x, y: free[0].y }, `${at} rich place ${kind}`);
    }
  }
}

function sellCases(s: GameState, all: boolean, at: string): void {
  const ids = s.entities.map((e) => e.id);
  const pick = all ? ids : [ids[0], ids[Math.floor(ids.length / 2)], ids[ids.length - 1]].filter((id): id is number => id !== undefined);
  for (const id of [...pick, s.nextId, 0, -1]) check(s, { t: 'sell', id }, `${at} sell ${id}`);
}

function expandCases(s: GameState, at: string): void {
  const cost = actions.expandCost(s);
  check(s, { t: 'room.expand' }, `${at} expand`);
  check(edit(s, (d) => (d.cash = cost - 1)), { t: 'room.expand' }, `${at} expand short`);
  check(edit(s, (d) => (d.cash = cost)), { t: 'room.expand' }, `${at} expand exact`);
}

/** Places cooling until the draw passes capacity (a packed room trips first), to reach the warning. */
function overloadCases(s: GameState, at: string): void {
  let cur = edit(s, (d) => (d.cash = RICH));
  const kind = (['crac', 'fanWall', 'boxFan'] as const).find((k) => actions.placementError(cur, k, -1, -1) === "Can't build there");
  if (!kind) return;
  for (const p of freeTiles(cur)) {
    const legacy = check(cur, { t: 'place', kind, x: p.x, y: p.y }, `${at} overload ${kind} (${p.x},${p.y})`);
    if (!legacy.ok) return;
    cur = legacy.state;
    if (legacy.warning) return;
  }
}

describe('build commands parity with the legacy actions', () => {
  it(
    'replays every place, sell and room expansion of every golden game',
    () => {
      let n = 0;
      for (const [key, sc] of Object.entries(GOLDEN)) {
        replayGolden(
          sc,
          (name, args, before, result) => {
            compare(before, result, commandFor(name, args), `${key} #${n++} ${name}(${JSON.stringify(args)})`);
          },
          NAMES,
        );
      }
      expect(n).toBeGreaterThan(0);
    },
    TIMEOUT_MS,
  );

  it(
    'matches on sampled bot days for every kind, id and expansion, and on built states for every refusal',
    () => {
      const days = sampleDays(EVERY);
      days.forEach((s, i) => {
        const at = `day ${i} (tier ${s.tier}, tick ${s.tick})`;
        placeCases(s, at);
        sellCases(s, i % SELL_ALL_EVERY === 0, at);
        expandCases(s, at);
        if (i % SELL_ALL_EVERY === 0) {
          // The company over, either way: the status guard comes first.
          const bankrupt = edit(s, (d) => (d.flags.gameOver = true));
          const sold = edit(s, (d) => (d.flags.betweenRuns = true));
          for (const st of [bankrupt, sold]) {
            check(st, { t: 'place', kind: 'boxFan', x: 0, y: 0 }, `${at} over place`);
            check(st, { t: 'sell', id: s.entities[0]?.id ?? 0 }, `${at} over sell`);
            check(st, { t: 'room.expand' }, `${at} over expand`);
          }
          overloadCases(stressed(s)[2] ?? s, `${at} packed`);
          overloadCases(s, at);
        }
      });

      // Tech locked: the era is reached, the tech not learned (a kit tech too, for the 'Comes with' hint).
      const late = days.reduce((a, b) => (b.tier >= a.tier ? b : a));
      for (const kind of ENTITY_KINDS) {
        const unlearned = edit(late, (d) => {
          d.tech = d.tech.filter((t) => t !== kind);
          d.flags.unlockAll = false;
        });
        const free = freeTiles(unlearned)[0] ?? { x: 0, y: 0 };
        check(unlearned, { t: 'place', kind, x: free.x, y: free.y }, `unlearned ${kind}`);
      }
      // Era locked: a Basement day, every kind.
      const basement = days.find((s) => s.tier === 1);
      if (!basement) throw new Error('no Basement day');
      for (const kind of ENTITY_KINDS) check(basement, { t: 'place', kind, x: 0, y: 0 }, `basement ${kind}`);

      // The room: at each era's cap (needs a later era, or none can hold it), below it, and with debug unlock.
      for (let tier = 1; tier <= MAX_TIER; tier++) {
        const base = days.find((s) => s.tier === tier) ?? late;
        const cap = tierDef(tier as Tier).roomMaxCols;
        for (const cols of [cap - BALANCE.room.expandCols - 1, cap - BALANCE.room.expandCols, cap - BALANCE.room.expandCols + 1, cap, tierDef(MAX_TIER).roomMaxCols]) {
          for (const unlockAll of [false, true]) {
            const st = edit(base, (d) => {
              d.tier = tier as Tier;
              d.flags.unlockAll = unlockAll;
              d.temps = Array.from({ length: cols * d.roomRows }, (_, j) => d.temps[j] ?? j);
              d.roomCols = cols;
              d.cash = RICH;
            });
            check(st, { t: 'room.expand' }, `room tier ${tier} cols ${cols} unlock ${unlockAll}`);
          }
        }
      }
      // Places that must use the current (discounted) price, not the base one.
      const bulk = edit(late, (d) => {
        d.upgrades.bulk = 3;
        d.cash = priceOf(d, 'boxFan') - 1;
      });
      expect(mods(bulk).priceMult).toBeLessThan(1);
      check(bulk, { t: 'place', kind: 'boxFan', ...(freeTiles(bulk)[0] ?? { x: 0, y: 0 }) }, 'bulk short');

      // Every branch of every legacy refusal and the warning were reached.
      const expected = [
        'place:ok', 'sell:ok', 'room.expand:ok',
        'place:companyBankrupt', 'place:companySold', 'sell:companyBankrupt', 'sell:companySold', 'room.expand:companyBankrupt', 'room.expand:companySold',
        'place:locked:era', 'place:locked:tech', 'place:outOfRoom', 'place:occupied', 'place:noCash',
        'sell:nothingToSell',
        'room.expand:roomNeedsEra', 'room.expand:roomAtMax', 'room.expand:noCash',
        'event:place.overloaded',
      ];
      const missing = expected.filter((k) => !seen.has(k));
      expect(missing, `branches never reached; seen: ${JSON.stringify([...seen])}`).toEqual([]);
    },
    TIMEOUT_MS,
  );
});
