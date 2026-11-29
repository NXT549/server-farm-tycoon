// Golden traces (rebuild step 0.3; recorded from the core since Decision 1, M93, docs/design/27-win98.md §27.10):
// the files in traces/ define "same game", and they change only with a deliberate gameplay change. These tests keep
// the recording honest: a short scenario re-records byte for byte, and every recorded command log, played back
// through the core with no bot (core/replay.ts), lands on every recorded digest.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createGame, replay, type LogEntry } from '../../core/index';
import { SCENARIOS, digestOf, logFile, recordScenario, renderTrace, traceFile, type Digest, type Scenario } from '../../tools/bot/golden';

const REPLAY_TIMEOUT_MS = 300_000;
const read = (path: string): string => readFileSync(path, 'utf8').split('\r\n').join('\n');
const scenario = (name: string, seed: number): Scenario => {
  const sc = SCENARIOS.find((x) => x.name === name && x.seed === seed);
  if (!sc) throw new Error(`no scenario ${name} seed ${seed}`);
  return sc;
};

/** Plays a recorded log with no bot: the digests it passes, in order (an idle trace starts with the new game). */
function replayed(sc: Scenario, log: LogEntry[]): Digest[] {
  const location = sc.location ?? 'hometown';
  const out: Digest[] = sc.kind === 'idle' ? [digestOf(createGame(sc.seed, undefined, { location }), 1)] : [];
  replay({ version: 1, seed: sc.seed, location, log }, (g, line) => out.push(digestOf(g, line.run)));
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
      const recorded = (JSON.parse(read(traceFile(sc))) as { digests: Digest[] }).digests;
      const got = replayed(sc, JSON.parse(read(logFile(sc))) as LogEntry[]);
      expect(got.length).toBe(recorded.length);
      // One by one, so a failure names the first day that differs, not a 300 kB diff.
      for (let i = 0; i < recorded.length; i++) expect(got[i], `${sc.name} digest ${i}`).toEqual(recorded[i]);
    },
    REPLAY_TIMEOUT_MS,
  );
});
