// Refreshes the stored power numbers after a command changed the room, without tripping anything
// (tripping only happens in the tick). Uses the current mods, not a tick's.
import { capacityOf, drawOf } from '../queries/power';
import type { Game } from '../types/index';

export function syncPower(g: Game): void {
  const p = g.world.power;
  p.draw = drawOf(g);
  p.capacity = capacityOf(g);
  p.overloaded = p.draw > p.capacity;
}
