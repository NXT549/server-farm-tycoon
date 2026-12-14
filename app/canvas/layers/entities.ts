// The entity layer (rebuild step 9.2; vector since M119, DESIGN §30.5): every machine in the room, its body an image
// (art/entities.ts bodyOf) and its moving parts one batch for the whole room, racks and shelves lit by their tenant
// (app/vm/tenant.ts, V17 A1). Fans turn at a speed that follows how hot it is around them, eased so a change never
// makes a fan jump. That fan state is the only thing kept between frames, and it is presentation: it never reaches
// the game. The lights' glows are returned for the renderer to draw after the night falls.
import { BALANCE } from '../../../content/index';
import { derive, type Entity, type Game } from '../../../core/index';
import { ambientOf } from '../../../core/derived/mods';
import { ddosLeak } from '../../../core/queries/ddos';
import { batteryCapacity, batteryMode } from '../../../core/queries/energy';
import { tenants, type Tenant } from '../../vm/tenant';
import { blit, bodyOf, Ink, paintEntity, topOf, type Light, type Look as ArtLook } from '../art/entities';
import { T, type Frame } from '../frame';

const MS_PER_SECOND = 1000; // unit conversion, not a tunable
const TAU = Math.PI * 2;
const FAN_IDLE = 0.35; // turns a second with nothing to cool
const FAN_FULL = 2.6; // turns a second at the critical temperature
const EASE_PER_SECOND = 2; // how fast a fan's speed follows its target

/** A tenant's light on its rack (V22): your friend's MMO pink, other clients cyan, spare servers green, idle dark. */
export const TENANT_LIGHT = { anchor: '#f472b6', clients: '#22d3ee', spare: '#3fb950' } as const;

export function tenantColour(t: Tenant): string | null {
  if (t.kind === 'idle') return null;
  if (t.anchor) return TENANT_LIGHT.anchor;
  return t.kind === 'clients' ? TENANT_LIGHT.clients : TENANT_LIGHT.spare;
}

/** Racks the public reaches (those hosting clients) flash while a DDoS attack leaks through (DESIGN §21). */
const exposed = (t: Tenant): boolean => t.kind === 'clients';

/** Fan angle and eased load per entity id: presentation only. */
const fans = new Map<number, { angle: number; load: number }>();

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

function spin(e: Entity, target: number, dtMs: number): { angle: number; load: number } {
  const f = fans.get(e.id) ?? { angle: (e.id * 1.7) % TAU, load: target };
  const dt = Math.min(dtMs, BALANCE.ui.maxFrameMs) / MS_PER_SECOND;
  f.load += (target - f.load) * Math.min(1, dt * EASE_PER_SECOND);
  f.angle = (f.angle + dt * TAU * (FAN_IDLE + (FAN_FULL - FAN_IDLE) * f.load)) % TAU;
  fans.set(e.id, f);
  return f;
}

/** Draw order: by row, then column, so each machine's shadow falls on the floor before its neighbour covers it. */
export function inDrawOrder(list: readonly Entity[]): Entity[] {
  return [...list].sort((a, b) => a.y - b.y || a.x - b.x || a.id - b.id);
}

/** Is any part of the tile at (x, y), with its shadow, on screen? */
function onScreen(f: Frame, x: number, y: number): boolean {
  const v = f.view;
  return x * T + T + T / 4 >= v.x && x * T - T / 4 <= v.x + v.w && y * T + T + T / 4 >= v.y && y * T - T / 4 <= v.y + v.h;
}

/**
 * Draws every machine and returns their lights. `dark` powers one down (the sale cinematic); `dtMs` moves the fans.
 * The frame's world transform must be set.
 */
export function drawEntities(f: Frame, g: Game, now: number, dtMs: number, dark: (id: number) => boolean = () => false): Light[] {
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
  const tenantOf = tenants(g);
  const order = inDrawOrder(Object.values(w.entities));
  const ink = new Ink();
  const tops: Entity[] = [];
  for (const e of order) {
    seen.add(e.id);
    const cooling = BALANCE.entities[e.kind].cooling > 0;
    const off = dark(e.id);
    // Fans keep turning off screen, so they don't jump when they come back into view.
    const fan = cooling ? spin(e, off ? 0 : loadOf(g, e), dtMs) : { angle: 0, load: 0 };
    if (!onScreen(f, e.x, e.y)) continue;
    blit(f, bodyOf(e.kind, f.q), e.x * T, e.y * T);
    const t = e.slots ? tenantOf(e) : null;
    const look: ArtLook = {
      now,
      tenant: t ? tenantColour(t) : null,
      load: fan.load,
      fan: fan.angle,
      leak: leak && t !== null && exposed(t),
      attack: w.ddos.active !== null,
      battery,
      ports: ports.get(e.id) ?? 0,
      dark: off,
    };
    paintEntity(ink, e, look, e.x * T, e.y * T);
    if (cooling) tops.push(e);
  }
  ink.flush(f.c);
  for (const e of tops) {
    const top = topOf(e.kind, f.q);
    if (top) blit(f, top, e.x * T, e.y * T);
  }
  // Forget the fans of sold or removed units.
  for (const id of fans.keys()) if (!seen.has(id)) fans.delete(id);
  return ink.lights;
}

/** A ghost of the thing being placed (a rack shows empty slots), for the overlay layer. */
export function ghostOf(kind: Entity['kind'], x: number, y: number): Entity {
  const slots = BALANCE.entities[kind].slots;
  return slots > 0 ? { id: -1, kind, x, y, slots: new Array<null>(slots).fill(null) } : { id: -1, kind, x, y };
}

/** The still look a ghost is drawn with: no lights, no motion. */
export const STILL: ArtLook = { now: 0, tenant: null, load: 0, fan: 0, leak: false, attack: false, battery: { fill: 0, mode: 'idle' }, ports: 0, dark: true };

/** A machine as a ghost: its body, its parts at rest and its top, at the context's alpha. */
export function drawGhost(f: Frame, e: Entity): void {
  blit(f, bodyOf(e.kind, f.q), e.x * T, e.y * T);
  const ink = new Ink();
  paintEntity(ink, e, STILL, e.x * T, e.y * T);
  ink.flush(f.c);
  const top = topOf(e.kind, f.q);
  if (top) blit(f, top, e.x * T, e.y * T);
}
