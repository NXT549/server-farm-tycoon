// The entity layer (rebuild step 9.2, DESIGN §27.6): every machine in the room, drawn row by row so nearer ones
// cover the tops of farther ones, racks and shelves lit by their tenant (app/vm/tenant.ts, V17 A1). Fans turn at
// a speed that follows how hot it is around them; the speed eases so a change never makes a fan jump. That fan
// state is the only thing kept between frames, and it is presentation: it never reaches the game.
import { BALANCE } from '../../../content/index';
import { derive, type Entity, type Game } from '../../../core/index';
import { ambientOf } from '../../../core/derived/mods';
import { ddosLeak } from '../../../core/queries/ddos';
import { batteryCapacity, batteryMode } from '../../../core/queries/energy';
import { tenantOf, type Tenant } from '../../vm/tenant';
import { paintEntity, paintShadow, type Look as ArtLook } from '../art/entities';
import type { Look } from '../art/room';
import type { FlatKey } from '../../icons/shade';
import { LP, type Painter } from '../px';

export interface EntityArtCtx {
  now: number;
  dtMs: number;
  look: Look;
}

const MS_PER_SECOND = 1000; // unit conversion, not a tunable
const FAN_FRAMES = 3;
const FAN_IDLE = 2; // frames a second with nothing to cool
const FAN_FULL = 14; // frames a second at the critical temperature
const EASE_PER_SECOND = 2; // how fast a fan's speed follows its target

/** A tenant's light on its rack: gigs aqua, a game in development yellow, a live game lime, the founding MMO fuchsia. */
export function tenantColour(t: Tenant): FlatKey | null {
  if (t.kind === 'idle') return null;
  if (t.flagship) return 'f';
  return t.kind === 'gigs' ? 'c' : t.kind === 'dev' ? 'y' : 'e';
}

/** Racks the public reaches (gigs and live games) flash while a DDoS attack leaks through (DESIGN §21). */
const exposed = (t: Tenant): boolean => t.kind === 'gigs' || t.kind === 'live';

/** Fan phase and eased load per entity id: presentation only. */
const fans = new Map<number, { phase: number; load: number }>();

/** How hard a cooling unit works: the hottest tile it reaches, from the air outside (0) to critical (1). */
function loadOf(g: Game, e: Entity): number {
  const w = g.world;
  const r = BALANCE.entities[e.kind].radius;
  const amb = ambientOf(w);
  let hottest = amb;
  for (let y = Math.max(0, e.y - r); y <= Math.min(w.room.rows - 1, e.y + r); y++) {
    for (let x = Math.max(0, e.x - r); x <= Math.min(w.room.cols - 1, e.x + r); x++) hottest = Math.max(hottest, w.room.temps[y * w.room.cols + x] ?? amb);
  }
  return Math.min(1, Math.max(0, (hottest - amb) / (BALANCE.heat.crit - amb)));
}

function spin(e: Entity, target: number, dtMs: number): { frame: number; load: number } {
  const f = fans.get(e.id) ?? { phase: (e.id * 7) % FAN_FRAMES, load: target };
  const dt = Math.min(dtMs, BALANCE.ui.maxFrameMs) / MS_PER_SECOND;
  f.load += (target - f.load) * Math.min(1, dt * EASE_PER_SECOND);
  f.phase = (f.phase + dt * (FAN_IDLE + (FAN_FULL - FAN_IDLE) * f.load)) % FAN_FRAMES;
  fans.set(e.id, f);
  return { frame: Math.floor(f.phase), load: f.load };
}

/** Draw order: by row, then column, so a tall sprite covers what stands behind it. */
export function inDrawOrder(list: readonly Entity[]): Entity[] {
  return [...list].sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id);
}

export function drawEntities(p: Painter, g: Game, a: EntityArtCtx, dark: (id: number) => boolean = () => false): void {
  const w = g.world;
  const leak = w.ddos.active !== null && ddosLeak(g, derive(g).mods) > 0;
  const cap = batteryCapacity(g);
  const battery = { fill: cap > 0 ? w.energy.stored / cap : 0, mode: batteryMode(w) };
  const ports = new Map<number, number>();
  for (const c of Object.values(w.cables)) {
    ports.set(c.a, (ports.get(c.a) ?? 0) + 1);
    ports.set(c.b, (ports.get(c.b) ?? 0) + 1);
  }
  const seen = new Set<number>();
  const order = inDrawOrder(Object.values(w.entities));
  for (const e of order) {
    p.at(e.x * LP, e.y * LP);
    paintShadow(p, e);
  }
  for (const e of order) {
    seen.add(e.id);
    const cooling = BALANCE.entities[e.kind].cooling > 0;
    const off = dark(e.id);
    const fan = cooling ? spin(e, off ? 0 : loadOf(g, e), a.dtMs) : { frame: 0, load: 0 };
    const t = e.slots ? tenantOf(g, e) : null;
    const look: ArtLook = {
      now: a.now,
      tenant: t ? tenantColour(t) : null,
      load: fan.load,
      fan: off ? 0 : fan.frame,
      leak: leak && t !== null && exposed(t),
      attack: w.ddos.active !== null,
      battery,
      ports: ports.get(e.id) ?? 0,
      dark: off,
    };
    p.at(e.x * LP, e.y * LP);
    paintEntity(p, e, look);
  }
  p.at(0, 0);
  // Forget the fans of sold or removed units.
  for (const id of fans.keys()) if (!seen.has(id)) fans.delete(id);
}

/** A ghost of the thing being placed (a rack shows empty slots), for the overlay layer. */
export function ghostOf(kind: Entity['kind'], x: number, y: number): Entity {
  const slots = BALANCE.entities[kind].slots;
  return slots > 0 ? { id: -1, kind, x, y, slots: new Array<null>(slots).fill(null) } : { id: -1, kind, x, y };
}

/** The still look a ghost (or a thumbnail) is drawn with: no lights, no motion. */
export const STILL: ArtLook = { now: 0, tenant: null, load: 0, fan: 0, leak: false, attack: false, battery: { fill: 0, mode: 'idle' }, ports: 0, dark: true };
