// Golden traces (rebuild step 0.3; recorded from the core since Decision 1, M93): an executable definition of "same
// game". Plays fixed scenarios with the bot on the core (tools/bot) and records, per scenario, its command log and
// a digest of the game at every day boundary, at a sale, at a founding and at the end. They are the determinism
// guard: they change only with a deliberate gameplay change, and then they are re-recorded with it. Deterministic:
// recording twice gives byte-identical files.
//
//   npm run golden:record                 write tests/golden/traces/*.json
//   npm run golden:record -- --only idle  only scenarios whose name contains "idle"
//   npm run golden:check                  record and compare with the files on disk (exit 1 on a difference)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BALANCE, type LocationId, type ServerStatus } from '../../content/index';
import { apply, createGame, hashState, tick, type Command, type Game, type LogEntry, type ReplayLogV1 } from '../../core/index';
import { runProfile } from './play';
import type { BotOptions } from './types';

const OUT_DIR = 'tests/golden/traces';
/** Floats are rounded to this many decimals in a digest, so a last-bit difference in summation order can't fail it. */
const DIGEST_DECIMALS = 6;
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX = 16;
const HASH_CHARS = 8;
const MS_PER_SECOND = 1000; // unit conversion, not a tunable

export interface Scenario {
  name: string;
  seed: number;
  /** 'bot' plays the balance bot; 'idle' only unpauses and lets the clock run. */
  kind: 'bot' | 'idle';
  days: number;
  runs?: number;
  rebirthAt?: number;
  location?: LocationId;
  loans?: boolean;
  noEnergy?: boolean;
}

/** One day boundary (or a sale, a founding, the end). */
export interface Digest {
  /** 1 for the first company of the profile. */
  run: number;
  tick: number;
  cash: number;
  lifetime: number;
  reputation: number;
  /** The era (the legacy "tier"). */
  tier: number;
  entities: number;
  cables: number;
  servers: Record<ServerStatus, number>;
  temps: number;
  /** The random streams: main, DDoS, wear, story, and since M94 staff (Research's board). V22 retired the studio's. */
  rng: number[][];
  /** V22 (M104): clients hosted, the anchor's included, and your friend's MMO's size in compute (0 once it is gone). */
  clients: number;
  anchor: number;
  exp: Record<string, number>;
  sites: number;
  nextId: number;
  /** The core's hash of the whole game (core/hash.ts): catches anything the fields above miss. */
  hash: string;
}

export interface Trace {
  scenario: Scenario;
  digests: Digest[];
  log: LogEntry[];
}

const round = (x: number): number => {
  const k = 10 ** DIGEST_DECIMALS;
  return Math.round(x * k) / k;
};

export function fnv1a(text: string): string {
  let h = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return (h >>> 0).toString(HEX).padStart(HASH_CHARS, '0');
}

export function digestOf(g: Game, run: number): Digest {
  const w = g.world;
  const servers: Record<ServerStatus, number> = { online: 0, tripped: 0, restarting: 0, failed: 0, repairing: 0 };
  const entities = Object.values(w.entities);
  for (const e of entities) for (const sv of e.slots ?? []) if (sv) servers[sv.status] += 1;
  const exp: Record<string, number> = {};
  for (const [k, v] of Object.entries(w.progress.exp)) exp[k] = round(v);
  return {
    run,
    tick: w.tick,
    cash: round(w.cash),
    lifetime: round(w.lifetimeEarnings),
    reputation: round(w.reputation),
    tier: w.era,
    entities: entities.length,
    cables: Object.keys(w.cables).length,
    servers,
    temps: round(w.room.temps.reduce((a, t) => a + t, 0)),
    rng: [w.rng.main, w.rng.ddos, w.rng.wear, w.rng.story, w.rng.staff].map((r) => [...r.s]),
    clients: w.contracts.active.length,
    anchor: round(w.contracts.active.find((c) => c.anchor)?.compute ?? 0),
    exp,
    sites: w.sites.length,
    nextId: w.nextId,
    hash: hashState(g),
  };
}

/** Plays a scenario and records its log and digests. */
export function recordScenario(sc: Scenario): Trace {
  const digests: Digest[] = [];
  const log: LogEntry[] = [];
  let run = 1;
  let last: Game | null = null;
  let lastDigestTick = -1;
  const digest = (g: Game): void => {
    digests.push(digestOf(g, run));
    lastDigestTick = g.world.tick;
  };
  const ticked = (g: Game): void => {
    const tail = log[log.length - 1];
    if (typeof tail === 'number') log[log.length - 1] = tail + 1;
    else log.push(1);
    last = g;
    if (g.world.tick % BALANCE.time.ticksPerDay === 0) digest(g);
  };
  if (sc.kind === 'idle') {
    const g = createGame(sc.seed, undefined, { location: sc.location ?? 'hometown' });
    digest(g); // the start, before a tick
    const go: Command = { t: 'speed', speed: 1 };
    if (!apply(g, go).ok) throw new Error('the clock would not start');
    log.push(go);
    for (let t = 0; t < sc.days * BALANCE.time.ticksPerDay; t++) {
      tick(g);
      ticked(g);
    }
  } else {
    const opts: BotOptions = {
      days: sc.days,
      runs: sc.runs ?? 1,
      rebirthAt: sc.rebirthAt ?? Infinity,
      location: sc.location ?? 'hometown',
      loans: sc.loans ?? false,
      noEnergy: sc.noEnergy ?? false,
      watch: {
        command(c) {
          log.push(c);
        },
        // A swap whose second half failed: the bot restored the game, so those commands never happened.
        rolledBack(n) {
          log.length -= n;
        },
        tick: ticked,
        sold(g) {
          digest(g);
        },
        founded(g) {
          run += 1;
          lastDigestTick = -1;
          digest(g);
        },
      },
    };
    runProfile(sc.seed, opts);
  }
  const end = last as Game | null;
  if (end && end.world.tick !== lastDigestTick) digest(end);
  return { scenario: sc, digests, log };
}

/** A trace's log as a replay file (core/replay.ts plays it with no bot). */
export function replayFile(t: Trace): ReplayLogV1 {
  return { version: 1, seed: t.scenario.seed, location: t.scenario.location ?? 'hometown', log: t.log };
}

const BOT_DAYS = 400;
const BOT_SEEDS = 6;
const REBIRTH = { runs: 3, rebirthAt: 300_000, days: 600, seeds: 2 };
const IDLE_DAYS = 30;

export const SCENARIOS: Scenario[] = [
  ...Array.from({ length: BOT_SEEDS }, (_, i): Scenario => ({ name: 'bot-400d', seed: i + 1, kind: 'bot', days: BOT_DAYS })),
  ...Array.from({ length: REBIRTH.seeds }, (_, i): Scenario => ({ name: 'bot-rebirth', seed: i + 1, kind: 'bot', days: REBIRTH.days, runs: REBIRTH.runs, rebirthAt: REBIRTH.rebirthAt })),
  { name: 'bot-loans', seed: 1, kind: 'bot', days: BOT_DAYS, loans: true },
  { name: 'bot-noEnergy', seed: 1, kind: 'bot', days: BOT_DAYS, noEnergy: true },
  ...(['nordic', 'desert', 'metro'] as const).map((location): Scenario => ({ name: `bot-location-${location}`, seed: 1, kind: 'bot', days: BOT_DAYS, location })),
  { name: 'idle-30d', seed: 1, kind: 'idle', days: IDLE_DAYS },
];

export const traceFile = (sc: Scenario): string => `${OUT_DIR}/${sc.name}-s${sc.seed}.json`;
export const logFile = (sc: Scenario): string => `${OUT_DIR}/${sc.name}-s${sc.seed}.commands.json`;

/** One array element per line: stable, and a diff shows the day or the command that moved. */
const lines = (xs: readonly unknown[]): string => (xs.length ? `[\n${xs.map((x) => JSON.stringify(x)).join(',\n')}\n]` : '[]');

/** The digest file and the log file (the digest file names the log's length and hash). */
export function renderTrace(t: Trace): { trace: string; log: string } {
  const log = `${lines(t.log)}\n`;
  const trace = `{\n"scenario": ${JSON.stringify(t.scenario)},\n"commands": ${t.log.filter((e) => typeof e !== 'number').length},\n"logHash": "${fnv1a(log)}",\n"digests": ${lines(t.digests)}\n}\n`;
  return { trace, log };
}

function main(): void {
  const at = process.argv.indexOf('--only');
  const only = at >= 0 ? (process.argv[at + 1] ?? '') : '';
  const check = process.argv.includes('--check');
  mkdirSync(OUT_DIR, { recursive: true });
  let differences = 0;
  for (const sc of SCENARIOS.filter((x) => `${x.name}-s${x.seed}`.includes(only))) {
    const started = performance.now();
    const out = renderTrace(recordScenario(sc));
    const file = traceFile(sc);
    const secs = ((performance.now() - started) / MS_PER_SECOND).toFixed(1);
    if (check) {
      const onDisk = (path: string): string | null => (existsSync(path) ? readFileSync(path, 'utf8').split('\r\n').join('\n') : null);
      const same = onDisk(file) === out.trace && onDisk(logFile(sc)) === out.log;
      if (!same) differences += 1;
      console.log(`${same ? 'same     ' : 'DIFFERENT'} ${file} (${secs}s)`);
    } else {
      writeFileSync(file, out.trace);
      writeFileSync(logFile(sc), out.log);
      console.log(`wrote ${file} (${out.trace.length} bytes, log ${out.log.length} bytes, ${secs}s)`);
    }
  }
  if (differences > 0) {
    console.log(`${differences} trace(s) differ from the recorded ones`);
    process.exitCode = 1;
  }
}

if ((process.argv[1] ?? '').split('\\').join('/').endsWith('tools/bot/golden.ts')) main();
