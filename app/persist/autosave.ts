// Autosave (rebuild step 6.3, docs/ARCHITECTURE.md §2.5). Saves every 30 s of running time, when the
// page is hidden, when it is going away, and after a bankruptcy, a win or an era. Three rotating
// generations (auto-0 → auto-1 → auto-2 → auto-0). A write that fails raises a persistent alert instead
// of failing silently, and the alert stays until a save gets through. On pagehide IndexedDB may not
// flush, so that save is a synchronous localStorage copy of the envelope as well.
//
// The shell owns the clock, the page events and the DOM; this class owns the rules, so it is tested
// with a fake store and a fake clock.
import type { Game } from '../../core/index';
import { seal, serialise } from './envelope';
import { AUTO_GENERATIONS, type Generation, type SaveStore } from './store';

/** Running time between saves, in ms of play (not paused, not hidden). */
export const AUTOSAVE_EVERY_MS = 30_000;
export const SAVE_FAILED_ALERT = "Couldn't save: export your game";

/** The events that save at once: the moments a player least wants to lose. */
const SAVE_ON = new Set(['bankrupt', 'won', 'era']);

export interface AutosaveDeps {
  store: SaveStore;
  game: () => Game;
  slot: () => string;
  name: () => string;
  app: string;
  /** ISO time now; the shell's clock. */
  now: () => string;
  /** Raises the alert pill with this text, or clears it with null. */
  alert: (message: string | null) => void;
  /** Synchronous last-chance write (localStorage) for pagehide; false when it was refused. */
  lastChance: (slot: string, text: string) => boolean;
  /**
   * False while no company is being played yet (the boot menu): nothing is written, as the legacy saved only once a
   * session was active. Checked when a save is written, so one already queued is dropped too. Default: always.
   */
  enabled?: () => boolean;
}

export class Autosave {
  private elapsed = 0;
  private next: Generation | null = null;
  private queue: Promise<boolean> = Promise.resolve(true);

  constructor(private readonly d: AutosaveDeps) {}

  /**
   * Another slot or a new game is now the one being played: forget which generation comes next (it was the
   * old slot's rotation) and restart the 30 s count.
   */
  reset(): void {
    this.next = null;
    this.elapsed = 0;
  }

  /** The loop reports each stretch of play; saves when 30 s have run since the last save. */
  running(ms: number): Promise<boolean> | null {
    this.elapsed += ms;
    return this.elapsed >= AUTOSAVE_EVERY_MS ? this.save() : null;
  }

  /** Feed every game event here. */
  event(e: { t: string }): Promise<boolean> | null {
    return SAVE_ON.has(e.t) ? this.save() : null;
  }

  /** visibilitychange to hidden. */
  hidden(): Promise<boolean> {
    return this.save();
  }

  /**
   * pagehide: the copy that has to be on disk before the page is gone. Written to localStorage at once
   * (synchronously); the IndexedDB save is started too, and may or may not finish.
   */
  pageHide(): void {
    if (!this.on()) return;
    const env = this.envelope();
    this.d.lastChance(env.slot, serialise(env));
    void this.save();
  }

  /** Saves into the next generation. Saves queue: two at once never write the same generation. */
  save(): Promise<boolean> {
    this.elapsed = 0;
    this.queue = this.queue.then(() => this.write());
    return this.queue;
  }

  private envelope(): ReturnType<typeof seal> {
    return seal(this.d.game(), { slot: this.d.slot(), name: this.d.name(), app: this.d.app, savedAt: this.d.now() });
  }

  /** The generation after the newest automatic one in the store (auto-0 when there is none). */
  private async pick(): Promise<Generation> {
    if (this.next) return this.next;
    const slot = this.d.slot();
    const newest = (await this.d.store.list()).find((r) => r.slot === slot && r.gen !== 'manual');
    const at = newest ? AUTO_GENERATIONS.indexOf(newest.gen as (typeof AUTO_GENERATIONS)[number]) : -1;
    return AUTO_GENERATIONS[(at + 1) % AUTO_GENERATIONS.length] ?? 'auto-0';
  }

  private on(): boolean {
    return this.d.enabled?.() ?? true;
  }

  /** False when nothing was written: saving is off, or the write failed (then the alert is up). */
  private async write(): Promise<boolean> {
    if (!this.on()) return false;
    try {
      const gen = await this.pick();
      const env = this.envelope();
      await this.d.store.save(env.slot, env, gen);
      this.next = AUTO_GENERATIONS[(AUTO_GENERATIONS.indexOf(gen as (typeof AUTO_GENERATIONS)[number]) + 1) % AUTO_GENERATIONS.length] ?? 'auto-0';
      this.d.alert(null);
      return true;
    } catch {
      // The generation was not written, so the next try uses the same one.
      this.d.alert(SAVE_FAILED_ALERT);
      return false;
    }
  }
}
