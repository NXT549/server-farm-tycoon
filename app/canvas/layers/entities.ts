// The entity layer (rebuild step 9.2; vector since M119, DESIGN §30.5): every machine in the room, its body an image
// (art/entities.ts bodyOf) and its moving parts one batch for the whole room, racks and shelves lit by their tenant
// (app/vm/tenant.ts, V17 A1). Fans turn at a speed that follows how hot it is around them, eased so a change never
// makes a fan jump. That fan state is the only thing kept between frames, and it is presentation: it never reaches
// the game. The lights' glows are returned for the renderer to draw after the night falls.
import { BALANCE } from '../../../content/index';
import { derive, type Entity, type Game, type World } from '../../../core/index';
import { ambientOf } from '../../../core/derived/mods';
import { ddosLeak } from '../../../core/queries/ddos';
import { batteryCapacity, batteryMode } from '../../../core/queries/energy';
import { tenants, type Tenant } from '../../vm/tenant';
import { blit, bodyOf, Ink, PAD, paintEntity, paintFaces, topOf, type Light, type Look as ArtLook } from '../art/entities';
import { ctxOf, surface, T, type Frame, type Surface } from '../frame';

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

/**
 * The machines' bodies with their servers' faceplates, and the coolers' grilles, composed into one picture of the room
 * at the zoom's scale bucket (M120): one image to draw a frame instead of one a machine and a path for every server,
 * which in a full room was most of the frame. Remade when a machine or a server is placed, moved or removed (the
 * layout revision, and the servers' signature in case a change ever skips it), the world is replaced, or the bucket
 * changes. Zoomed far in the picture would be too big, so the machines are drawn one by one there, where few are on
 * screen anyway.
 */
const LAYER_MAX_PX = 4_000_000;
const LAYER_MAX_SIDE = 4096;

interface Composed {
  world: World;
  layout: number;
  servers: number;
  q: number;
  bodies: Surface;
  tops: Surface | null;
}
let composed: Composed | null = null;

const kindCodes = new Map<string, number>();
const kindCode = (kind: string): number => {
  let code = kindCodes.get(kind);
  if (code === undefined) {
    code = kindCodes.size + 1;
    kindCodes.set(kind, code);
  }
  return code;
};

/** A hash of every server and the slot it sits in: what the faceplates in the picture show. */
function serversSignature(order: readonly Entity[]): number {
  const FNV = 0x01000193;
  let h = 0x811c9dc5;
  for (const e of order) {
    if (!e.slots) continue;
    h = Math.imul(h ^ e.id, FNV);
    for (const s of e.slots) h = Math.imul(Math.imul(h ^ (s ? s.id : -1), FNV) ^ (s ? kindCode(s.kind) : 0), FNV);
  }
  return h;
}

function composedFor(f: Frame, g: Game, order: readonly Entity[]): Composed | null {
  const w = g.world;
  const q = f.q;
  const pw = Math.ceil((w.room.cols * T + 2 * PAD) * q);
  const ph = Math.ceil((w.room.rows * T + 2 * PAD) * q);
  if (pw * ph > LAYER_MAX_PX || pw > LAYER_MAX_SIDE || ph > LAYER_MAX_SIDE) return null;
  const servers = serversSignature(order);
  if (composed && composed.world === w && composed.layout === w.rev.layout && composed.servers === servers && composed.q === q) return composed;
  const bodies = surface(pw, ph);
  const bc = ctxOf(bodies);
  let tops: Surface | null = null;
  const size = (T + 2 * PAD) * q;
  const faces = new Ink(q, q);
  for (const e of order) {
    // A body's image has PAD round its tile; the picture's corner is the world's (-PAD, -PAD).
    bc.drawImage(bodyOf(e.kind, q), e.x * T * q, e.y * T * q, size, size);
    paintFaces(faces, e, e.x * T, e.y * T);
    const top = topOf(e.kind, q);
    if (top) {
      tops ??= surface(pw, ph);
      ctxOf(tops).drawImage(top, e.x * T * q, e.y * T * q, size, size);
    }
  }
  // The faceplates go over every body, as they did when each frame drew them.
  bc.setTransform(q, 0, 0, q, PAD * q, PAD * q);
  faces.flush(bc);
  composed = { world: w, layout: w.rev.layout, servers, q, bodies, tops };
  return composed;
}

/** Draws a composed picture in world pixels, its corner at (-PAD, -PAD). */
function drawComposed(f: Frame, img: Surface, q: number): void {
  f.c.drawImage(img, -PAD, -PAD, img.width / q, img.height / q);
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
  const layer = composedFor(f, g, order);
  if (layer) drawComposed(f, layer.bodies, layer.q);
  const ink = new Ink(f.q, f.k);
  const tops: Entity[] = [];
  for (const e of order) {
    seen.add(e.id);
    const cooling = BALANCE.entities[e.kind].cooling > 0;
    const off = dark(e.id);
    // Fans keep turning off screen, so they don't jump when they come back into view.
    const fan = cooling ? spin(e, off ? 0 : loadOf(g, e), dtMs) : { angle: 0, load: 0 };
    if (!onScreen(f, e.x, e.y)) continue;
    if (!layer) blit(f, bodyOf(e.kind, f.q), e.x * T, e.y * T);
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
      faces: !layer,
    };
    paintEntity(ink, e, look, e.x * T, e.y * T);
    if (cooling) tops.push(e);
  }
  ink.flush(f.c);
  if (layer) {
    if (layer.tops) drawComposed(f, layer.tops, layer.q);
  } else {
    for (const e of tops) {
      const top = topOf(e.kind, f.q);
      if (top) blit(f, top, e.x * T, e.y * T);
    }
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
export const STILL: ArtLook = { now: 0, tenant: null, load: 0, fan: 0, leak: false, attack: false, battery: { fill: 0, mode: 'idle' }, ports: 0, dark: true, faces: true };

/** A machine as a ghost: its body, its parts at rest and its top, at the context's alpha. */
export function drawGhost(f: Frame, e: Entity): void {
  blit(f, bodyOf(e.kind, f.q), e.x * T, e.y * T);
  const ink = new Ink(f.q, f.k);
  paintEntity(ink, e, STILL, e.x * T, e.y * T);
  ink.flush(f.c);
  const top = topOf(e.kind, f.q);
  if (top) blit(f, top, e.x * T, e.y * T);
}
