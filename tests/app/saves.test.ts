// Rebuild step 8.9 (M83): the Saves screen's disk work (app/ui/saves.ts) on a localStorage store over a plain
// object, and its view-model (app/vm/saves.ts).
import { describe, expect, it } from 'vitest';
import { apply, createGame, runTicks, type Game } from '../../core/index';
import { open, seal, serialise } from '../../app/persist/envelope';
import type { Export } from '../../app/persist/files';
import type { Skipped } from '../../app/persist/load';
import { LocalSaveStore, readLastChance, writeLastChance, type StorageLike } from '../../app/persist/store-local';
import type { SaveRef } from '../../app/persist/store';
import { createStore } from '../../app/store';
import { createSaves, freeSlotId, LAST_SLOT_KEY, type PickedFile } from '../../app/ui/saves';
import { Autosave } from '../../app/persist/autosave';
import { createView, MAIN_SLOT } from '../../app/view/state';
import { ago, deleteKey, savesVM, skippedLines } from '../../app/vm/saves';

const MIN = 60_000;

function memory(): StorageLike {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => void map.set(k, v),
    removeItem: (k) => void map.delete(k),
  };
}

const info = (slot: string, name = 'Company') => ({ slot, name, app: 'test', savedAt: '2026-11-22T10:00:00.000Z' });

function setup(game: Game = createGame(5)) {
  const storage = memory();
  const disk = new LocalSaveStore(storage);
  const store = createStore(game);
  const view = createView();
  const calls = { reset: 0, saves: 0, downloads: [] as Export[] };
  const saves = createSaves({
    store,
    view,
    disk,
    autosave: {
      save: () => {
        calls.saves++;
        return Promise.resolve(true);
      },
      reset: () => void calls.reset++,
    },
    app: 'test',
    now: () => '2026-11-22T12:00:00.000Z',
    ageOf: () => 0,
    clearLastChance: (slot) => storage.removeItem(`sft.last:${slot}`),
    download: (f) => void calls.downloads.push(f),
    freshGame: () => createGame(77),
  });
  return { storage, disk, store, view, saves, calls };
}

const file = (name: string, text: string, size = text.length): PickedFile => ({ name, size, text: () => Promise.resolve(text) });

describe('the saves service', () => {
  it('saves now into the manual generation of the slot being played', async () => {
    const { disk, saves, view } = setup();
    expect(await saves.saveNow()).toBe(true);
    const refs = await disk.list();
    expect(refs.map((r) => [r.slot, r.gen])).toEqual([[MAIN_SLOT, 'manual']]);
    expect(view.saveList.value).toEqual(refs);
  });

  it('loads another slot: replaces the game, switches the slot, remembers it, restarts autosave', async () => {
    const { disk, saves, store, view, calls } = setup();
    const other = createGame(9);
    runTicks(other, 30);
    await disk.save('b', seal(other, info('b', 'Second')), 'manual');
    expect(await saves.load('b', 'manual')).toBe(true);
    expect(store.game.world.tick).toBe(30);
    expect(view.slot.value).toEqual({ id: 'b', name: 'Second' });
    expect(await disk.kvGet(LAST_SLOT_KEY)).toBe('b');
    expect(calls.reset).toBe(1);
    expect(view.started.value).toBe(true);
    expect(view.screen.value).toBeNull();
  });

  it('refuses a damaged save and keeps the game', async () => {
    const { disk, saves, store } = setup();
    const before = store.game;
    const env = seal(createGame(9), info('b'));
    await disk.save('b', { ...env, checksum: '00000000' }, 'manual');
    expect(await saves.load('b', 'manual')).toBe(false);
    expect(store.game).toBe(before);
  });

  it('deletes another slot, but never the one being played', async () => {
    const { disk, saves } = setup();
    await disk.save('b', seal(createGame(9), info('b')), 'auto-0');
    await disk.save(MAIN_SLOT, seal(createGame(5), info(MAIN_SLOT)), 'auto-0');
    await saves.removeSlot(MAIN_SLOT);
    await saves.removeSlot('b');
    expect((await disk.list()).map((r) => r.slot)).toEqual([MAIN_SLOT]);
  });

  it('Delete save wipes the slot and its last-chance copy, and starts a fresh profile on the menu', async () => {
    const { disk, saves, store, view, storage } = setup();
    expect(apply(store.game, { t: 'company.abandon', seed: 3 }).ok).toBe(true);
    await saves.saveNow();
    writeLastChance(storage, MAIN_SLOT, serialise(seal(store.game, info(MAIN_SLOT))));
    view.started.value = true;
    await saves.deleteCurrent();
    expect(await disk.list()).toEqual([]);
    expect(readLastChance(storage, MAIN_SLOT)).toBeNull();
    expect(store.game.profile.runs).toBe(1);
    expect(view.started.value).toBe(false);
    expect(view.screen.value).toBe('menu');
  });

  it('exports a file that opens', () => {
    const { saves, calls } = setup();
    saves.exportCurrent();
    const f = calls.downloads[0];
    expect(f?.name).toMatch(/\.sftsave$/);
    expect(open(f?.text ?? '').ok).toBe(true);
  });

  it('imports a file into a new slot each time, named after the file', async () => {
    const { disk, saves } = setup();
    const text = serialise(seal(createGame(9), info('x')));
    expect(await saves.importFile(file('My Farm.sftsave', text))).toBe('import-1');
    expect(await saves.importFile(file('again.sftsave', text))).toBe('import-2');
    const refs = await disk.list();
    expect(refs.find((r) => r.slot === 'import-1')?.name).toBe('My Farm');
    expect(refs.find((r) => r.slot === 'import-2')?.name).toBe('again');
  });

  it('refuses a file that is not a save, or far too big', async () => {
    const { disk, saves } = setup();
    expect(await saves.importFile(file('notes.txt', 'hello'))).toBeNull();
    expect(await saves.importFile(file('huge.sftsave', '{}', 64 * 1024 * 1024))).toBeNull();
    expect(await disk.list()).toEqual([]);
  });

  it('Exit to menu saves first, then shows the menu', async () => {
    const { saves, view, calls } = setup();
    saves.openMenu();
    expect(view.screen.value).toBe('menu');
    await Promise.resolve();
    expect(calls.saves).toBe(1);
  });
});

describe('autosave and slots', () => {
  function autosave(enabled: { on: boolean }, slot: { id: string }) {
    const storage = memory();
    const disk = new LocalSaveStore(storage);
    const g = createGame(5);
    const auto = new Autosave({
      store: disk,
      game: () => g,
      slot: () => slot.id,
      name: () => 'Company',
      app: 'test',
      now: () => '2026-11-22T12:00:00.000Z',
      alert: () => undefined,
      lastChance: (s, text) => writeLastChance(storage, s, text),
      enabled: () => enabled.on,
    });
    return { storage, disk, auto };
  }

  it('writes nothing until a company is being played, not even the pagehide copy', async () => {
    const on = { on: false };
    const { storage, disk, auto } = autosave(on, { id: MAIN_SLOT });
    expect(await auto.save()).toBe(false);
    auto.pageHide();
    expect(await disk.list()).toEqual([]);
    expect(readLastChance(storage, MAIN_SLOT)).toBeNull();
    on.on = true;
    expect(await auto.save()).toBe(true);
    expect((await disk.list()).map((r) => r.gen)).toEqual(['auto-0']);
  });

  it('starts the new slot’s rotation after a switch', async () => {
    const slot = { id: MAIN_SLOT };
    const { disk, auto } = autosave({ on: true }, slot);
    await auto.save();
    await auto.save();
    slot.id = 'b';
    auto.reset();
    await auto.save();
    const b = (await disk.list()).filter((r) => r.slot === 'b');
    expect(b.map((r) => r.gen)).toEqual(['auto-0']);
  });

  it('finds a free slot id for a copy or an import', () => {
    expect(freeSlotId(new Set([MAIN_SLOT]), MAIN_SLOT)).toBe('main-2');
    expect(freeSlotId(new Set([MAIN_SLOT, 'main-2', 'main-3']), MAIN_SLOT)).toBe('main-4');
    expect(freeSlotId(new Set(), 'import', 1)).toBe('import-1');
  });
});

describe('the Saves view-model', () => {
  const ref = (slot: string, gen: SaveRef['gen'], name = slot): SaveRef => ({ slot, gen, savedAt: '2026-11-22T10:00:00.000Z', name, summary: { era: 2, day: 14, cash: 3400, flagship: 'Emberfall' }, bytes: 4096 });

  it('groups by slot, puts the one being played first, and offers delete only on the others', () => {
    const vm = savesVM([ref('b', 'auto-0', 'Second'), ref(MAIN_SLOT, 'manual', 'Company'), ref(MAIN_SLOT, 'auto-1')], MAIN_SLOT, () => 5 * MIN, deleteKey('b'));
    const slots = vm.slots ?? [];
    expect(slots.map((s) => s.slot)).toEqual([MAIN_SLOT, 'b']);
    expect(slots[0]?.remove).toBeNull();
    expect(slots[0]?.rows.map((r) => r.label)).toEqual(['Saved by you', 'Autosave']);
    expect(slots[1]?.remove).toEqual({ key: deleteKey('b'), armed: true });
    expect(slots[0]?.rows[0]?.summary).toBe('Era 2 · Garage · Day 14 · $3,400 · Emberfall');
    expect(slots[0]?.rows[0]?.when).toBe('5 min ago');
    expect(slots[0]?.rows[0]?.size).toBe('4 KB');
  });

  it('waits for the list', () => {
    expect(savesVM(null, MAIN_SLOT, () => 0, null)).toEqual({ slots: null });
  });

  it('says how long ago', () => {
    expect(ago(0)).toBe('just now');
    expect(ago(59 * MIN)).toBe('59 min ago');
    expect(ago(3 * 60 * MIN)).toBe('3 h ago');
    expect(ago(49 * 60 * MIN)).toBe('2 days ago');
  });

  it('words why boot could not open a save', () => {
    const skipped: Skipped[] = [{ gen: 'auto-0', savedAt: '2026-11-22T10:00:00.000Z', failure: { ok: false, reason: 'checksum' } }];
    expect(skippedLines(skipped)).toEqual(['Autosave (2026-11-22 10:00): its contents do not match its checksum']);
  });
});
