// Export and import of save files (rebuild step 6.3, docs/ARCHITECTURE.md §2.5): the envelope as JSON in
// a `.sftsave` file. Import goes size cap → parse → checksum → migrate → reconcile (envelope.open does
// the last four) and lands in a new slot; the caller picks its name.
import { open, serialise, type OpenResult, type SaveEnvelope } from './envelope';

export const EXTENSION = '.sftsave';
/** A late-game save is a few hundred KB; this leaves room and still stops a wrong file early. */
export const MAX_IMPORT_BYTES = 16 * 1024 * 1024;

/** `ServerFarmTycoon-<slot>-<day>.sftsave`, with anything a file system dislikes turned into `_`. */
export function exportName(env: Pick<SaveEnvelope, 'slot' | 'summary'>): string {
  const slot = env.slot.replace(/[^A-Za-z0-9._-]+/g, '_') || 'save';
  return `ServerFarmTycoon-${slot}-${env.summary.day}${EXTENSION}`;
}

export interface Export {
  name: string;
  text: string;
  mime: 'application/json';
}

export function exportFile(env: SaveEnvelope): Export {
  return { name: exportName(env), text: serialise(env), mime: 'application/json' };
}

export type ImportOutcome = OpenResult | { ok: false; reason: 'tooBig'; bytes: number };

/** `bytes` is the file's size as the file picker reports it, checked before the text is read. */
export function importText(text: string, bytes: number = text.length): ImportOutcome {
  if (bytes > MAX_IMPORT_BYTES) return { ok: false, reason: 'tooBig', bytes };
  return open(text);
}

/** Hands the browser a file to save. The only DOM in this file; the shell calls it from a click. */
export function download(file: Export): void {
  const url = URL.createObjectURL(new Blob([file.text], { type: file.mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
