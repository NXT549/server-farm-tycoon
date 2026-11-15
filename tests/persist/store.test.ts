// Rebuild step 6.3 (docs/ARCHITECTURE.md): both save stores keep, list, load and remove generations,
// and the autosave rotates them, falls back past a corrupt newest and raises the alert when a write fails.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { Autosave, AUTOSAVE_EVERY_MS, SAVE_FAILED_ALERT } from '../../app/persist/autosave';
import { checksumOf, seal, serialise, type SaveEnvelope } from '../../app/persist/envelope';
import { exportFile, exportName, importText, MAX_IMPORT_BYTES } from '../../app/persist/files';
import { adoptLegacy } from '../../app/persist/legacy/import';
import { loadBest } from '../../app/persist/load';
import type { SaveStore } from '../../app/persist/store';
import { IdbSaveStore } from '../../app/persist/store-idb';
import { LocalSaveStore, readLastChance, writeLastChance, type StorageLike } from '../../app/persist/store-local';
import { createGame } from '../../core/index';
import { readFileSync } from 'node:fs';

/** A Storage on a Map, with an optional quota in characters. */
function memory(quota = Infinity): StorageLike & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    get length() {
      return map.size;
    },
    key: (i) => [...map.keys()][i] ?? null,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      const used = [...map.entries()].reduce((n, [key, val]) => n + (key === k ? 0 : key.length + val.length), 0);
      if (used + k.length + v.length > quota) throw new DOMException('quota', 'QuotaExceededError');
      map.set(k, v);
    },
    removeItem: (k) => void map.delete(k),
  };
}

const stores: [string, () => SaveStore][] = [
  ['IndexedDB', () => new IdbSaveStore(new IDBFactory())],
  ['localStorage', () => new LocalSaveStore(memory())],
];

let clock = 0;
const stamp = (): string => new Date(Date.UTC(2026, 10, 15, 0, 0, clock++)).toISOString();
const envelope = (slot: string, cash: number, savedAt = stamp()): SaveEnvelope => {
  const g = createGame(1);
  g.world.cash = cash;
  return seal(g, { slot, name: `${slot} at ${cash}`, app: 'test', savedAt });
};

describe.each(stores)('%s save store', (_name, make) => {
  it('saves, lists newest first, loads and removes', async () => {
    const s = make();
    await s.save('main', envelope('main', 1), 'auto-0');
    await s.save('main', envelope('main', 2), 'manual');
    await s.save('other', envelope('other', 3), 'auto-1');
    const list = await s.list();
    expect(list.map((r) => `${r.slot}:${r.gen}`)).toEqual(['other:auto-1', 'main:manual', 'main:auto-0']);
    expect(list[1]?.summary.cash).toBe(2);
    expect(list[1]?.name).toBe('main at 2');
    expect(list[1]?.bytes).toBeGreaterThan(1000);
    expect(JSON.parse((await s.load('main', 'manual')) ?? '').payload.world.cash).toBe(2);
    expect(await s.load('main', 'auto-2')).toBeNull();
    await s.remove('main', 'manual');
    expect((await s.list()).map((r) => `${r.slot}:${r.gen}`)).toEqual(['other:auto-1', 'main:auto-0']);
    await s.remove('main');
    expect((await s.list()).map((r) => r.slot)).toEqual(['other']);
  });

  it('overwrites a generation and keeps settings apart from saves', async () => {
    const s = make();
    await s.save('main', envelope('main', 1), 'auto-0');
    await s.save('main', envelope('main', 5), 'auto-0');
    expect((await s.list()).length).toBe(1);
    expect(JSON.parse((await s.load('main', 'auto-0')) ?? '').payload.world.cash).toBe(5);
    expect(await s.kvGet('settings')).toBeUndefined();
    await s.kvSet('settings', { audio: { master: 0.5 } });
    await s.kvSet('lastSlot', 'main');
    expect(await s.kvGet('settings')).toEqual({ audio: { master: 0.5 } });
    expect(await s.kvGet('lastSlot')).toBe('main');
    expect((await s.list()).length).toBe(1);
  });
});

/** A store that works until told to fail. */
function flaky(inner: SaveStore): SaveStore & { failing: boolean } {
  const s = {
    failing: false,
    list: () => inner.list(),
    load: (slot: string, gen: Parameters<SaveStore['load']>[1]) => inner.load(slot, gen),
    save: (slot: string, env: SaveEnvelope, gen: Parameters<SaveStore['save']>[2]) => (s.failing ? Promise.reject(new Error('QuotaExceededError')) : inner.save(slot, env, gen)),
    remove: (slot: string, gen?: Parameters<SaveStore['remove']>[1]) => inner.remove(slot, gen),
    kvGet: (k: string) => inner.kvGet(k),
    kvSet: (k: string, v: unknown) => inner.kvSet(k, v),
  };
  return s;
}

function harness(store: SaveStore) {
  const g = createGame(1);
  const alerts: (string | null)[] = [];
  const last = memory();
  const auto = new Autosave({
    store,
    game: () => g,
    slot: () => 'main',
    name: () => 'Test',
    app: 'test',
    now: stamp,
    alert: (m) => alerts.push(m),
    lastChance: (slot, text) => writeLastChance(last, slot, text),
  });
  return { g, auto, alerts, last };
}

describe('autosave', () => {
  it('rotates auto-0 → auto-1 → auto-2 → auto-0, and the newest loads', async () => {
    const store = new IdbSaveStore(new IDBFactory());
    const { g, auto } = harness(store);
    const seen: string[] = [];
    for (let cash = 1; cash <= 4; cash++) {
      g.world.cash = cash;
      expect(await auto.save()).toBe(true);
      seen.push((await store.list())[0]?.gen ?? '');
    }
    expect(seen).toEqual(['auto-0', 'auto-1', 'auto-2', 'auto-0']);
    expect((await store.list()).length).toBe(3);
    const r = await loadBest(store, 'main');
    expect(r.ok && r.gen).toBe('auto-0');
    expect(r.ok && r.game.world.cash).toBe(4);
    expect(r.ok && r.skipped).toEqual([]);
  });

  it('picks up the rotation where the store left it, after a restart', async () => {
    const store = new IdbSaveStore(new IDBFactory());
    const first = harness(store);
    await first.auto.save();
    await first.auto.save();
    const second = harness(store); // a new page: no memory of the rotation
    await second.auto.save();
    expect((await store.list())[0]?.gen).toBe('auto-2');
  });

  it('a corrupt newest generation falls back to the previous one, is reported and is kept', async () => {
    const store = new IdbSaveStore(new IDBFactory());
    const { g, auto } = harness(store);
    for (const cash of [10, 20, 30]) {
      g.world.cash = cash;
      await auto.save();
    }
    // Damage the newest: the payload changes, the checksum does not.
    const newest = (await store.list())[0];
    if (!newest) throw new Error('nothing saved');
    const bad = JSON.parse((await store.load('main', newest.gen)) ?? '') as SaveEnvelope;
    bad.payload.world.cash = 999;
    await store.save('main', bad, newest.gen);
    const r = await loadBest(store, 'main');
    expect(r.ok && r.game.world.cash).toBe(20);
    expect(r.ok && r.skipped.map((s) => [s.gen, s.failure.reason])).toEqual([[newest.gen, 'checksum']]);
    expect((await store.list()).length).toBe(3);
    // Everything damaged: reported as such, nothing deleted.
    for (const ref of await store.list()) {
      const e = JSON.parse((await store.load('main', ref.gen)) ?? '') as SaveEnvelope;
      e.checksum = '00000000';
      await store.save('main', e, ref.gen);
    }
    const none = await loadBest(store, 'main');
    expect(none.ok).toBe(false);
    expect(!none.ok && none.reason).toBe('allFailed');
    expect(!none.ok && none.skipped.length).toBe(3);
    expect((await store.list()).length).toBe(3);
    expect(await loadBest(store, 'nothing-here')).toEqual({ ok: false, reason: 'none', skipped: [] });
  });

  it('a failed write raises the alert, keeps it, and a later save clears it', async () => {
    const store = flaky(new IdbSaveStore(new IDBFactory()));
    const { auto, alerts } = harness(store);
    expect(await auto.save()).toBe(true);
    expect(alerts).toEqual([null]);
    store.failing = true;
    expect(await auto.save()).toBe(false);
    expect(await auto.save()).toBe(false);
    expect(alerts.slice(1)).toEqual([SAVE_FAILED_ALERT, SAVE_FAILED_ALERT]);
    store.failing = false;
    expect(await auto.save()).toBe(true);
    expect(alerts.at(-1)).toBeNull();
    // The failed tries did not use up a generation: the rotation continues from the last good write.
    expect((await store.list()).map((r) => r.gen).sort()).toEqual(['auto-0', 'auto-1']);
  });

  it('a full localStorage fails the same way', async () => {
    const store = new LocalSaveStore(memory(1_000));
    const { auto, alerts } = harness(store);
    expect(await auto.save()).toBe(false);
    expect(alerts).toEqual([SAVE_FAILED_ALERT]);
  });

  it('saves after 30 s of running time, on an era, a win or a bankruptcy, and when hidden; not on other events', async () => {
    const store = new IdbSaveStore(new IDBFactory());
    const { auto } = harness(store);
    expect(auto.running(AUTOSAVE_EVERY_MS - 1)).toBeNull();
    expect(await auto.running(1)).toBe(true);
    expect(auto.running(10_000)).toBeNull(); // the timer restarted
    expect(auto.event({ t: 'income' })).toBeNull();
    expect(auto.event({ t: 'server.failed' })).toBeNull();
    for (const t of ['era', 'won', 'bankrupt']) expect(await auto.event({ t })).toBe(true);
    expect(await auto.hidden()).toBe(true);
    expect((await store.list()).length).toBe(3); // 5 saves, 3 generations
  });

  it('on pagehide leaves a synchronous copy that loads if it is the newest', async () => {
    const store = new IdbSaveStore(new IDBFactory());
    const { g, auto, last } = harness(store);
    g.world.cash = 111;
    await auto.save();
    g.world.cash = 222;
    auto.pageHide(); // writes localStorage now; the IndexedDB write is only started
    const text = readLastChance(last, 'main');
    expect(text).not.toBeNull();
    const withCopy = await loadBest(store, 'main', text);
    expect(withCopy.ok && withCopy.gen).toBe('last-chance');
    expect(withCopy.ok && withCopy.game.world.cash).toBe(222);
    // A damaged copy is skipped, and the IndexedDB generation is used.
    const damaged = await loadBest(store, 'main', JSON.stringify({ ...JSON.parse(text ?? ''), savedAt: '9999', checksum: '00000000' }));
    expect(damaged.ok && damaged.game.world.cash).toBe(222); // pageHide also started the IndexedDB write, which has landed by now
    expect(damaged.ok && damaged.skipped.map((s) => [s.gen, s.failure.reason])).toEqual([['last-chance', 'checksum']]);
  });
});

describe('save files', () => {
  it('names the file from slot and day, and makes the name safe', () => {
    const env = envelope('main', 1);
    expect(exportName(env)).toBe('ServerFarmTycoon-main-1.sftsave');
    expect(exportName({ slot: 'my game: v2/final', summary: env.summary })).toBe('ServerFarmTycoon-my_game_v2_final-1.sftsave');
    expect(exportName({ slot: '///', summary: env.summary })).toBe('ServerFarmTycoon-_-1.sftsave');
  });

  it('imports what it exports, and refuses a huge or damaged file', () => {
    const env = envelope('main', 42);
    const file = exportFile(env);
    expect(file.mime).toBe('application/json');
    const r = importText(file.text);
    expect(r.ok && r.game.world.cash).toBe(42);
    expect(importText(file.text, MAX_IMPORT_BYTES + 1)).toEqual({ ok: false, reason: 'tooBig', bytes: MAX_IMPORT_BYTES + 1 });
    expect(importText(file.text.slice(0, 100))).toEqual({ ok: false, reason: 'corrupt' });
    const forged = { ...env, payload: { ...env.payload, world: { ...env.payload.world, cash: 1e9 } } };
    expect(importText(serialise(forged))).toEqual({ ok: false, reason: 'checksum' });
    expect(importText(serialise({ ...forged, checksum: checksumOf(JSON.stringify(forged.payload)) })).ok).toBe(true);
  });
});

describe('the first start after the rebuild', () => {
  const legacy = readFileSync('tests/persist/fixtures/v12.json', 'utf8');

  it('adopts the v1.0 save once, into slot main, and leaves the old key', async () => {
    const store = new IdbSaveStore(new IDBFactory());
    const storage = memory();
    storage.setItem('sft.save.v1', legacy);
    const info = { app: 'test', savedAt: stamp() };
    expect(await adoptLegacy(store, storage, info)).toBe('imported');
    expect(storage.getItem('sft.save.v1')).toBe(legacy);
    const r = await loadBest(store, 'main');
    expect(r.ok && r.gen).toBe('manual');
    expect(r.ok && r.envelope.name).toBe('Imported save');
    expect(await adoptLegacy(store, storage, info)).toBe('already');
    expect((await store.list()).length).toBe(1);
  });

  it('does nothing without a legacy save, and tries again after a bad one', async () => {
    const store = new IdbSaveStore(new IDBFactory());
    const storage = memory();
    const info = { app: 'test', savedAt: stamp() };
    expect(await adoptLegacy(store, storage, info)).toBe('none');
    storage.setItem('sft.save.v1', '{oops');
    expect(await adoptLegacy(store, storage, info)).toEqual({ ok: false, reason: 'corrupt' });
    expect(await store.list()).toEqual([]);
    storage.setItem('sft.save.v1', legacy);
    expect(await adoptLegacy(store, storage, info)).toBe('imported');
  });
});
