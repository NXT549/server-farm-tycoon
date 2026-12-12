// The save envelope (rebuild step 6.1, docs/ARCHITECTURE.md §2.5): a versioned, checksummed wrapper
// around `{ profile, world }`. seal() builds one from a game; open() reads one back through every
// check, in this order: parse → format → schema → checksum → migrate → reconcile. A generation that
// fails is reported with its reason and never repaired in place.
import { BALANCE, type EraId } from '../../content/index';
import { anchorOf } from '../../core/queries/contracts';
import type { Game } from '../../core/index';
import { FIRST_SCHEMA, migrate, MIGRATIONS, SCHEMA, type Migration } from './migrate';
import { reconcileGame } from './validate';

export { SCHEMA };
export const FORMAT = 'sft-save';

export interface SaveSummary {
  era: EraId;
  day: number;
  cash: number;
  /**
   * Your friend's MMO, the anchor client, while you host it; else null. The key is schema 13's, when it was the
   * company's flagship game: an older envelope's summary still reads the same.
   */
  flagship: string | null;
}

export interface SavePayload {
  profile: Game['profile'];
  world: Game['world'];
}

export interface SaveEnvelope {
  format: typeof FORMAT;
  schema: number;
  /** package.json version of the build that wrote it. */
  app: string;
  /** ISO time; set by the shell, never read by the game. */
  savedAt: string;
  slot: string;
  name: string;
  /** For the slot list, readable without parsing the payload. */
  summary: SaveSummary;
  /** FNV-1a 32 of JSON.stringify(payload). */
  checksum: string;
  payload: SavePayload;
}

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;
const HEX = 16;
const HASH_CHARS = 8;

/** FNV-1a 32 of the text, as 8 hex characters. */
export function checksumOf(text: string): string {
  let h = FNV_OFFSET;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME);
  }
  return (h >>> 0).toString(HEX).padStart(HASH_CHARS, '0');
}

export function summaryOf(g: Game): SaveSummary {
  const flagship = anchorOf(g.world)?.client ?? null;
  return { era: g.world.era, day: Math.floor(g.world.tick / BALANCE.time.ticksPerDay) + 1, cash: g.world.cash, flagship };
}

export interface SealInfo {
  slot: string;
  name: string;
  app: string;
  savedAt: string;
}

/** Wraps a game. The payload is a deep copy, so the envelope doesn't change as the game goes on. */
export function seal(g: Game, info: SealInfo): SaveEnvelope {
  const payload: SavePayload = structuredClone({ profile: g.profile, world: g.world });
  return { format: FORMAT, schema: SCHEMA, app: info.app, savedAt: info.savedAt, slot: info.slot, name: info.name, summary: summaryOf(g), checksum: checksumOf(JSON.stringify(payload)), payload };
}

export const serialise = (e: SaveEnvelope): string => JSON.stringify(e);

export type OpenFailure =
  /** Not JSON, or not an object. */
  | { ok: false; reason: 'corrupt' }
  /** JSON, but not one of ours. */
  | { ok: false; reason: 'format' }
  /** Written by a newer build (schema above ours), or a schema that never existed. */
  | { ok: false; reason: 'schema'; schema: unknown }
  | { ok: false; reason: 'checksum' }
  /** Checksum fine, contents wrong: where and what. */
  | { ok: false; reason: 'invalid'; path: string; problem: string };

export type OpenResult = { ok: true; envelope: SaveEnvelope; game: Game; fixes: string[] } | OpenFailure;

/** Reads an envelope from its text. `migrations` is for tests; the game uses the real table. */
export function open(text: string, migrations: Record<number, Migration> = MIGRATIONS, current: number = SCHEMA): OpenResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ok: false, reason: 'corrupt' };
  const e = data as Partial<SaveEnvelope>;
  if (e.format !== FORMAT) return { ok: false, reason: 'format' };
  if (typeof e.schema !== 'number' || !Number.isInteger(e.schema) || e.schema < FIRST_SCHEMA || e.schema > current) return { ok: false, reason: 'schema', schema: e.schema };
  if (typeof e.checksum !== 'string' || typeof e.payload !== 'object' || e.payload === null) return { ok: false, reason: 'corrupt' };
  if (checksumOf(JSON.stringify(e.payload)) !== e.checksum) return { ok: false, reason: 'checksum' };
  let payload: unknown;
  try {
    payload = migrate(e.payload, e.schema, current, migrations);
  } catch (err) {
    return { ok: false, reason: 'invalid', path: '(migration)', problem: err instanceof Error ? err.message : String(err) };
  }
  const r = reconcileGame(payload);
  if (!r.ok) return { ok: false, reason: 'invalid', path: r.path, problem: r.problem };
  const envelope = e as SaveEnvelope;
  return { ok: true, envelope: { ...envelope, schema: current }, game: r.value, fixes: r.fixes };
}
