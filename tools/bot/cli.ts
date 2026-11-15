// The balance bot's command line (rebuild step 5.1): `npm run sim`. The same flags as the legacy
// tools/balance-sim.ts, plus three for CI and debugging (rebuild step 5.3):
//   --json <file>    write the numbers a run is held to (tools/bot/report.ts Metrics) as JSON
//   --log <file>     write seed 1's command log for tools/replay.ts
//   --check <file>   compare them with a baseline written that way; exit 1 when one drifts past tolerance
// Usage: npm run sim [-- --seeds 20 --days 2000 --runs 3 --rebirthAt 300000 --location nordic --loans --noEnergy]
import { readFileSync, writeFileSync } from 'node:fs';
import { LOCATION_IDS, type LocationId } from '../../content/index';
import { runProfile } from './play';
import { recordLog } from './record';
import { compare, header, metrics, rows, summary, type Metrics } from './report';
import type { BotOptions, Run } from './types';

const flag = (name: string): number => process.argv.indexOf(`--${name}`);
const strArg = (name: string, fallback: string): string => {
  const i = flag(name);
  return i >= 0 ? (process.argv[i + 1] ?? fallback) : fallback;
};
const numArg = (name: string, fallback: number): number => {
  const i = flag(name);
  return i >= 0 ? Number(process.argv[i + 1]) : fallback;
};

export function main(): void {
  const seeds = numArg('seeds', 20);
  const loc = strArg('location', 'hometown') as LocationId;
  if (!LOCATION_IDS.includes(loc)) throw new Error(`Unknown --location ${loc}`);
  const opts: BotOptions = { days: numArg('days', 2000), runs: numArg('runs', 1), rebirthAt: numArg('rebirthAt', 300_000), location: loc, loans: process.argv.includes('--loans'), noEnergy: process.argv.includes('--noEnergy') };
  const started = performance.now();
  const profiles: Run[][] = [];
  console.log(header(seeds, opts));
  for (let seed = 1; seed <= seeds; seed++) {
    const runs = runProfile(seed, opts);
    profiles.push(runs);
    for (const line of rows(seed, runs)) console.log(line);
  }
  for (const line of summary(profiles, opts)) console.log(line);
  console.log(`\n(${((performance.now() - started) / 1000).toFixed(1)}s)`);

  const now = metrics(profiles, opts);
  const out = strArg('json', '');
  if (out) writeFileSync(out, `${JSON.stringify(now, null, 2)}\n`);
  const logFile = strArg('log', '');
  if (logFile) writeFileSync(logFile, JSON.stringify(recordLog(1, opts)));
  const baseline = strArg('check', '');
  if (baseline) {
    const why = compare(now, JSON.parse(readFileSync(baseline, 'utf8')) as Metrics);
    console.log(why.length ? `\nBASELINE CHECK FAILED\n  ${why.join('\n  ')}` : '\nBaseline check passed');
    if (why.length) process.exitCode = 1;
  }
}

if ((process.argv[1] ?? '').split(String.fromCharCode(92)).join('/').endsWith('tools/bot/cli.ts')) main();
