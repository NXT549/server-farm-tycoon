// The only way the World's revision counters move. Every op that changes what Derived is built from
// calls the matching function (see core/derived/index.ts for what each counter covers).
import type { World } from '../types/index';

/** Entities added, removed or moved; servers added or removed; the room resized. */
export function touchLayout(w: World): void {
  w.rev.layout += 1;
}

/** Cables or nodes added or removed; a rack's task changed. */
export function touchTopology(w: World): void {
  w.rev.topology += 1;
}

/** Era, upgrades, perks, the Course, the location or debug "unlock all" changed. */
export function touchMods(w: World): void {
  w.rev.mods += 1;
}
