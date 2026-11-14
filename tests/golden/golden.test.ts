// Golden traces (rebuild step 0.3, docs/ARCHITECTURE.md). The recorded files are the definition of
// "same game" the rebuilt core must reproduce. These tests keep the recording honest on the current
// code: a short scenario re-records identically, and a recorded action log, replayed through the
// actions and tick() alone (no bot), lands on every recorded digest.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as actions from '../../src/actions';
import { BALANCE } from '../../src/balance';
import { foundStudio } from '../../src/sim/studio';
import { tick } from '../../src/sim/tick';
import { createInitialState, type GameState, type Speed } from '../../src/state';
import { SCENARIOS, digestOf, logFile, recordScenario, renderTrace, traceFile, type Digest, type LogEntry, type Scenario } from '../../tools/golden-record';

const REPLAY_TIMEOUT_MS = 180_000;
const read = (path: string): string => readFileSync(path, 'utf8').split('\r\n').join('\n');
const scenario = (name: string, seed: number): Scenario => {
  const sc = SCENARIOS.find((x) => x.name === name && x.seed === seed);
  if (!sc) throw new Error(`no scenario ${name} seed ${seed}`);
  return sc;
};

type Action = (s: GameState, ...args: unknown[]) => actions.ActionResult;

/** Plays a recorded log with no bot: the digests it passes, in order. */
function replay(sc: Scenario, log: LogEntry[]): Digest[] {
  const table = actions as unknown as Record<string, Action>;
  let s = foundStudio(createInitialState(sc.seed, undefined, [], sc.location ?? 'hometown'));
  let run = 1;
  const out: Digest[] = sc.kind === 'idle' ? [digestOf(s, run)] : [];
  let lastDigestTick = -1;
  const digest = (): void => {
    out.push(digestOf(s, run));
    lastDigestTick = s.tick;
  };
  for (const entry of log) {
    if (typeof entry === 'number') {
      for (let i = 0; i < entry; i++) {
        s = tick(s).state;
        if (s.tick % BALANCE.time.ticksPerDay === 0) digest();
      }
      continue;
    }
    const [name, args, reason] = entry;
    if (name === '~') {
      const patch = args as { speed: Speed; keepPlaying: boolean };
      s = { ...s, speed: patch.speed, flags: { ...s.flags, keepPlaying: patch.keepPlaying } };
      continue;
    }
    const fn = table[name];
    if (!fn) throw new Error(`unknown action ${name}`);
    const r = fn(s, ...(args as unknown[]));
    if (reason !== undefined) {
      expect(r.ok ? null : r.reason, `${name} at tick ${s.tick}`).toBe(reason);
      continue;
    }
    if (!r.ok) throw new Error(`${name} refused at tick ${s.tick}: ${r.reason}`);
    s = r.state;
    if (name === 'sellCompany') digest();
    if (name === 'foundCompany') {
      run += 1;
      digest();
    }
  }
  if (s.tick !== lastDigestTick) digest();
  return out;
}

describe('golden traces', () => {
  it('has a trace and a log on disk for every scenario', () => {
    for (const sc of SCENARIOS) {
      const trace = JSON.parse(read(traceFile(sc))) as { scenario: Scenario; digests: Digest[] };
      expect(trace.scenario).toEqual(sc);
      expect(trace.digests.length).toBeGreaterThan(0);
      expect((JSON.parse(read(logFile(sc))) as LogEntry[]).length).toBeGreaterThan(0);
    }
  });

  it('re-records the idle scenario byte for byte', () => {
    const sc = scenario('idle-30d', 1);
    const out = renderTrace(recordScenario(sc));
    expect(out.trace).toBe(read(traceFile(sc)));
    expect(out.log).toBe(read(logFile(sc)));
  });

  it.each(SCENARIOS.map((sc) => [`${sc.name}-s${sc.seed}`, sc] as const))(
    'replays the recorded log of %s, without the bot, onto every recorded digest',
    (_name, sc) => {
      {
        const recorded = (JSON.parse(read(traceFile(sc))) as { digests: Digest[] }).digests;
        const log = JSON.parse(read(logFile(sc))) as LogEntry[];
        const replayed = replay(sc, log);
        expect(replayed.length).toBe(recorded.length);
        // Compare one by one so a failure names the first day that differs, not a 300 kB diff.
        for (let i = 0; i < recorded.length; i++) expect(replayed[i], `${sc.name} digest ${i}`).toEqual(recorded[i]);
      }
    },
    REPLAY_TIMEOUT_MS,
  );
});
