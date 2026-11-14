// A deep copy of plain JSON data (the World and the Profile hold nothing else). Written out rather
// than taken from the host so core/ depends on no DOM or Node function at all.
export function clone<T>(value: T): T {
  if (Array.isArray(value)) return value.map((item: unknown) => clone(item)) as T;
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = clone(item);
    return out as T;
  }
  return value;
}
