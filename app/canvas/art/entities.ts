// The machines in pixels (rebuild step 9.2, DESIGN §27.6, the V21 art pass): each entity's picture is a sprite drawn
// for the Windows 98 shader (./sprites.ts), blitted with the tile's top-left at the painter's origin and rising RISE
// pixels above it. What moves is drawn over it here: a rack's servers and their lights, a shelf's towers, fan
// blades, meters and battery bars, port lights. All in the icons' palette (app/icons/shade.ts).
import { BALANCE, type EntityKind, type ServerKind } from '../../../content/index';
import type { Entity, Server } from '../../../core/index';
import type { BatteryMode } from '../../../core/queries/energy';
import type { FlatKey } from '../../icons/shade';
import { hash2, LP, spriteOf, type Painter } from '../px';
import {
  BAY, BEACON, CELLS, CHILLER_GAUGE, CRAC_LCD, FAN, FAN_BIG, FANS4, FW_LIGHTS, PDU_METER, PORTS, RISE, SPRITES, TENANT_LIGHT, TOWERS, UPS_LCD, UPS_LIGHT,
  type SpriteKind,
} from './sprites';

export { RISE };

const FLICKER_MS = 140;
const BLINK_MS = 250;
const SLOW_BLINK_MS = 500;
const WORN_BLINK_MS = 600;
const FLICKER_DIM = 18; // percent of frames an online light dims (disk activity)
const PERCENT = 100;
const FAN_FRAMES = 3;
const LOW_CHARGE = 0.2;
const METER_STEPS = 6;

/** What a painter needs beyond the entity: the clock, the rack's tenant light, cooling load and the like. */
export interface Look {
  now: number;
  /** The tenant's light for racks and shelves, or null while idle. */
  tenant: FlatKey | null;
  /** 0–1: how hard a cooling unit works (its meter and cold air). */
  load: number;
  /** The fan's animation frame (0…FAN_FRAMES−1). */
  fan: number;
  /** A DDoS attack is leaking through and this rack faces the public (gigs or a live game): it flashes. */
  leak: boolean;
  /** A DDoS attack is on: firewalls work flat out. */
  attack: boolean;
  /** Battery Banks: how full, and charging, discharging or idle. */
  battery: { fill: number; mode: BatteryMode };
  /** Cables plugged into this node (a Network Switch lights a port each). */
  ports: number;
  /** Powered down (the sale cinematic) or a ghost being placed: no lights. */
  dark: boolean;
}

/** A server's light right now, or null when it is dark. */
export function ledOf(s: Server, now: number): FlatKey | null {
  switch (s.status) {
    case 'online': {
      // Worn servers alternate amber with their green (DESIGN §18.3).
      if (s.wear >= BALANCE.wear.failFrom && Math.floor(now / WORN_BLINK_MS + s.id) % 2) return 'y';
      return hash2(s.id, Math.floor(now / FLICKER_MS)) % PERCENT < FLICKER_DIM ? 'd' : 'e';
    }
    case 'restarting':
      return Math.floor(now / BLINK_MS) % 2 ? 'y' : 'o';
    case 'repairing':
      return Math.floor(now / SLOW_BLINK_MS) % 2 ? 'y' : 'o';
    case 'failed':
      return Math.floor(now / BLINK_MS) % 2 ? 'r' : 'm';
    case 'tripped':
      return null;
  }
}

const base = (p: Painter, kind: SpriteKind): void => p.blit(spriteOf(`sprite:${kind}`, SPRITES[kind]), 0, -RISE);

const SHADOW_DX = 3; // the light comes from the top left: a machine's shadow falls on the floor to its right and in front
const SHADOW_DY = 2;
const SHADOW_FROM = 10; // sprite rows above this rise in front of what stands behind: they cast nothing on the floor
const SHADOW_INK = 'rgba(0,0,0,0.28)';

/** The box a machine's lower part fills in its sprite: what casts its shadow. */
interface Footprint {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}
const prints = new Map<SpriteKind, Footprint>();

export function footprintOf(kind: SpriteKind): Footprint {
  const known = prints.get(kind);
  if (known) return known;
  const f: Footprint = { x0: LP, x1: -1, y0: SPRITES[kind].length, y1: -1 };
  SPRITES[kind].forEach((row, y) => {
    if (y < SHADOW_FROM) return;
    [...row].forEach((c, x) => {
      if (c === '.' || c === ',') return;
      f.x0 = Math.min(f.x0, x);
      f.x1 = Math.max(f.x1, x);
      f.y0 = Math.min(f.y0, y);
      f.y1 = Math.max(f.y1, y);
    });
  });
  prints.set(kind, f);
  return f;
}

/**
 * A machine's shadow on the floor: a band beside it and one in front, a few pixels deep, darkening whatever floor is
 * there (the entity layer draws every shadow before any machine, so none falls on a machine).
 */
export function paintShadow(p: Painter, e: Entity): void {
  const f = footprintOf(e.kind);
  if (f.x1 < f.x0) return;
  const top = f.y0 + SHADOW_DY - RISE;
  const foot = f.y1 + 1 - RISE;
  p.tint(f.x1 + 1, top, SHADOW_DX, foot + SHADOW_DY - top, SHADOW_INK);
  p.tint(f.x0 + SHADOW_DX, foot, f.x1 + 1 - f.x0 - SHADOW_DX, SHADOW_DY, SHADOW_INK);
}

const worn = (slots: readonly (Server | null)[]): boolean => slots.some((x) => x !== null && x.status !== 'failed' && x.wear >= BALANCE.wear.failFrom);

/** A small amber tag: "this needs a service" (DESIGN §18.3). */
function wornTag(p: Painter, x: number, y: number): void {
  p.rect(x, y, 3, 3, 'y');
  p.px(x + 1, y + 1, 'k');
}

// ---- Racks and shelves ----

/** A server's faceplate material by kind: basic steel, pro navy, blade black. */
const FACE: Record<ServerKind, string> = { tower: 'S', basic: 'S', pro: 'N', blade: 'K' };

/** One faceplate, BAY.w wide and `h` high, with vents for its kind; the light is drawn over it. */
function faceRows(kind: ServerKind, h: number): string[] {
  const m = FACE[kind];
  const rows: string[] = [];
  for (let y = 0; y < h; y++) {
    if (kind === 'blade' && h >= 2) rows.push(`${m}kgkgkg${m}`.slice(0, BAY.w));
    else if (h >= 3 && y === Math.floor(h / 2)) rows.push(`${m}${m}kkkk${m}${m}`);
    else rows.push(m.repeat(BAY.w));
  }
  return rows;
}

function rack(p: Painter, e: Entity, l: Look): void {
  const slots = e.slots ?? [];
  base(p, 'rack');
  const top = BAY.y - RISE;
  if (l.tenant) p.h(TENANT_LIGHT.x, TENANT_LIGHT.y - RISE, TENANT_LIGHT.w, l.tenant);
  const n = Math.max(1, slots.length);
  const u = Math.max(1, Math.floor(BAY.h / n));
  const gap = u >= 3 ? 1 : 0;
  slots.forEach((s, i) => {
    if (!s) return;
    const y = top + i * u;
    const h = u - gap;
    p.blit(spriteOf(`face:${s.kind}:${h}`, faceRows(s.kind, h)), BAY.x, y);
    if (s.status === 'tripped' || l.dark) p.tint(BAY.x, y, BAY.w, h, 'rgba(0,0,0,0.5)');
    if (s.status === 'failed' && !l.dark) p.tint(BAY.x, y, BAY.w, h, 'rgba(255,0,0,0.35)');
    const led = l.dark ? null : ledOf(s, l.now);
    if (led) p.rect(BAY.x + BAY.w - 2, y + Math.max(0, Math.floor((h - 1) / 2)), 1, h >= 3 ? 2 : 1, led);
  });
  if (worn(slots) && !l.dark) wornTag(p, 3, -RISE + 4);
  if (l.leak && Math.floor(l.now / BLINK_MS) % 2 === 0) p.tint(2, -RISE + 2, 12, 20, 'rgba(255,0,0,0.3)');
}

/** Tower cases come in a few colours, by the server's id. */
const CASES: readonly string[] = ['S', 'K', 'L', 'Q', 'G'];

/** A tower PC on the shelf: a drive slot, a vent, and room for its light (drawn per frame). */
function towerRows(m: string): string[] {
  const body = m.repeat(TOWERS.w);
  const inner = (c: string): string => `${m}${c.repeat(TOWERS.w - 2)}${m}`;
  return [body, inner('k'), body, inner('g'), ...new Array<string>(TOWERS.h - 4).fill(body)];
}

function shelf(p: Painter, e: Entity, l: Look): void {
  const slots = e.slots ?? [];
  base(p, 'shelf');
  slots.forEach((s, i) => {
    const x = TOWERS.xs[i];
    if (!s || x === undefined) return;
    const m = CASES[hash2(s.id, 1) % CASES.length] ?? 'S';
    p.blit(spriteOf(`tower:${m}`, towerRows(m)), x, TOWERS.y - RISE);
    if (s.status === 'tripped' || l.dark) p.tint(x, TOWERS.y - RISE, TOWERS.w, TOWERS.h, 'rgba(0,0,0,0.5)');
    const led = l.dark ? null : ledOf(s, l.now);
    if (led) p.px(x + TOWERS.w - 2, TOWERS.y - RISE + TOWERS.h - 3, led);
  });
  if (l.tenant && slots.some((s) => s !== null)) p.h(2, LP - 3, LP - 4, l.tenant);
  if (worn(slots) && !l.dark) wornTag(p, 2, -RISE + 5);
}

// ---- Cooling ----

/** A fan's blades in one of three frames: a plus, an ×, and between. */
function blades(p: Painter, cx: number, cy: number, r: number, frame: number, col: FlatKey): void {
  for (let i = 1; i <= r; i++) {
    if (frame === 0) {
      p.px(cx + i, cy, col);
      p.px(cx - i, cy, col);
      p.px(cx, cy + i, col);
      p.px(cx, cy - i, col);
    } else if (frame === 1) {
      p.px(cx + i, cy + i, col);
      p.px(cx - i, cy - i, col);
      p.px(cx + i, cy - i, col);
      p.px(cx - i, cy + i, col);
    } else {
      const j = Math.ceil(i / 2);
      p.px(cx + i, cy + j, col);
      p.px(cx - i, cy - j, col);
      p.px(cx - j, cy + i, col);
      p.px(cx + j, cy - i, col);
    }
  }
  p.px(cx, cy, 'w');
}

/** A meter's bar: `w` pixels, lit up to `share` (0–1). */
function meter(p: Painter, x: number, y: number, w: number, share: number, on: FlatKey): void {
  const lit = Math.max(1, Math.round(w * Math.max(0, Math.min(1, share))));
  p.h(x, y, lit, on);
}

function boxFan(p: Painter, _e: Entity, l: Look): void {
  base(p, 'boxFan');
  blades(p, FAN.x, FAN.y - RISE, FAN.r, l.fan, l.dark ? 'g' : 's');
}

function fanWall(p: Painter, _e: Entity, l: Look): void {
  base(p, 'fanWall');
  FANS4.forEach((f, i) => blades(p, f.x, f.y - RISE, 2, (l.fan + i) % FAN_FRAMES, l.dark ? 'g' : 's'));
}

function crac(p: Painter, _e: Entity, l: Look): void {
  base(p, 'crac');
  if (!l.dark) meter(p, CRAC_LCD.x, CRAC_LCD.y - RISE + 1, CRAC_LCD.w, l.load, 'c');
  // Cold air leaves the unit's foot while it works.
  if (!l.dark && l.load > 0) for (let i = 0; i < 3; i++) p.px(3 + ((Math.floor(l.now / FLICKER_MS) + i * 4) % 10), LP - 1, 'c');
}

function chiller(p: Painter, _e: Entity, l: Look): void {
  base(p, 'chiller');
  blades(p, FAN_BIG.x, FAN_BIG.y - RISE, FAN_BIG.r, l.fan, l.dark ? 'g' : 'l');
  if (!l.dark) meter(p, CHILLER_GAUGE.x, CHILLER_GAUGE.y - RISE, CHILLER_GAUGE.w, l.load, 'c');
}

// ---- Power ----

function pdu(p: Painter, e: Entity, l: Look): void {
  base(p, 'pdu');
  if (!l.dark) meter(p, PDU_METER.x, PDU_METER.y - RISE, PDU_METER.w, (1 + (hash2(e.id, Math.floor(l.now / SLOW_BLINK_MS)) % (METER_STEPS - 1))) / METER_STEPS, 'y');
}

function ups(p: Painter, _e: Entity, l: Look): void {
  base(p, 'ups');
  if (!l.dark) meter(p, UPS_LCD.x, UPS_LCD.y - RISE, UPS_LCD.w, 1, 'e');
  p.px(UPS_LIGHT.x, UPS_LIGHT.y - RISE, l.dark ? 'g' : 'e');
}

function battery(p: Painter, _e: Entity, l: Look): void {
  base(p, 'battery');
  const fill = Math.max(0, Math.min(1, l.battery.fill));
  const h = Math.round(CELLS.h * fill);
  if (h > 0 && !l.dark) for (const x of CELLS.xs) p.rect(x, CELLS.y - RISE + CELLS.h - h, CELLS.w, h, fill < LOW_CHARGE ? 'r' : 'e');
  if (!l.dark && l.battery.mode !== 'idle' && Math.floor(l.now / SLOW_BLINK_MS) % 2 === 0) p.px(13, (l.battery.mode === 'charging' ? 9 : 19) - RISE, l.battery.mode === 'charging' ? 'y' : 'r');
}

function substation(p: Painter, _e: Entity, l: Look): void {
  base(p, 'substation');
  if (!l.dark) p.px(BEACON.x, BEACON.y - RISE, Math.floor(l.now / SLOW_BLINK_MS) % 2 ? 'r' : 'm');
}

// ---- Network ----

function netSwitch(p: Painter, e: Entity, l: Look): void {
  base(p, 'netSwitch');
  for (let i = 0; i < PORTS.n; i++) {
    const x = PORTS.x + i * PORTS.step;
    if (!l.dark && i < l.ports) p.px(x, PORTS.y + 1 - RISE, hash2(e.id + i, Math.floor(l.now / FLICKER_MS)) % 3 ? 'e' : 'd');
  }
}

function firewall(p: Painter, e: Entity, l: Look): void {
  base(p, 'firewall');
  const fast = l.attack ? FLICKER_MS / 2 : SLOW_BLINK_MS;
  for (let i = 0; i < FW_LIGHTS.n; i++) {
    const on = !l.dark && hash2(e.id + i, Math.floor(l.now / fast)) % 2 === 0;
    if (on) p.px(FW_LIGHTS.x + i * FW_LIGHTS.step, FW_LIGHTS.y - RISE, l.attack ? 'y' : 'e');
  }
}

const PAINTERS: Record<EntityKind, (p: Painter, e: Entity, l: Look) => void> = {
  rack,
  shelf,
  boxFan,
  fanWall,
  crac,
  chiller,
  pdu,
  ups,
  battery,
  substation,
  netSwitch,
  firewall,
};

/** Paints an entity with its tile's top-left at the painter's origin. */
export function paintEntity(p: Painter, e: Entity, l: Look): void {
  PAINTERS[e.kind](p, e, l);
}
