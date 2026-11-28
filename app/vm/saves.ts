// The Saves screen's view-model (rebuild step 8.9, docs/ARCHITECTURE.md §2.5): every slot with its generations,
// newest first, which one is being played, and what each row says. Pure: the list and the clock come in; the
// shell (app/ui/saves.ts) does the reading and writing. New in the rebuild: the legacy had one save and no list.
import { eraDef } from '../../core/index';
import type { OpenFailure } from '../persist/envelope';
import type { Skipped } from '../persist/load';
import type { Generation, SaveRef } from '../persist/store';
import { formatMoney } from '../text/format';

const MS_PER_MIN = 60_000;
const MIN_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const BYTES_PER_KB = 1024;

/** How long ago an ISO time was, in ms: the shell's clock (view-models never read the clock themselves). */
export type AgeOf = (iso: string) => number;

/** "just now", "5 min ago", "3 h ago", "2 days ago". */
export function ago(ms: number): string {
  const min = Math.floor(ms / MS_PER_MIN);
  if (!Number.isFinite(min) || min < 1) return 'just now';
  if (min < MIN_PER_HOUR) return `${min} min ago`;
  const h = Math.floor(min / MIN_PER_HOUR);
  if (h < HOURS_PER_DAY) return `${h} h ago`;
  const d = Math.floor(h / HOURS_PER_DAY);
  return `${d} day${d > 1 ? 's' : ''} ago`;
}

const GEN_LABEL: Record<Generation, string> = { 'auto-0': 'Autosave', 'auto-1': 'Autosave', 'auto-2': 'Autosave', manual: 'Saved by you' };

export interface SaveRowVM {
  slot: string;
  gen: Generation;
  label: string;
  when: string;
  /** "Era 2 · Garage · Day 14 · $3,400 · Emberfall Online" */
  summary: string;
  size: string;
}

export interface SlotVM {
  slot: string;
  name: string;
  current: boolean;
  rows: SaveRowVM[];
  /** The two-step delete; the current slot is deleted from the menu (Delete save) instead. */
  remove: { key: string; armed: boolean } | null;
}

export interface SavesVM {
  /** null while the list is still being read. */
  slots: SlotVM[] | null;
}

export const deleteKey = (slot: string): string => `delete-slot:${slot}`;

/** `refs` newest first (SaveStore.list); slots are ordered by their newest save, the current one first. */
export function savesVM(refs: readonly SaveRef[] | null, current: string, ageOf: AgeOf, confirm: string | null): SavesVM {
  if (refs === null) return { slots: null };
  const bySlot = new Map<string, SaveRef[]>();
  for (const r of refs) bySlot.set(r.slot, [...(bySlot.get(r.slot) ?? []), r]);
  const slots = [...bySlot.entries()].map(([slot, rows]): SlotVM => ({
    slot,
    name: rows[0]?.name ?? slot,
    current: slot === current,
    rows: rows.map((r) => ({
      slot,
      gen: r.gen,
      label: GEN_LABEL[r.gen],
      when: ago(ageOf(r.savedAt)),
      summary: [`Era ${r.summary.era} · ${eraDef(r.summary.era).name}`, `Day ${r.summary.day}`, formatMoney(r.summary.cash), ...(r.summary.flagship ? [r.summary.flagship] : [])].join(' · '),
      size: `${Math.max(1, Math.round(r.bytes / BYTES_PER_KB))} KB`,
    })),
    remove: slot === current ? null : { key: deleteKey(slot), armed: confirm === deleteKey(slot) },
  }));
  slots.sort((a, b) => (a.current === b.current ? 0 : a.current ? -1 : 1));
  return { slots };
}

/** Why a save would not open, in the player's words. */
export function failureText(f: OpenFailure | { ok: false; reason: 'tooBig'; bytes: number }): string {
  switch (f.reason) {
    case 'corrupt':
      return 'the file is damaged';
    case 'format':
      return 'it is not a Server Farm Tycoon save';
    case 'schema':
      return 'it was made by a newer version of the game';
    case 'checksum':
      return 'its contents do not match its checksum';
    case 'invalid':
      return `${f.path}: ${f.problem}`;
    case 'tooBig':
      return `it is too big (${Math.round(f.bytes / BYTES_PER_KB / BYTES_PER_KB)} MB)`;
  }
}

/** The unopenable-save screen's lines: which save, when, and why. */
export function skippedLines(skipped: readonly Skipped[]): string[] {
  return skipped.map((s) => `${s.gen === 'last-chance' ? 'Last copy' : GEN_LABEL[s.gen]}${s.savedAt ? ` (${s.savedAt.slice(0, 16).replace('T', ' ')})` : ''}: ${failureText(s.failure)}`);
}
