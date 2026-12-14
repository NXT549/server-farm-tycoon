// The machines in vector (M119, DESIGN §30.5, decision LK2): each kind seen from above as a rounded cabinet, lit
// from the top, casting a soft shadow. What never moves (the cabinet, its panels and grilles) is drawn once per kind
// and zoom bucket into an image (bodyOf), so a room of machines costs one image each a frame. What moves is added to
// an Ink, a batch of paths by colour that the entity layer fills once for the whole room: the servers' status lights,
// meters, battery cells and port lights. A fan's rotor is an image too, turned to its angle (M120). The servers'
// faceplates and a shelf's towers change only when a server comes or goes, so the entity layer bakes them into its
// picture of the room with the bodies (paintFaces) and draws them here only when it has no picture. Each light also
// leaves a glow, drawn after the night falls so the lights are what you see at 3 a.m.
import { BALANCE, type EntityKind, type ServerKind } from '../../../content/index';
import type { Entity, Server } from '../../../core/index';
import type { BatteryMode } from '../../../core/queries/energy';
import { ctxOf, disc, freeze, rrect, surface, T, type Ctx2D, type Frame, type Sprite, type Surface } from '../frame';
import { hash2 } from '../noise';

const FLICKER_MS = 140;
const BLINK_MS = 250;
const SLOW_BLINK_MS = 500;
const WORN_BLINK_MS = 600;
const FLICKER_DIM = 18; // percent of frames an online light dims (disk activity)
const PERCENT = 100;
const LOW_CHARGE = 0.2;
const METER_STEPS = 6;
const TAU = Math.PI * 2;

/** The status lights (DESIGN §30.5): green running, amber worn or busy, red failed. */
export const LED = {
  on: '#3fb950',
  dim: '#2b7a3c',
  amber: '#f5a524',
  orange: '#ff7849',
  amberDim: '#b87514',
  red: '#f85149',
  redDim: '#8e1d18',
  cyan: '#22c3ee',
  gold: '#e3b341',
} as const;

/** What a painter needs beyond the entity: the clock, the rack's tenant light, cooling load and the like. */
export interface Look {
  now: number;
  /** The tenant's light for racks and shelves (a CSS colour), or null while idle. */
  tenant: string | null;
  /** 0–1: how hard a cooling unit works (its meter). */
  load: number;
  /** The fan's angle, in radians. */
  fan: number;
  /** A DDoS attack is leaking through and this rack faces the public (clients): it flashes. */
  leak: boolean;
  /** A DDoS attack is on: firewalls work flat out. */
  attack: boolean;
  /** Battery Banks: how full, and charging, discharging or idle. */
  battery: { fill: number; mode: BatteryMode };
  /** Cables plugged into this node (a Network Switch lights a port each). */
  ports: number;
  /** Powered down (the sale cinematic) or a ghost being placed: no lights. */
  dark: boolean;
  /** Draw the servers' faceplates and a shelf's towers (false when the entity layer has baked them, M120). */
  faces: boolean;
}

/** A server's light right now, or null when it is dark. */
export function ledOf(s: Server, now: number): string | null {
  switch (s.status) {
    case 'online': {
      // Worn servers alternate amber with their green (DESIGN §18.3).
      if (s.wear >= BALANCE.wear.failFrom && Math.floor(now / WORN_BLINK_MS + s.id) % 2) return LED.amber;
      return hash2(s.id, Math.floor(now / FLICKER_MS)) % PERCENT < FLICKER_DIM ? LED.dim : LED.on;
    }
    case 'restarting':
      return Math.floor(now / BLINK_MS) % 2 ? LED.amber : LED.orange;
    case 'repairing':
      return Math.floor(now / SLOW_BLINK_MS) % 2 ? LED.amber : LED.amberDim;
    case 'failed':
      return Math.floor(now / BLINK_MS) % 2 ? LED.red : LED.redDim;
    case 'tripped':
      return null;
  }
}

// ---- The batch ----

/** A light's glow, as the entity layer draws it after the night: where, what colour, and how far it reaches. */
export interface Light {
  x: number;
  y: number;
  colour: string;
  r: number;
}

/** An image drawn turned about its middle: a fan's rotor. */
interface Stamp {
  img: Sprite;
  x: number;
  y: number;
  size: number;
  angle: number;
}

/** A status light smaller than this (device pixels, radius) is a square dot: a circle that small is a square anyway. */
const SQUARE_LED_PX = 1.25;

/** Paths by colour for the whole room, filled once each, the rotors, and the lights that glow. */
export class Ink {
  private readonly fills = new Map<string, Path2D>();
  private readonly lines = new Map<string, { path: Path2D; colour: string; width: number }>();
  readonly lights: Light[] = [];
  readonly stamps: Stamp[] = [];

  constructor(
    /** The zoom's scale bucket, for the rotors' images. */
    readonly q = 1,
    /** Device pixels a world pixel, for the size of a status light. */
    readonly k = 1,
  ) {}

  fill(colour: string): Path2D {
    let p = this.fills.get(colour);
    if (!p) {
      p = new Path2D();
      this.fills.set(colour, p);
    }
    return p;
  }

  line(colour: string, width: number): Path2D {
    const key = `${colour}|${width}`;
    let l = this.lines.get(key);
    if (!l) {
      l = { path: new Path2D(), colour, width };
      this.lines.set(key, l);
    }
    return l.path;
  }

  /** A status light: a dot, and its glow later. */
  led(x: number, y: number, r: number, colour: string, glow = r * 4): void {
    if (r * this.k < SQUARE_LED_PX) this.fill(colour).rect(x - r, y - r, 2 * r, 2 * r);
    else disc(this.fill(colour), x, y, r);
    this.lights.push({ x, y, colour, r: glow });
  }

  /** Draws the rotors, then fills and strokes everything, in the order the colours were first used. */
  flush(c: Ctx2D): void {
    if (this.stamps.length) {
      const m = c.getTransform();
      for (const s of this.stamps) {
        c.translate(s.x, s.y);
        c.rotate(s.angle);
        c.drawImage(s.img, -s.size / 2, -s.size / 2, s.size, s.size);
        c.setTransform(m);
      }
    }
    for (const [colour, p] of this.fills) {
      c.fillStyle = colour;
      c.fill(p);
    }
    c.lineCap = 'round';
    for (const l of this.lines.values()) {
      c.strokeStyle = l.colour;
      c.lineWidth = l.width;
      c.stroke(l.path);
    }
    c.lineCap = 'butt';
  }
}

// ---- Bodies: drawn once per kind and zoom bucket ----

/** World pixels round a body's tile in its image: room for its shadow. */
export const PAD = 8;
const SHADOW = 'rgba(0,0,0,0.55)';
const SHADOW_BLUR = 5;
const SHADOW_DX = 1.5;
const SHADOW_DY = 3.5;

const METAL_TOP = '#33404f';
const METAL_BOTTOM = '#202a35';
const EDGE = '#45556a';
const HOLLOW = '#0a0f15';
const STEEL = '#566475';

/** A lit cabinet: a rounded box with a soft shadow under it, its face lighter at the top, a hairline edge. */
function cabinet(c: Ctx2D, q: number, x: number, y: number, w: number, h: number, r: number, top = METAL_TOP, bottom = METAL_BOTTOM): void {
  const g = c.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, top);
  g.addColorStop(1, bottom);
  c.save();
  c.shadowColor = SHADOW;
  c.shadowBlur = SHADOW_BLUR * q;
  c.shadowOffsetX = SHADOW_DX * q;
  c.shadowOffsetY = SHADOW_DY * q;
  c.fillStyle = g;
  c.beginPath();
  rrect(c, x, y, w, h, r);
  c.fill();
  c.restore();
  c.strokeStyle = EDGE;
  c.lineWidth = 1;
  c.beginPath();
  rrect(c, x + 0.5, y + 0.5, w - 1, h - 1, Math.max(0, r - 0.5));
  c.stroke();
  // The lit top edge.
  c.strokeStyle = 'rgba(255,255,255,0.10)';
  c.beginPath();
  c.moveTo(x + r, y + 1.5);
  c.lineTo(x + w - r, y + 1.5);
  c.stroke();
}

function hole(c: Ctx2D, x: number, y: number, w: number, h: number, r: number, colour = HOLLOW): void {
  c.fillStyle = colour;
  c.beginPath();
  rrect(c, x, y, w, h, r);
  c.fill();
}

function round(c: Ctx2D, x: number, y: number, r: number, colour: string): void {
  c.fillStyle = colour;
  c.beginPath();
  disc(c, x, y, r);
  c.fill();
}

function slats(c: Ctx2D, x0: number, x1: number, y0: number, y1: number, step: number, colour: string, width = 1.2): void {
  c.strokeStyle = colour;
  c.lineWidth = width;
  c.beginPath();
  for (let y = y0; y <= y1; y += step) {
    c.moveTo(x0, y);
    c.lineTo(x1, y);
  }
  c.stroke();
}

/** A lightning bolt, the power symbol, about `s` tall with its top at (x, y). */
function bolt(c: Ctx2D, x: number, y: number, s: number, colour: string): void {
  const k = s / 10;
  c.fillStyle = colour;
  c.beginPath();
  c.moveTo(x + 1.5 * k, y);
  c.lineTo(x - 3 * k, y + 5.6 * k);
  c.lineTo(x - 0.2 * k, y + 5.6 * k);
  c.lineTo(x - 1.5 * k, y + 10 * k);
  c.lineTo(x + 3 * k, y + 4.2 * k);
  c.lineTo(x + 0.2 * k, y + 4.2 * k);
  c.closePath();
  c.fill();
}

/** A fan's grille: rings and spokes over the blades. */
function grille(c: Ctx2D, x: number, y: number, r: number): void {
  c.strokeStyle = 'rgba(210,220,232,0.35)';
  c.lineWidth = 0.8;
  c.beginPath();
  for (const k of [1, 0.62]) disc(c, x, y, r * k);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    c.moveTo(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25);
    c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  c.stroke();
}

/** Geometry the bodies and the moving parts share, in world pixels from the tile's top-left. */
export const RACK = { x: 7, y: 3, w: 34, h: 42, r: 4 } as const;
export const BAY = { x: 11, y: 10, w: 26, h: 31 } as const;
const TENANT = { x: 11, y: 6, w: 26, h: 2 } as const;
const SHELF_TOWERS = { xs: [9.5, 20, 30.5], y: 18.5, w: 8.5, h: 20.5 } as const;
const BOX_FAN = { x: 24, y: 24, r: 12 } as const;
const FAN_WALL: readonly (readonly [number, number])[] = [[14.5, 15.5], [33.5, 15.5], [14.5, 32.5], [33.5, 32.5]];
const FAN_WALL_R = 7.5;
const CHILLER_FAN = { x: 24, y: 21, r: 15 } as const;

/** Paints a kind's body in tile coordinates (0–T); `q` scales its shadow, which ignores the transform. */
function paintBody(c: Ctx2D, kind: EntityKind, q: number): void {
  switch (kind) {
    case 'rack':
      cabinet(c, q, RACK.x, RACK.y, RACK.w, RACK.h, RACK.r);
      hole(c, BAY.x - 1, BAY.y - 1, BAY.w + 2, BAY.h + 2, 1.5);
      // The rails the servers slide into.
      c.strokeStyle = '#26303c';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(BAY.x + 0.5, BAY.y);
      c.lineTo(BAY.x + 0.5, BAY.y + BAY.h);
      c.moveTo(BAY.x + BAY.w - 0.5, BAY.y);
      c.lineTo(BAY.x + BAY.w - 0.5, BAY.y + BAY.h);
      c.stroke();
      hole(c, TENANT.x, TENANT.y, TENANT.w, TENANT.h, 1, '#141b24');
      return;
    case 'shelf': {
      // A wire shelf: two posts and two boards, a box on the top one, the towers standing on the lower.
      c.save();
      c.shadowColor = SHADOW;
      c.shadowBlur = SHADOW_BLUR * q;
      c.shadowOffsetX = SHADOW_DX * q;
      c.shadowOffsetY = SHADOW_DY * q;
      c.fillStyle = STEEL;
      c.beginPath();
      rrect(c, 5, 6, 3, 37, 1);
      rrect(c, 40, 6, 3, 37, 1);
      rrect(c, 5, 13, 38, 3, 1);
      rrect(c, 5, 39, 38, 3, 1);
      c.fill();
      c.restore();
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(8, 16, 32, 23);
      hole(c, 10, 7, 14, 6, 1, '#b07a3c');
      hole(c, 10, 7, 14, 1.5, 0.5, '#d29a55');
      return;
    }
    case 'boxFan':
      cabinet(c, q, 9, 9, 30, 30, 6, '#3d4a59', '#2a3542');
      round(c, BOX_FAN.x, BOX_FAN.y, BOX_FAN.r, HOLLOW);
      return;
    case 'fanWall':
      cabinet(c, q, 4, 6, 40, 36, 4, '#36434f', '#26303c');
      for (const [x, y] of FAN_WALL) round(c, x, y, FAN_WALL_R, HOLLOW);
      return;
    case 'crac':
      cabinet(c, q, 7, 3, 34, 42, 4, '#3d4c5d', '#283442');
      hole(c, 11, 7, 26, 9, 2);
      slats(c, 12, 36, 21, 40, 3, 'rgba(0,0,0,0.45)', 1.4);
      slats(c, 12, 36, 22, 41, 3, 'rgba(255,255,255,0.06)', 0.8);
      return;
    case 'chiller':
      cabinet(c, q, 3, 3, 42, 42, 6, '#3b4959', '#26313d');
      round(c, CHILLER_FAN.x, CHILLER_FAN.y, CHILLER_FAN.r, HOLLOW);
      hole(c, 9, 39, 30, 3, 1.5);
      return;
    case 'pdu':
      cabinet(c, q, 15, 4, 18, 40, 3, '#2a3442', '#1c242e');
      for (let i = 0; i < 4; i++) hole(c, 19, 19 + i * 5, 10, 3, 1);
      bolt(c, 24, 7, 9, LED.gold);
      hole(c, 18, 39, 12, 2.5, 1);
      return;
    case 'ups':
      cabinet(c, q, 8, 6, 32, 36, 4);
      hole(c, 12, 10, 24, 7, 1.5);
      c.strokeStyle = '#6b7c8f';
      c.lineWidth = 1.2;
      c.beginPath();
      rrect(c, 17, 23, 13, 7, 1);
      c.moveTo(30.8, 25.5);
      c.lineTo(30.8, 27.5);
      c.stroke();
      return;
    case 'battery':
      cabinet(c, q, 5, 7, 38, 34, 4, '#2f3a47', '#1f2833');
      for (const x of BATTERY_CELLS.xs) hole(c, x, BATTERY_CELLS.y, BATTERY_CELLS.w, BATTERY_CELLS.h, 1.5);
      return;
    case 'substation':
      // A fenced yard: the fence, a transformer with its insulators and fins, and the bolt.
      c.strokeStyle = '#5d6c80';
      c.lineWidth = 1.2;
      c.setLineDash([3, 2]);
      c.beginPath();
      rrect(c, 3.5, 3.5, 41, 41, 3);
      c.stroke();
      c.setLineDash([]);
      cabinet(c, q, 10, 13, 28, 25, 3, '#3a4757', '#27323e');
      slats(c, 13, 35, 18, 34, 4, 'rgba(0,0,0,0.35)', 1.2);
      for (const x of [16, 24, 32]) {
        round(c, x, 10, 2.6, '#9aa7b6');
        round(c, x, 10, 1.1, '#5d6c80');
      }
      bolt(c, 24, 21, 11, LED.gold);
      return;
    case 'netSwitch':
      cabinet(c, q, 4, 15, 40, 18, 3, '#28354a', '#1b2533');
      for (let i = 0; i < PORTS.n; i++) hole(c, PORTS.x + i * PORTS.step, PORTS.y, 4.5, 4, 0.8, '#05080c');
      return;
    case 'firewall':
      cabinet(c, q, 6, 7, 36, 34, 4, '#3a3140', '#27212d');
      // A shield.
      c.strokeStyle = '#ff7b72';
      c.lineWidth = 1.6;
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(24, 12);
      c.lineTo(31, 14.5);
      c.lineTo(31, 20);
      c.quadraticCurveTo(31, 26, 24, 29);
      c.quadraticCurveTo(17, 26, 17, 20);
      c.lineTo(17, 14.5);
      c.closePath();
      c.stroke();
      hole(c, 11, 33, 26, 4, 1.5);
      return;
  }
}

/** What goes over the moving parts: the fans' grilles. */
function paintTop(c: Ctx2D, kind: EntityKind): boolean {
  if (kind === 'boxFan') grille(c, BOX_FAN.x, BOX_FAN.y, BOX_FAN.r);
  else if (kind === 'fanWall') for (const [x, y] of FAN_WALL) grille(c, x, y, FAN_WALL_R);
  else if (kind === 'chiller') grille(c, CHILLER_FAN.x, CHILLER_FAN.y, CHILLER_FAN.r);
  else return false;
  return true;
}

const BATTERY_CELLS = { xs: [10, 20.5, 31], y: 12, w: 7, h: 24 } as const;
const PORTS = { x: 8.5, y: 22, n: 5, step: 6.5 } as const;

const bodies = new Map<string, Surface>();
const tops = new Map<string, Surface | null>();

function spriteFor(q: number, paint: (c: Ctx2D) => void): Surface {
  const side = (T + 2 * PAD) * q;
  const s = surface(side, side);
  const c = ctxOf(s);
  c.setTransform(q, 0, 0, q, PAD * q, PAD * q);
  paint(c);
  return s;
}

/** A kind's body as an image at scale `q` (device pixels a world pixel), with PAD round the tile. */
export function bodyOf(kind: EntityKind, q: number): Surface {
  const key = `${kind}:${q}`;
  let s = bodies.get(key);
  if (!s) {
    s = spriteFor(q, (c) => paintBody(c, kind, q));
    bodies.set(key, s);
  }
  return s;
}

/** A kind's top (the fans' grilles) at scale `q`, or null for a kind with none. */
export function topOf(kind: EntityKind, q: number): Surface | null {
  const key = `${kind}:${q}`;
  let s = tops.get(key);
  if (s === undefined) {
    let any = false;
    const img = spriteFor(q, (c) => (any = paintTop(c, kind)));
    s = any ? img : null;
    tops.set(key, s);
  }
  return s;
}

/** Draws a body (or its top) with its tile's top-left at world (x, y). */
export function blit(f: Frame, img: Surface, x: number, y: number): void {
  f.c.drawImage(img, x - PAD, y - PAD, T + 2 * PAD, T + 2 * PAD);
}

// ---- The moving parts, into the batch ----

/** A server's faceplate by kind (DESIGN §30.5): basic steel, pro navy, blade black with vents. */
const FACE: Record<ServerKind, string> = { tower: '#5d6a7a', basic: '#4a5a6e', pro: '#2f5288', blade: '#252c3b' };
const FACE_LIT = 'rgba(255,255,255,0.14)';
const DARK_TINT = 'rgba(0,0,0,0.55)';
const FAILED_TINT = 'rgba(248,81,73,0.38)';
const LEAK_TINT = 'rgba(248,81,73,0.30)';

const worn = (slots: readonly (Server | null)[]): boolean => slots.some((x) => x !== null && x.status !== 'failed' && x.wear >= BALANCE.wear.failFrom);

/** A small amber tag on the cabinet: "this needs a service" (DESIGN §18.3). */
function wornTag(ink: Ink, x: number, y: number): void {
  disc(ink.fill(LED.amber), x, y, 2.6);
  disc(ink.fill('#1a1206'), x, y, 0.9);
}

/** Where a rack's slot `i` of `n` sits. */
function slotBox(ox: number, oy: number, i: number, n: number): { x: number; y: number; w: number; h: number } {
  const u = BAY.h / Math.max(1, n);
  const gap = u >= 6 ? 1.5 : 1;
  return { x: ox + BAY.x + 1.5, y: oy + BAY.y + i * u + gap / 2, w: BAY.w - 3, h: u - gap };
}

/** A rack's servers' faceplates: what changes only when a server comes or goes. */
function rackFaces(ink: Ink, ox: number, oy: number, e: Entity): void {
  const slots = e.slots ?? [];
  slots.forEach((s, i) => {
    if (!s) return;
    const { x, y, w, h } = slotBox(ox, oy, i, slots.length);
    ink.fill(FACE[s.kind]).rect(x, y, w, h);
    const lit = ink.line(FACE_LIT, 0.8);
    lit.moveTo(x + 0.5, y + 0.4);
    lit.lineTo(x + w - 0.5, y + 0.4);
    if (s.kind === 'blade' || s.kind === 'basic') {
      const vents = ink.line('rgba(0,0,0,0.5)', 0.9);
      const span = s.kind === 'blade' ? w * 0.62 : w * 0.3;
      for (let vx = x + 3; vx < x + 3 + span; vx += 2.4) {
        vents.moveTo(vx, y + h * 0.3);
        vents.lineTo(vx, y + h * 0.7);
      }
    } else if (s.kind === 'pro') ink.fill('#6fa0e8').rect(x + 2, y + h * 0.35, 6, Math.max(0.8, h * 0.3));
  });
}

function rack(ink: Ink, ox: number, oy: number, e: Entity, l: Look): void {
  const slots = e.slots ?? [];
  if (l.tenant && !l.dark) {
    ink.fill(l.tenant).rect(ox + TENANT.x, oy + TENANT.y, TENANT.w, TENANT.h);
    ink.lights.push({ x: ox + T / 2, y: oy + TENANT.y + 1, colour: l.tenant, r: 10 });
  }
  if (l.faces) rackFaces(ink, ox, oy, e);
  slots.forEach((s, i) => {
    if (!s) return;
    const { x, y, w, h } = slotBox(ox, oy, i, slots.length);
    if (s.status === 'tripped' || l.dark) ink.fill(DARK_TINT).rect(x, y, w, h);
    else if (s.status === 'failed') ink.fill(FAILED_TINT).rect(x, y, w, h);
    const led = l.dark ? null : ledOf(s, l.now);
    if (led) ink.led(x + w - 3, y + h / 2, Math.min(1.7, h / 2.6), led, 7);
  });
  if (worn(slots) && !l.dark) wornTag(ink, ox + RACK.x + 4.5, oy + RACK.y + 4.5);
  if (l.leak && Math.floor(l.now / BLINK_MS) % 2 === 0) rrect(ink.fill(LEAK_TINT), ox + RACK.x, oy + RACK.y, RACK.w, RACK.h, RACK.r);
}

/** Tower cases come in a few colours, by the server's id. */
const CASES: readonly string[] = ['#aab3bf', '#2b3038', '#c7bda6', '#3d5272', '#5e6774'];

/** A shelf's tower cases: what changes only when a server comes or goes. */
function shelfFaces(ink: Ink, ox: number, oy: number, e: Entity): void {
  const T2 = SHELF_TOWERS;
  (e.slots ?? []).forEach((s, i) => {
    const tx = T2.xs[i];
    if (!s || tx === undefined) return;
    const x = ox + tx;
    const y = oy + T2.y;
    const colour = CASES[hash2(s.id, 1) % CASES.length] ?? CASES[0] ?? '#aab3bf';
    rrect(ink.fill(colour), x, y, T2.w, T2.h, 1.2);
    const detail = ink.line('rgba(0,0,0,0.45)', 0.9);
    detail.moveTo(x + 1.6, y + 3.2);
    detail.lineTo(x + T2.w - 1.6, y + 3.2);
    for (let k = 0; k < 3; k++) {
      detail.moveTo(x + 2, y + 8 + k * 2);
      detail.lineTo(x + T2.w - 2, y + 8 + k * 2);
    }
  });
}

/** Adds the parts of an entity that change only when a server comes or goes (the entity layer bakes them). */
export function paintFaces(ink: Ink, e: Entity, ox: number, oy: number): void {
  if (e.kind === 'rack') rackFaces(ink, ox, oy, e);
  else if (e.kind === 'shelf') shelfFaces(ink, ox, oy, e);
}

function shelf(ink: Ink, ox: number, oy: number, e: Entity, l: Look): void {
  const slots = e.slots ?? [];
  const T2 = SHELF_TOWERS;
  if (l.faces) shelfFaces(ink, ox, oy, e);
  slots.forEach((s, i) => {
    const tx = T2.xs[i];
    if (!s || tx === undefined) return;
    const x = ox + tx;
    const y = oy + T2.y;
    if (s.status === 'tripped' || l.dark) rrect(ink.fill(DARK_TINT), x, y, T2.w, T2.h, 1.2);
    else if (s.status === 'failed') rrect(ink.fill(FAILED_TINT), x, y, T2.w, T2.h, 1.2);
    const led = l.dark ? null : ledOf(s, l.now);
    if (led) ink.led(x + T2.w - 2.2, y + T2.h - 2.8, 1.3, led, 6);
  });
  if (l.tenant && !l.dark && slots.some((s) => s !== null)) {
    ink.fill(l.tenant).rect(ox + 8, oy + 42.5, 32, 1.6);
    ink.lights.push({ x: ox + T / 2, y: oy + 43, colour: l.tenant, r: 9 });
  }
  if (worn(slots) && !l.dark) wornTag(ink, ox + 9, oy + 9.5);
}

/** A fan's rotor: `n` swept petals round (0, 0), and the hub. */
function paintRotor(c: Ctx2D, r: number, n: number, colour: string): void {
  c.fillStyle = colour;
  c.beginPath();
  for (let i = 0; i < n; i++) {
    const b = (i * TAU) / n;
    const lead = b + 0.55;
    const trail = b - 0.25;
    c.moveTo(Math.cos(trail) * r * 0.22, Math.sin(trail) * r * 0.22);
    c.quadraticCurveTo(Math.cos(trail) * r * 0.8, Math.sin(trail) * r * 0.8, Math.cos(b) * r, Math.sin(b) * r);
    c.quadraticCurveTo(Math.cos(lead) * r * 0.75, Math.sin(lead) * r * 0.75, Math.cos(b + 0.6) * r * 0.22, Math.sin(b + 0.6) * r * 0.22);
    c.closePath();
  }
  c.fill();
  c.fillStyle = '#c9d1d9';
  c.beginPath();
  disc(c, 0, 0, Math.max(1.6, r * 0.18));
  c.fill();
}

const rotors = new Map<string, Sprite>();

/** A rotor's image at scale `q`, `2 (r + 1)` world pixels a side. */
function rotorOf(r: number, n: number, colour: string, q: number): Sprite {
  const key = `${r}:${n}:${colour}:${q}`;
  let s = rotors.get(key);
  if (!s) {
    const side = 2 * (r + 1) * q;
    const paint = surface(side, side);
    const c = ctxOf(paint);
    c.setTransform(q, 0, 0, q, side / 2, side / 2);
    paintRotor(c, r, n, colour);
    s = freeze(paint);
    rotors.set(key, s);
  }
  return s;
}

/** A fan's blades: `n` swept petals round (x, y) at angle `a`, and the hub, as its rotor turned to `a`. */
function blades(ink: Ink, x: number, y: number, r: number, a: number, n: number, colour: string): void {
  ink.stamps.push({ img: rotorOf(r, n, colour, ink.q), x, y, size: 2 * (r + 1), angle: a });
}

const BLADE = '#8d9aab';
const BLADE_DARK = '#3d4856';

/** A meter's bar: `w` long, lit up to `share` (0–1). */
function meter(ink: Ink, x: number, y: number, w: number, h: number, share: number, colour: string): void {
  const lit = Math.max(h, w * Math.max(0, Math.min(1, share)));
  rrect(ink.fill(colour), x, y, lit, h, h / 2);
}

function crac(ink: Ink, ox: number, oy: number, l: Look): void {
  if (l.dark) return;
  meter(ink, ox + 13, oy + 10, 22, 3, l.load, LED.cyan);
  ink.lights.push({ x: ox + 24, y: oy + 11.5, colour: LED.cyan, r: 9 * (0.4 + l.load) });
}

function chiller(ink: Ink, ox: number, oy: number, l: Look): void {
  blades(ink, ox + CHILLER_FAN.x, oy + CHILLER_FAN.y, CHILLER_FAN.r - 1.5, l.fan, 5, l.dark ? BLADE_DARK : BLADE);
  if (!l.dark) meter(ink, ox + 9, oy + 39, 30, 3, l.load, LED.cyan);
}

function pdu(ink: Ink, ox: number, oy: number, e: Entity, l: Look): void {
  if (l.dark) return;
  const share = (1 + (hash2(e.id, Math.floor(l.now / SLOW_BLINK_MS)) % (METER_STEPS - 1))) / METER_STEPS;
  meter(ink, ox + 18, oy + 39, 12, 2.5, share, LED.amber);
}

function ups(ink: Ink, ox: number, oy: number, l: Look): void {
  if (l.dark) return;
  meter(ink, ox + 14, oy + 12.5, 20, 2, 1, LED.on);
  ink.led(ox + 24, oy + 35.5, 1.8, LED.on, 8);
}

function battery(ink: Ink, ox: number, oy: number, l: Look): void {
  if (l.dark) return;
  const fill = Math.max(0, Math.min(1, l.battery.fill));
  const C = BATTERY_CELLS;
  const h = C.h * fill;
  if (h > 0) for (const x of C.xs) rrect(ink.fill(fill < LOW_CHARGE ? LED.red : LED.on), ox + x + 1, oy + C.y + C.h - h, C.w - 2, Math.max(1, h - 1), 1);
  if (l.battery.mode !== 'idle' && Math.floor(l.now / SLOW_BLINK_MS) % 2 === 0) ink.led(ox + 39, oy + 11, 1.6, l.battery.mode === 'charging' ? LED.amber : LED.red, 7);
}

function substation(ink: Ink, ox: number, oy: number, l: Look): void {
  if (!l.dark) ink.led(ox + 39, oy + 8.5, 1.9, Math.floor(l.now / SLOW_BLINK_MS) % 2 ? LED.red : LED.redDim, 9);
}

function netSwitch(ink: Ink, ox: number, oy: number, e: Entity, l: Look): void {
  if (l.dark) return;
  for (let i = 0; i < PORTS.n && i < l.ports; i++) {
    const on = hash2(e.id + i, Math.floor(l.now / FLICKER_MS)) % 3 !== 0;
    ink.led(ox + PORTS.x + i * PORTS.step + 2.25, oy + 19, 1.1, on ? LED.on : LED.dim, 5);
  }
}

function firewall(ink: Ink, ox: number, oy: number, e: Entity, l: Look): void {
  if (l.dark) return;
  const fast = l.attack ? FLICKER_MS / 2 : SLOW_BLINK_MS;
  for (let i = 0; i < 4; i++) {
    if (hash2(e.id + i, Math.floor(l.now / fast)) % 2 === 0) ink.led(ox + 14 + i * 6.7, oy + 35, 1.3, l.attack ? LED.amber : LED.on, 6);
  }
}

/** Adds an entity's moving parts to the batch, with its tile's top-left at world (ox, oy). */
export function paintEntity(ink: Ink, e: Entity, l: Look, ox: number, oy: number): void {
  switch (e.kind) {
    case 'rack':
      return rack(ink, ox, oy, e, l);
    case 'shelf':
      return shelf(ink, ox, oy, e, l);
    case 'boxFan':
      return blades(ink, ox + BOX_FAN.x, oy + BOX_FAN.y, BOX_FAN.r - 1, l.fan, 3, l.dark ? BLADE_DARK : BLADE);
    case 'fanWall':
      FAN_WALL.forEach(([x, y], i) => blades(ink, ox + x, oy + y, FAN_WALL_R - 1, l.fan + i * 0.7, 3, l.dark ? BLADE_DARK : BLADE));
      return;
    case 'crac':
      return crac(ink, ox, oy, l);
    case 'chiller':
      return chiller(ink, ox, oy, l);
    case 'pdu':
      return pdu(ink, ox, oy, e, l);
    case 'ups':
      return ups(ink, ox, oy, l);
    case 'battery':
      return battery(ink, ox, oy, l);
    case 'substation':
      return substation(ink, ox, oy, l);
    case 'netSwitch':
      return netSwitch(ink, ox, oy, e, l);
    case 'firewall':
      return firewall(ink, ox, oy, e, l);
  }
}
