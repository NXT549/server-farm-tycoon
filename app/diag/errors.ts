// Crashes and the bug report (rebuild step 7.4, docs/ARCHITECTURE.md §2.4). Anything the page throws that nobody
// caught lands here, becomes a CapturedError, and puts the error card up. The report the card offers is a replay
// log (the store's base state, then every accepted command and the ticks between) plus what the shell knew, so
// `npx tsx tools/replay.ts report.json --last` plays the game again and prints the hash the report quotes.
import type { ReplayLogV2 } from '../../core/index';
import type { Store } from '../store';
import type { DiagEntry } from './log';
import type { PerfSnapshot } from './perf';

export type ErrorSource = 'error' | 'unhandledrejection' | 'command' | 'render';

export interface CapturedError {
  source: ErrorSource;
  message: string;
  stack: string;
}

/** Whatever was thrown (it may not be an Error), as data. */
export function capture(thrown: unknown, source: ErrorSource): CapturedError {
  if (thrown instanceof Error) return { source, message: thrown.message || thrown.name, stack: thrown.stack ?? '' };
  return { source, message: typeof thrown === 'string' ? thrown : safeJson(thrown), stack: '' };
}

function safeJson(x: unknown): string {
  try {
    return JSON.stringify(x) ?? String(x);
  } catch {
    return String(x);
  }
}

/** The two events a page raises for what nobody caught. */
export interface ErrorTarget {
  addEventListener(type: 'error', listener: (e: ErrorEvent) => void): void;
  addEventListener(type: 'unhandledrejection', listener: (e: PromiseRejectionEvent) => void): void;
  removeEventListener(type: 'error', listener: (e: ErrorEvent) => void): void;
  removeEventListener(type: 'unhandledrejection', listener: (e: PromiseRejectionEvent) => void): void;
}

/** Calls `onError` for every uncaught error and rejected promise. Returns the function that removes the listeners. */
export function installErrorHandlers(target: ErrorTarget, onError: (e: CapturedError) => void): () => void {
  const onErr = (e: ErrorEvent): void => onError(capture(e.error ?? e.message, 'error'));
  const onRej = (e: PromiseRejectionEvent): void => onError(capture(e.reason, 'unhandledrejection'));
  target.addEventListener('error', onErr);
  target.addEventListener('unhandledrejection', onRej);
  return () => {
    target.removeEventListener('error', onErr);
    target.removeEventListener('unhandledrejection', onRej);
  };
}

/** What the shell adds to the replay log. */
export interface ReportContext {
  app: string;
  /** ISO time the report was made. */
  at: string;
  userAgent: string;
  diag: DiagEntry[];
  perf: PerfSnapshot;
}

/**
 * A bug report is a version-2 replay log with a `report` block. tools/replay.ts reads the log and ignores the
 * rest. `report.hash` is the hash of the game as the store held it, and `report.trusted` says whether replaying
 * the log reaches it: false when a command threw half way through the core, which leaves the live game in a state
 * the log does not describe (the replay then stops at the same refusal or the same throw, which is the clue).
 */
export interface BugReport extends ReplayLogV2 {
  report: {
    app: string;
    at: string;
    userAgent: string;
    error: CapturedError | null;
    tick: number;
    hash: string;
    trusted: boolean;
    diag: DiagEntry[];
    perf: PerfSnapshot;
  };
}

export function buildReport(store: Store, error: CapturedError | null, ctx: ReportContext): BugReport {
  return {
    ...store.replayLog(),
    report: { app: ctx.app, at: ctx.at, userAgent: ctx.userAgent, error, tick: store.game.world.tick, hash: store.hash(), trusted: !store.faulted, diag: ctx.diag, perf: ctx.perf },
  };
}

/** The text the player copies or downloads. */
export function reportText(r: BugReport): string {
  return JSON.stringify(r, null, 1);
}
