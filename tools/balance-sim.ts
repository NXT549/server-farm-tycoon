// Headless balance simulator (spec §13, DESIGN §10). A simple bot plays each seed and we report
// when it reaches the pacing milestones. Usage: npm run sim [-- --seeds 20 --days 2000]
// Imports only the pure core: no DOM, no randomness outside the seeded RNG.
import { acceptOffer, addServer, buyLicence, expandRoom, placeEntity, repairCost, repairServer, type ActionResult } from '../src/actions';
import { BALANCE } from '../src/balance';
import { contractSlots } from '../src/sim/contracts';
import { availability, buyLicenceError } from '../src/sim/progression';
import { capacityOf, drawOf } from '../src/sim/power';
import { tick } from '../src/sim/tick';
import { createInitialState, entityAt, type EntityKind, type GameState, type LicenceId, type ServerKind } from '../src/state';

declare const process: { argv: string[] };

const B = BALANCE;
const RESERVE = 300; // cash the bot keeps for running costs
const HOT = B.heat.warn; // §13: add cooling whenever a rack tile goes over 35°C
// Licences the bot buys, in order, once open and affordable. It never places a UPS, so skips that one.
const LICENCE_PRIORITY: LicenceId[] = ['pro', 'crac'];

export interface Run {
  seed: number;
  /** Tick each tier was reached, index 0 = Tier 2. */
  tierAt: number[];
  firstServed?: number;
  firstFan?: number;
  firstPdu?: number;
  at25k?: number;
  at1M?: number;
  bankruptAt?: number;
  electricity: number;
  gross: number;
  payPerCompute: number[];
  endLifetime: number;
}

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
}

/** Compute the bot has bought (servers that are working or will come back). */
function installedCompute(s: GameState): number {
  let total = 0;
  for (const e of s.entities) for (const sv of e.slots ?? []) if (sv && sv.status !== 'failed') total += B.servers[sv.kind].compute;
  return total;
}

function demand(s: GameState): number {
  return s.contracts.reduce((a, c) => a + c.compute, 0);
}

/** Layout: columns with x % 3 === 1 are kept for cooling, the rest for racks and PDUs. */
const coolingColumn = (x: number) => x % 3 === 1;

function freeTile(s: GameState, want: 'rack' | 'cooling'): { x: number; y: number } | null {
  for (let x = 0; x < s.roomCols; x++) {
    if (coolingColumn(x) !== (want === 'cooling')) continue;
    for (let y = 0; y < s.roomRows; y++) if (!entityAt(s, x, y)) return { x, y };
  }
  return null;
}

export function runSeed(seed: number, days: number): Run {
  let s = createInitialState(seed);
  const run: Run = { seed, tierAt: [], electricity: 0, gross: 0, payPerCompute: [], endLifetime: 0 };
  const apply = (r: ActionResult): boolean => {
    if (r.ok) s = r.state;
    return r.ok;
  };
  const place = (kind: EntityKind, want: 'rack' | 'cooling'): boolean => {
    if (s.cash - RESERVE < B.entities[kind].cost) return false;
    let tile = freeTile(s, want);
    if (!tile && apply(expandRoom(s))) tile = freeTile(s, want);
    if (!tile) return false;
    const ok = apply(placeEntity(s, kind, tile.x, tile.y));
    if (ok && kind === 'fanWall') run.firstFan ??= s.tick;
    if (ok && kind === 'pdu') run.firstPdu ??= s.tick;
    return ok;
  };
  /** Makes sure `watts` more fits, buying a PDU if needed. */
  const ensurePower = (watts: number): boolean => drawOf(s) + watts <= capacityOf(s) || place('pdu', 'rack');

  const total = days * B.time.ticksPerDay;
  for (let t = 0; t < total; t++) {
    // 0. Licences (DESIGN §13.10).
    for (const id of LICENCE_PRIORITY) {
      if (!buyLicenceError(s, id) && s.cash - RESERVE >= B.progression.licences[id].cost) apply(buyLicence(s, id));
    }

    // 1. Repair failed servers.
    for (const e of s.entities) {
      e.slots?.forEach((sv, i) => {
        if (sv?.status === 'failed' && s.cash - RESERVE >= repairCost(s, sv.kind)) apply(repairServer(s, e.id, i));
      });
    }

    // 2. Accept the most profitable offer it can serve with spare compute plus what it can afford now.
    if (s.contracts.length < contractSlots(s)) {
      const spare = installedCompute(s) - demand(s);
      const buyable = Math.floor(Math.max(0, s.cash - RESERVE) / (B.servers.basic.cost + B.entities.rack.cost / 4)) * B.servers.basic.compute;
      const best = [...s.offers]
        .filter((o) => o.compute <= spare + buyable)
        .sort((a, b) => b.payPerTick * b.duration - a.payPerTick * a.duration)[0];
      if (best && apply(acceptOffer(s, best.id))) run.payPerCompute.push(best.payPerTick / best.compute);
    }

    // 3. Buy servers until installed compute covers demand.
    for (let guard = 0; guard < 20 && installedCompute(s) < demand(s); guard++) {
      const kind: ServerKind =
        availability(s, 'pro').ok && s.cash - RESERVE >= B.servers.pro.cost * 2 ? 'pro' : 'basic';
      if (s.cash - RESERVE < B.servers[kind].cost) break;
      if (!ensurePower(B.servers[kind].watts)) break;
      let rack = s.entities.find((e) => e.slots?.includes(null));
      if (!rack) {
        if (!place('rack', 'rack')) break;
        rack = s.entities[s.entities.length - 1];
      }
      if (!rack || !apply(addServer(s, rack.id, kind))) break;
    }

    // 4. Cool any rack tile over 35°C: a fan wall in a neighbouring cooling column, else a CRAC.
    const hot = s.entities.find((e) => e.slots && s.temps[e.y * s.roomCols + e.x]! > HOT);
    if (hot) {
      const spots: { x: number; y: number }[] = [];
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const x = hot.x + dx;
          const y = hot.y + dy;
          if (x >= 0 && y >= 0 && x < s.roomCols && y < s.roomRows && coolingColumn(x) && !entityAt(s, x, y)) spots.push({ x, y });
        }
      const spot = spots[0];
      if (spot && s.cash - RESERVE >= B.entities.fanWall.cost && ensurePower(B.entities.fanWall.watts)) {
        if (apply(placeEntity(s, 'fanWall', spot.x, spot.y))) run.firstFan ??= s.tick;
      } else if (!spot && availability(s, 'crac').ok && ensurePower(B.entities.crac.watts)) {
        // No free neighbour: swap the nearest fan wall for a CRAC.
        const fan = s.entities.find((e) => e.kind === 'fanWall' && Math.abs(e.x - hot.x) <= 1 && Math.abs(e.y - hot.y) <= 1);
        if (fan && s.cash - RESERVE >= B.entities.crac.cost) {
          const before = s;
          const sold = s.entities.filter((e) => e.id !== fan.id);
          s = { ...s, entities: sold, cash: s.cash + B.entities.fanWall.cost * B.sellRefund };
          if (!apply(placeEntity(s, 'crac', fan.x, fan.y))) s = before;
        }
      }
    }

    // Play.
    if (s.speed === 0) s = { ...s, speed: 1 };
    const before = s;
    s = tick(s).state;
    run.gross += s.lifetimeEarnings - before.lifetimeEarnings;
    if (s.tier > before.tier) run.tierAt.push(s.tick);
    run.electricity += s.power.draw * B.power.electricityPerW;
    if (run.firstServed === undefined && s.lifetimeEarnings > 0) run.firstServed = s.tick;
    if (run.at25k === undefined && s.lifetimeEarnings >= 25_000) run.at25k = s.tick;
    if (run.at1M === undefined && s.lifetimeEarnings >= B.economy.winLifetime) {
      run.at1M = s.tick;
      s = { ...s, flags: { ...s.flags, keepPlaying: true } };
    }
    if (s.flags.gameOver) {
      run.bankruptAt = s.tick;
      break;
    }
  }
  run.endLifetime = s.lifetimeEarnings;
  return run;
}

// ---- Report ----

const fmt = {
  min: (t?: number) => (t === undefined ? '—' : `${(t / 60).toFixed(1)}m`),
  day: (t?: number) => (t === undefined ? '—' : `D${(t / B.time.ticksPerDay + 1).toFixed(1)}`),
  hr: (t?: number) => (t === undefined ? '—' : `${(t / 3600).toFixed(2)}h`),
};

function median(xs: number[]): number | undefined {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function main(): void {
const seeds = arg('seeds', 20);
const days = arg('days', 2000);
const started = performance.now();
const runs: Run[] = [];
console.log(`Balance sim: ${seeds} seeds × ${days} days (1 tick = 1s at 1×)\n`);
console.log('seed  served  fan    pdu    $25k    $1M     elec%  payback  tiers 2–6 (min)              result');
for (let seed = 1; seed <= seeds; seed++) {
  const r = runSeed(seed, days);
  runs.push(r);
  const avgRate = r.payPerCompute.length ? r.payPerCompute.reduce((a, b) => a + b, 0) / r.payPerCompute.length : 0;
  const net = avgRate * B.servers.basic.compute - B.servers.basic.watts * B.power.electricityPerW;
  const payback = net > 0 ? Math.round(B.servers.basic.cost / net) : NaN;
  console.log(
    [
      String(seed).padEnd(5),
      fmt.min(r.firstServed).padEnd(7),
      fmt.day(r.firstFan).padEnd(6),
      fmt.day(r.firstPdu).padEnd(6),
      fmt.min(r.at25k).padEnd(7),
      fmt.hr(r.at1M).padEnd(7),
      `${((100 * r.electricity) / Math.max(1, r.gross)).toFixed(1)}%`.padEnd(6),
      String(payback).padEnd(8),
      r.tierAt.map((t) => (t / 60).toFixed(0)).join(' / ').padEnd(28),
      r.bankruptAt !== undefined ? `BANKRUPT ${fmt.day(r.bankruptAt)}` : `ok ($${Math.round(r.endLifetime).toLocaleString('en-US')})`,
    ].join(' '),
  );
}

const pick = (f: (r: Run) => number | undefined) => runs.map(f).filter((x): x is number => x !== undefined);
console.log('\nMedians vs spec §13 targets');
console.log(`  first contract served  ${fmt.min(median(pick((r) => r.firstServed)))}   (target < 1m)`);
console.log(`  first fan wall         ${fmt.day(median(pick((r) => r.firstFan)))}   (target D2–3)`);
console.log(`  first PDU              ${fmt.day(median(pick((r) => r.firstPdu)))}   (target D4–6)`);
console.log(`  $25k lifetime          ${fmt.min(median(pick((r) => r.at25k)))}   (target 20–30m)`);
console.log(`  $1M lifetime           ${fmt.hr(median(pick((r) => r.at1M)))}   (target 3–4h)  reached by ${pick((r) => r.at1M).length}/${runs.length}`);
for (let i = 0; i < B.progression.tiers.length - 1; i++) {
  console.log(`  Tier ${i + 2}                 ${fmt.min(median(pick((r) => r.tierAt[i])))}   reached by ${pick((r) => r.tierAt[i]).length}/${runs.length}`);
}
console.log(`  electricity share      ${median(runs.map((r) => (100 * r.electricity) / Math.max(1, r.gross)))?.toFixed(1)}%   (target 10–20%)`);
console.log(`  bankruptcies           ${runs.filter((r) => r.bankruptAt !== undefined).length}/${runs.length}`);
console.log(`\n(${((performance.now() - started) / 1000).toFixed(1)}s)`);
}

if ((process.argv[1] ?? '').split('\\').join('/').endsWith('tools/balance-sim.ts')) main();
