// Moving into the next era (decisions ER1, TE2, TE3, AU1): pays the act, grows the room to the era's
// size around what was built, grants its kit, every earlier era's tech and the Patents waiting for it,
// and in Autonomy switches every learned script on for good (V22). Shared by the era command and debug.
// Ported from src/sim/progression.ts (enterNextEra, resizeRoom).
import { BALANCE, SCRIPT_IDS, TECH_IDS, type EraId } from '../../content/index';
import { kitUpTo } from '../create';
import { ambientOf, eraDef } from '../derived/mods';
import { derive } from '../derived/index';
import { techDef } from '../queries/progression';
import { moveCost } from '../queries/progressionActs';
import type { Game } from '../types/index';
import { touchLayout, touchMods } from './_rev';

/** Grows the room to cols × rows; new floor starts at the location's ambient. Never shrinks. */
export function resizeRoom(g: Game, cols: number, rows: number): void {
  const room = g.world.room;
  if (cols === room.cols && rows === room.rows) return;
  const ambient = ambientOf(g.world);
  const temps = new Array<number>(cols * rows).fill(ambient);
  for (let y = 0; y < Math.min(rows, room.rows); y++) for (let x = 0; x < Math.min(cols, room.cols); x++) temps[y * cols + x] = room.temps[y * room.cols + x] ?? ambient;
  room.cols = cols;
  room.rows = rows;
  room.temps = temps;
  touchLayout(g.world);
}

/** Moves into the next era. The caller has checked the goals, the cash and that there is a next era. */
export function enterNextEra(g: Game): EraId {
  const w = g.world;
  const next = (w.era + 1) as EraId;
  const def = eraDef(next);
  w.cash -= moveCost(next, derive(g).mods);
  w.era = next;
  touchMods(w);
  resizeRoom(g, Math.max(w.room.cols, def.cols), Math.max(w.room.rows, def.rows));
  const tech = w.progress.tech;
  for (const id of kitUpTo(next)) if (!tech.includes(id)) tech.push(id);
  // Anything from an earlier era you never ran into, the new place teaches you: nothing locks you out.
  for (const id of TECH_IDS) if (techDef(id).era < next && !tech.includes(id)) tech.push(id);
  // Patents: what the last company learned for this era is ready the day you arrive.
  for (const id of w.progress.patents) if (techDef(id).era <= next && !tech.includes(id)) tech.push(id);
  // Handing over the keys: every learned script runs for good (DESIGN §28.3).
  if (next >= BALANCE.automation.alwaysOnEra) for (const id of SCRIPT_IDS) if (w.automation.scripts[id].level > 0) w.automation.scripts[id].on = true;
  return next;
}
