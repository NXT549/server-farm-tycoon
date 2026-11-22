// Rebuild step 7.4: diagnostics. The log and frame stats are plain data; a captured error is data; and the bug
// report is a replay log that plays back to the hash it quotes (the same check tools/replay.ts makes).
import { describe, expect, it } from 'vitest';
import { buildReport, capture, installErrorHandlers, reportText, type BugReport, type CapturedError, type ErrorTarget } from '../../app/diag/errors';
import { DIAG_MAX, DIAG_TEXT_MAX, DiagLog } from '../../app/diag/log';
import { FrameStats, PERF_FRAMES } from '../../app/diag/perf';
import { createStore } from '../../app/store';
import { createGame, replay } from '../../core/index';

describe('the diagnostic log', () => {
  it('keeps the most recent entries, oldest first', () => {
    let t = 0;
    const log = new DiagLog(() => (t += 1), 3);
    for (const x of ['a', 'b', 'c', 'd']) log.info(x);
    expect(log.entries().map((e) => e.text)).toEqual(['b', 'c', 'd']);
    expect(log.entries().map((e) => e.at)).toEqual([2, 3, 4]);
  });

  it('records the level, cuts a huge text, hands out copies and clears', () => {
    const log = new DiagLog(() => 0);
    log.warn('w');
    log.error('e'.repeat(DIAG_TEXT_MAX + 50));
    const [w, e] = log.entries();
    expect(w).toEqual({ at: 0, level: 'warn', text: 'w' });
    expect(e?.level).toBe('error');
    expect(e?.text.length).toBe(DIAG_TEXT_MAX + 1);
    if (w) w.text = 'changed';
    expect(log.entries()[0]?.text).toBe('w');
    log.clear();
    expect(log.entries()).toEqual([]);
    expect(DIAG_MAX).toBeGreaterThan(0);
  });
});

describe('frame stats', () => {
  it('is all zero before any frame', () => {
    expect(new FrameStats().snapshot()).toEqual({ frames: 0, avgMs: 0, p95Ms: 0, maxMs: 0, maxTicks: 0, tickMs: 0 });
  });

  it('summarises the frames it was given', () => {
    const p = new FrameStats();
    for (let i = 1; i <= 100; i++) p.record(i, i === 50 ? 8 : 0, i === 50 ? 16 : 0);
    const s = p.snapshot();
    expect(s.frames).toBe(100);
    expect(s.avgMs).toBeCloseTo(50.5);
    expect(s.p95Ms).toBe(96);
    expect(s.maxMs).toBe(100);
    expect(s.maxTicks).toBe(8);
    expect(s.tickMs).toBe(2);
  });

  it('keeps a fixed window and can be reset', () => {
    const p = new FrameStats();
    for (let i = 0; i < PERF_FRAMES + 40; i++) p.record(1);
    expect(p.snapshot().frames).toBe(PERF_FRAMES);
    p.reset();
    expect(p.snapshot().frames).toBe(0);
  });
});

describe('capturing what was thrown', () => {
  it('reads an Error, a string and an odd value', () => {
    const e = capture(new Error('boom'), 'error');
    expect(e).toMatchObject({ source: 'error', message: 'boom' });
    expect(e.stack).toContain('boom');
    expect(capture('plain', 'command')).toEqual({ source: 'command', message: 'plain', stack: '' });
    expect(capture({ code: 7 }, 'unhandledrejection').message).toBe('{"code":7}');
    const loop: Record<string, unknown> = {};
    loop.self = loop;
    expect(capture(loop, 'render').message).toBe('[object Object]');
  });

  it('listens for uncaught errors and rejections, and lets go', () => {
    const handlers = new Map<string, (e: never) => void>();
    const target = {
      addEventListener: (type: string, fn: (e: never) => void) => void handlers.set(type, fn),
      removeEventListener: (type: string) => void handlers.delete(type),
    } as unknown as ErrorTarget;
    const seen: CapturedError[] = [];
    const off = installErrorHandlers(target, (e) => seen.push(e));
    handlers.get('error')?.({ error: new Error('thrown'), message: 'ignored' } as never);
    handlers.get('error')?.({ error: undefined, message: 'script error' } as never);
    handlers.get('unhandledrejection')?.({ reason: new Error('rejected') } as never);
    expect(seen.map((e) => [e.source, e.message])).toEqual([
      ['error', 'thrown'],
      ['error', 'script error'],
      ['unhandledrejection', 'rejected'],
    ]);
    off();
    expect(handlers.size).toBe(0);
  });
});

describe('the bug report', () => {
  const ctx = { app: 'test', at: '2026-11-15T00:00:00.000Z', userAgent: 'vitest', diag: [], perf: new FrameStats().snapshot() };

  /** A short game: speed up, build a shelf, run a day, build a rack, run more. */
  function played() {
    const store = createStore(createGame(7));
    expect(store.dispatch({ t: 'speed', speed: 1 })).toBeNull();
    store.advance(30);
    expect(store.dispatch({ t: 'place', kind: 'shelf', x: 3, y: 3 })).toBeNull();
    store.advance(70);
    store.dispatch({ t: 'place', kind: 'shelf', x: 3, y: 3 }); // refused: the tile is taken, so it is not logged
    store.advance(5);
    return store;
  }

  it('is a version-2 replay log that plays back to the hash it quotes', () => {
    const store = played();
    const report = buildReport(store, capture(new Error('boom'), 'error'), ctx);
    expect(report.version).toBe(2);
    expect(report.report).toMatchObject({ tick: store.game.world.tick, hash: store.hash(), trusted: true, error: { message: 'boom' } });
    const lines = replay(report);
    expect(lines[lines.length - 1]?.hash).toBe(report.report.hash);
  });

  it('survives being copied as text, which is how it travels', () => {
    const store = played();
    const copy = JSON.parse(reportText(buildReport(store, null, ctx))) as BugReport;
    expect(copy.report.error).toBeNull();
    const lines = replay(copy);
    expect(lines[lines.length - 1]?.hash).toBe(store.hash());
  });

  it('still replays after the log has been folded into the base snapshot', () => {
    const store = createStore(createGame(7));
    store.dispatch({ t: 'speed', speed: 1 });
    for (let i = 0; i < 6000; i++) store.dispatch({ t: 'speed', speed: i % 2 === 0 ? 2 : 1 });
    store.advance(10);
    expect(store.log.length).toBeLessThan(6000);
    const lines = replay(buildReport(store, null, ctx));
    expect(lines[lines.length - 1]?.hash).toBe(store.hash());
  });

  it('says it cannot be trusted once a command threw inside the core', () => {
    const store = played();
    expect(store.faulted).toBe(false);
    expect(() => store.dispatch({ t: 'nonsense' } as never)).toThrow();
    expect(store.faulted).toBe(true);
    expect(buildReport(store, null, ctx).report.trusted).toBe(false);
    store.replace(createGame(8));
    expect(store.faulted).toBe(false);
  });
});
