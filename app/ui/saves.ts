// What the Saves screen and the menu do with the disk (rebuild step 8.9, docs/ARCHITECTURE.md §2.5): list the slots,
// save now, load a slot's generation, delete a slot or the whole save being played, export the game to a file and
// import one into a new slot. The shell owns the clock and the browser; this owns the rules, so it is tested with a
// localStorage store on a plain object. Every outcome is told on the feed; nothing fails silently.
import type { Game } from '../../core/index';
import type { Autosave } from '../persist/autosave';
import { open, seal } from '../persist/envelope';
import { exportFile, importText, MAX_IMPORT_BYTES, type Export } from '../persist/files';
import type { Generation, SaveStore } from '../persist/store';
import type { Store } from '../store';
import { DEFAULT_SLOT_NAME, type View } from '../view/state';
import { failureText, type AgeOf } from '../vm/saves';
import { resume, say, showScreen } from './shell';

/** The kv key boot reads to pick the slot it opens. */
export const LAST_SLOT_KEY = 'lastSlot';
const IMPORT_BASE = 'import';
const EXTENSION = /\.sftsave$/i;
const FIRST_COPY = 2; // main → main-2: the first copy of a slot is its second

/** The first of `base-first`, `base-(first+1)`, … that no slot uses yet. */
export function freeSlotId(taken: ReadonlySet<string>, base: string, first = FIRST_COPY): string {
  let n = first;
  while (taken.has(`${base}-${n}`)) n++;
  return `${base}-${n}`;
}

/** What an `<input type="file">` hands over: enough to check the size before reading the text. */
export interface PickedFile {
  name: string;
  size: number;
  text(): Promise<string>;
}

export interface Saves {
  /** Rereads the list into view.saveList. */
  refresh(): Promise<void>;
  /** Exit to menu: saves the running game first (as the legacy did), then shows the menu with a fresh list. */
  openMenu(): void;
  /** The manual generation of the slot being played. */
  saveNow(): Promise<boolean>;
  load(slot: string, gen: Generation): Promise<boolean>;
  /** Another slot, all its generations. */
  removeSlot(slot: string): Promise<void>;
  /** Menu "Delete save": every generation of the slot being played and its last-chance copy; a fresh profile follows. */
  deleteCurrent(): Promise<void>;
  exportCurrent(): void;
  /** Into a new slot, listed for loading. Returns the slot, or null when the file was refused. */
  importFile(file: PickedFile): Promise<string | null>;
  ageOf: AgeOf;
}

export interface SavesDeps {
  store: Store;
  view: View;
  disk: SaveStore;
  autosave: Pick<Autosave, 'save' | 'reset'>;
  app: string;
  /** ISO time now. */
  now: () => string;
  ageOf: AgeOf;
  clearLastChance: (slot: string) => void;
  download: (file: Export) => void;
  /** A fresh profile and company, with a seed the shell picks. */
  freshGame: () => Game;
}

export function createSaves(d: SavesDeps): Saves {
  const { store, view, disk } = d;
  const sealNow = (g: Game, slot: { id: string; name: string }) => seal(g, { slot: slot.id, name: slot.name, app: d.app, savedAt: d.now() });

  const saves: Saves = {
    ageOf: d.ageOf,

    async refresh() {
      view.saveList.value = await disk.list();
    },

    openMenu() {
      showScreen(view, 'menu');
      void d.autosave.save().then(() => saves.refresh());
    },

    async saveNow() {
      const slot = view.slot.value;
      try {
        await disk.save(slot.id, sealNow(store.game, slot), 'manual');
      } catch {
        say(view, 'bad', "Couldn't save: export your game");
        return false;
      }
      say(view, 'info', 'Saved');
      await saves.refresh();
      return true;
    },

    async load(slot, gen) {
      const text = await disk.load(slot, gen);
      if (text === null) {
        say(view, 'warn', 'That save is gone');
        await saves.refresh();
        return false;
      }
      const r = open(text);
      if (!r.ok) {
        say(view, 'warn', `That save couldn't be opened: ${failureText(r)}`);
        return false;
      }
      store.replace(r.game);
      view.slot.value = { id: slot, name: r.envelope.name };
      d.autosave.reset();
      view.hadSave.value = true;
      view.selection.value = null;
      view.selectedPerk.value = null;
      await disk.kvSet(LAST_SLOT_KEY, slot);
      resume(view);
      say(view, 'info', `Loaded ${r.envelope.name}`);
      return true;
    },

    async removeSlot(slot) {
      if (slot === view.slot.value.id) return; // the menu's Delete save does that one
      await disk.remove(slot);
      d.clearLastChance(slot);
      view.confirm.value = null;
      await saves.refresh();
      say(view, 'info', 'Save deleted');
    },

    async deleteCurrent() {
      const slot = view.slot.value.id;
      // Off first: an autosave queued behind the delete must not write the old company back.
      view.started.value = false;
      await disk.remove(slot);
      // The pagehide copy is a load candidate too (loadBest): left behind, the deleted save would come back.
      d.clearLastChance(slot);
      store.replace(d.freshGame());
      view.slot.value = { id: slot, name: DEFAULT_SLOT_NAME };
      d.autosave.reset();
      view.started.value = false;
      view.hadSave.value = false;
      view.selection.value = null;
      showScreen(view, 'menu');
      await saves.refresh();
      say(view, 'info', 'Save deleted');
    },

    exportCurrent() {
      d.download(exportFile(sealNow(store.game, view.slot.value)));
    },

    async importFile(file) {
      if (file.size > MAX_IMPORT_BYTES) {
        say(view, 'warn', `That file couldn't be opened: ${failureText({ ok: false, reason: 'tooBig', bytes: file.size })}`);
        return null;
      }
      const r = importText(await file.text(), file.size);
      if (!r.ok) {
        say(view, 'warn', `That file couldn't be opened: ${failureText(r)}`);
        return null;
      }
      const taken = new Set((await disk.list()).map((x) => x.slot));
      const slot = { id: freeSlotId(taken, IMPORT_BASE, 1), name: file.name.replace(EXTENSION, '') || 'Imported save' };
      try {
        await disk.save(slot.id, sealNow(r.game, slot), 'manual');
      } catch {
        say(view, 'bad', "Couldn't store the imported save");
        return null;
      }
      await saves.refresh();
      say(view, 'info', `Imported "${slot.name}": load it from the list`);
      return slot.id;
    },
  };
  return saves;
}
