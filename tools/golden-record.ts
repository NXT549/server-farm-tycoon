// Golden traces (rebuild step 0.3, docs/ARCHITECTURE.md): an executable definition of "same game".
// Plays fixed scenarios on the current code (src/ + the balance bot) and records, per scenario, the
// bot's action log and a digest of the state at every day boundary. The rebuilt core must reproduce
// every digest. Deterministic: recording twice gives byte-identical files.
//
//   npm run golden:record                 write tests/golden/traces/*.json
//   npm run golden:record -- --only idle  only scenarios whose name contains "idle"
//   npm run golden:record -- --check      record and compare with the files on disk (exit 1 on a difference)
//
// Imports only the pure core and the bot.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { BALANCE } from '../src/balance';
import { foundStudio } from '../src/sim/studio';
import { tick } from '../src/sim/tick';
import { createInitialState, type GameState, type LocationId, type ServerStatus } from '../src/state';
import { runProfile, setBotHook, type BotOptions } from './balance-sim';

declare const process: { argv: string[]; exitCode?: number };

const OUT_DIR = 'tests/golden/traces';
/** Floats are rounded to this many decimals in a digest, so a last-bit difference in summation order can't fail parity. */
const DIGEST_DECIMALS = 6;
const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX = 16;
const HASH_CHARS = 8;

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

/** One day boundary (or the end of a company). */
export interface Digest {
  /** 1 for the first company of the profile. */
  run: number;
  tick: number;
  cash: number;
  lifetime: number;
  reputation: number;
  tier: number;
  entities: number;
  cables: number;
  servers: Record<ServerStatus, number>;
  temps: number;
  /** The five RNG streams: main, DDoS, wear, studio, story. */
  rng: number[][];
  fans: number;
  players: number;
  exp: Record<string, number>;
  sites: number;
  nextId: number;
  /** FNV-1a of JSON.stringify(state): catches anything the fields above miss (old code only). */
  hash: string;
}

/**
 * The action log: a number n is "n ticks played"; ['~', patch] is a field the bot set directly
 * (speed, keepPlaying); [name, args] is an action that succeeded, [name, args, reason] one that was refused.
 * Actions the bot rolled back (it tries a swap, then restores the state) are not in the log.
 */
export type LogEntry = number | [string, unknown] | [string, unknown, string];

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

export function digestOf(s: GameState, run: number): Digest {
  const servers: Record<ServerStatus, number> = { online: 0, tripped: 0, restarting: 0, failed: 0, repairing: 0 };
  for (const e of s.entities) for (const sv of e.slots ?? []) if (sv) servers[sv.status] += 1;
  const exp: Record<string, number> = {};
  for (const [k, v] of Object.entries(s.exp)) exp[k] = round(v);
  return {
    run,
    tick: s.tick,
    cash: round(s.cash),
    lifetime: round(s.lifetimeEarnings),
    reputation: round(s.reputation),
    tier: s.tier,
    entities: s.entities.length,
    cables: s.cables.length,
    servers,
    temps: round(s.temps.reduce((a, t) => a + t, 0)),
    rng: [s.rng, s.ddos.rng, s.wear.rng, s.studio.rng, s.story.rng].map((r) => [...r.s]),
    fans: round(s.studio.fans),
    players: round(s.studio.games.reduce((a, g) => a + g.players, 0)),
    exp,
    sites: s.sites.length,
    nextId: s.nextId,
    hash: fnv1a(JSON.stringify(s)),
  };
}

/** Collects digests and the log while something plays. */
function recorder(): { digests: Digest[]; log: LogEntry[]; hook: Parameters<typeof setBotHook>[0] & object; finish(): void } {
  const digests: Digest[] = [];
  const log: LogEntry[] = [];
  /** Where in the log each state the bot has held became current, so a rollback can be undone in the log too. */
  const at = new WeakMap<GameState, number>();
  let last: GameState | null = null;
  let run = 1;
  let lastDigestTick = -1;

  /** Makes `s` the current state: trims the log after a rollback, or notes a field the bot set by hand. */
  const arrive = (s: GameState): void => {
    const pos = at.get(s);
    if (pos !== undefined) {
      if (pos < log.length) log.length = pos;
    } else {
      if (last && (s.speed !== last.speed || s.flags.keepPlaying !== last.flags.keepPlaying)) log.push(['~', { speed: s.speed, keepPlaying: s.flags.keepPlaying }]);
      at.set(s, log.length);
    }
    last = s;
  };
  const digest = (s: GameState): void => {
    digests.push(digestOf(s, run));
    lastDigestTick = s.tick;
  };

  return {
    digests,
    log,
    hook: {
      action(name, before, args, result) {
        arrive(before);
        const clean = [...args];
        while (clean.length && clean[clean.length - 1] === undefined) clean.pop();
        if (!result.ok) {
          log.push([name, clean, result.reason]);
          at.set(before, log.length);
          return;
        }
        log.push([name, clean]);
        at.set(result.state, log.length);
        last = result.state;
        if (name === 'sellCompany') digest(result.state);
        if (name === 'foundCompany') {
          run += 1;
          lastDigestTick = -1;
          digest(result.state);
        }
      },
      tick(before, after) {
        arrive(before);
        const tail = log[log.length - 1];
        if (typeof tail === 'number') log[log.length - 1] = tail + 1;
        else log.push(1);
        at.set(after, log.length);
        last = after;
        if (after.tick % BALANCE.time.ticksPerDay === 0) digest(after);
      },
    },
    finish() {
      if (last && last.tick !== lastDigestTick) digest(last);
    },
  };
}

export function recordScenario(sc: Scenario): Trace {
  const rec = recorder();
  if (sc.kind === 'idle') {
    let s = foundStudio(createInitialState(sc.seed, undefined, [], sc.location ?? 'hometown'));
    const paused = s;
    s = { ...s, speed: 1 };
    rec.hook.tick(paused, paused); // seeds the recorder with the start state (and its tick-0 digest)…
    rec.log.length = 0; // …without counting a tick
    for (let t = 0; t < sc.days * BALANCE.time.ticksPerDay; t++) {
      const next = tick(s).state;
      rec.hook.tick(s, next);
      s = next;
    }
  } else {
    const opts: BotOptions = { days: sc.days, runs: sc.runs ?? 1, rebirthAt: sc.rebirthAt ?? Infinity, location: sc.location ?? 'hometown', loans: sc.loans ?? false, noEnergy: sc.noEnergy ?? false };
    setBotHook(rec.hook);
    try {
      runProfile(sc.seed, opts);
    } finally {
      setBotHook(null);
    }
  }
  rec.finish();
  return { scenario: sc, digests: rec.digests, log: rec.log };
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
export const logFile = (sc: Scenario): string => `${OUT_DIR}/${sc.name}-s${sc.seed}.actions.json`;

/** One array element per line: stable, and a diff shows the day or the action that moved. */
const lines = (xs: readonly unknown[]): string => (xs.length ? `[\n${xs.map((x) => JSON.stringify(x)).join(',\n')}\n]` : '[]');

/** The digest file. The log is its own file: the digest file names its length and hash. */
export function renderTrace(t: Trace): { trace: string; log: string } {
  const log = `${lines(t.log)}\n`;
  const trace = `{\n"scenario": ${JSON.stringify(t.scenario)},\n"actions": ${t.log.filter((e) => typeof e !== 'number').length},\n"logHash": "${fnv1a(log)}",\n"digests": ${lines(t.digests)}\n}\n`;
  return { trace, log };
}

function main(): void {
  const only = process.argv.indexOf('--only') >= 0 ? (process.argv[process.argv.indexOf('--only') + 1] ?? '') : '';
  const check = process.argv.includes('--check');
  mkdirSync(OUT_DIR, { recursive: true });
  let differences = 0;
  for (const sc of SCENARIOS.filter((x) => `${x.name}-s${x.seed}`.includes(only))) {
    const started = performance.now();
    const out = renderTrace(recordScenario(sc));
    const file = traceFile(sc);
    const secs = ((performance.now() - started) / 1000).toFixed(1);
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

if ((process.argv[1] ?? '').split('\\').join('/').endsWith('tools/golden-record.ts')) main();
