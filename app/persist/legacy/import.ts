// Opens a legacy save (rebuild step 6.2): the old JSON → the v1–v12 chain → fromLegacy (a schema-16 payload) → the
// envelope's migrations from 16 (V22 retired the studio there) → reconcile.
// What comes out is a Game that went through the same checks as any envelope payload. The shell
// (step 6.3) reads `localStorage['sft.save.v1']` once, imports it to slot `main` and leaves the key in place.
import type { Game } from '../../../core/index';
import { seal } from '../envelope';
import { migrate } from '../migrate';
import type { SaveStore } from '../store';
import type { StorageLike } from '../store-local';
import { reconcileGame } from '../validate';
import { fromLegacy } from './adapter';
import { LEGACY_SAVE_KEY, loadLegacy } from './v1-v12';

const MAIN_SLOT = 'main';
/** fromLegacy writes what the schema-16 build saved (M96, before V22). */
const FROM_SCHEMA = 16;
const ADOPTED_KEY = 'legacyAdopted';

export type ImportResult =
  | { ok: true; game: Game; fixes: string[] }
  | { ok: false; reason: 'missing' | 'version' | 'corrupt' }
  | { ok: false; reason: 'invalid'; path: string; problem: string };

export function importLegacy(json: string | null): ImportResult {
  const loaded = loadLegacy(json);
  if (!loaded.ok) return loaded;
  const r = reconcileGame(migrate(fromLegacy(loaded.state), FROM_SCHEMA));
  return r.ok ? { ok: true, game: r.value, fixes: r.fixes } : { ok: false, reason: 'invalid', path: r.path, problem: r.problem };
}

export type AdoptOutcome = 'none' | 'already' | 'imported' | ImportFailure;
export type ImportFailure = Exclude<ImportResult, { ok: true }>;

/**
 * The first start after the rebuild: the v1.0 save in localStorage becomes slot `main` (a manual
 * generation), once. The old key is left in place, so the legacy build still opens it and nothing is
 * lost if this import is wrong. A save that fails to import is reported and tried again next start.
 */
export async function adoptLegacy(store: SaveStore, storage: StorageLike, info: { app: string; savedAt: string }): Promise<AdoptOutcome> {
  if ((await store.kvGet(ADOPTED_KEY)) === true) return 'already';
  const text = storage.getItem(LEGACY_SAVE_KEY);
  if (text === null) return 'none';
  const r = importLegacy(text);
  if (!r.ok) return r;
  await store.save(MAIN_SLOT, seal(r.game, { slot: MAIN_SLOT, name: 'Imported save', app: info.app, savedAt: info.savedAt }), 'manual');
  await store.kvSet(ADOPTED_KEY, true);
  return 'imported';
}
