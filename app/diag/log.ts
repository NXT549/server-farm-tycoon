// The diagnostic log (rebuild step 7.4, docs/ARCHITECTURE.md §2.4): a small ring of what the shell noticed, kept for
// the bug report. Not the feed (that is for the player) and not the command log (that is the store's): this is
// "the save failed", "IndexedDB is unavailable", "the loop stopped". Plain data, so it goes in the report as is.
export type DiagLevel = 'info' | 'warn' | 'error';

export interface DiagEntry {
  /** ms since the epoch, from the shell's clock. */
  at: number;
  level: DiagLevel;
  text: string;
}

/** Entries kept; older ones fall off the front. */
export const DIAG_MAX = 200;
/** One entry's text is cut here, so a huge stack cannot crowd out the rest. */
export const DIAG_TEXT_MAX = 2000;

export class DiagLog {
  private readonly items: DiagEntry[] = [];

  constructor(private readonly now: () => number, private readonly cap: number = DIAG_MAX) {}

  add(level: DiagLevel, text: string): void {
    this.items.push({ at: this.now(), level, text: text.length > DIAG_TEXT_MAX ? `${text.slice(0, DIAG_TEXT_MAX)}…` : text });
    if (this.items.length > this.cap) this.items.splice(0, this.items.length - this.cap);
  }

  info(text: string): void {
    this.add('info', text);
  }

  warn(text: string): void {
    this.add('warn', text);
  }

  error(text: string): void {
    this.add('error', text);
  }

  /** A copy, oldest first. */
  entries(): DiagEntry[] {
    return this.items.map((e) => ({ ...e }));
  }

  clear(): void {
    this.items.length = 0;
  }
}
