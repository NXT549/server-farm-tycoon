// Detailed top-down art (DESIGN §14.6, §15.6): the drawing kit, cached sprites for static parts,
// and every entity. All art is drawn in code. Render-only: nothing here touches GameState.
import { BALANCE } from '../balance';
import { DEFAULT_BUILD, rackRole, type Entity, type EntityKind, type Role, type Server, type ServerBuild, type ServerKind, type ServerStatus } from '../state';

export const T = BALANCE.room.tilePx;
/** Sprites are drawn at this scale so they stay crisp up to 2× zoom on a 1.5× screen. */
const SPRITE_SCALE = 3;

export const PALETTE = {
  bg: '#0f1419',
  floorA: '#1f2731',
  floorB: '#1c242d',
  seam: '#141a21',
  wallTop: '#4a5868',
  wallFace: '#36424f',
  wallDark: '#262f3a',
  metalHi: '#3b4552',
  metalMid: '#252d37',
  metalLo: '#171d24',
  bay: '#0b0f14',
  text: '#e6edf3',
  ok: '#3fb950',
  okDim: '#1f5c2a',
  warn: '#d29922',
  bad: '#f85149',
  off: '#4b535d',
  cool: '#388bfd',
  coolHi: '#79c0ff',
  amber: '#e3b341',
};

/** v0.9 rack roles (DESIGN §23.4): building a game (amber) or hosting one (green). */
export const ROLE_COLORS: Record<Exclude<Role, 'contracts'>, string> = {
  dev: '#e3b341',
  live: '#3fb950',
};

/** Per-frame facts the entity drawings react to. */
export interface ArtCtx {
  now: number;
  /** Fan angle (radians) for cooling units, by entity id. */
  fanAngle: (id: number) => number;
  /** 0–1: how hard a cooling unit is working (sets its glow and airflow). */
  coolLoad: (id: number) => number;
  /** A DDoS attack is active (Firewalls light up) and whether it leaks (public racks flash). */
  ddosActive: boolean;
  ddosLeak: boolean;
  /** Share of power capacity in use, 0–1 (PDU and UPS meters). */
  powerLoad: number;
  /** Screen pixels per world pixel (zoom × device pixel ratio): small means skip fine detail. */
  detail: number;
  /** The sale cinematic has powered this entity down (DESIGN §17.3). */
  isOff: (id: number) => boolean;
  /** v0.8 Battery Banks (DESIGN §22.2): the shared pool's fill 0–1 and what it did last tick. */
  battery: { fill: number; mode: 'charging' | 'discharging' | 'idle' };
  /** v0.9 cables plugged into a node (switch port LEDs). */
  portsUsed: (id: number) => number;
}

export const STILL: ArtCtx = { now: 0, fanAngle: () => 0.4, coolLoad: () => 0.5, ddosActive: false, ddosLeak: false, powerLoad: 0.5, detail: 2, isOff: () => false, battery: { fill: 0.7, mode: 'idle' }, portsUsed: () => 3 };

// ---- Sprite cache ----

const sprites = new Map<string, HTMLCanvasElement>();

/** A cached offscreen drawing of `w`×`h` world pixels, made once per key. */
function sprite(key: string, w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  let cv = sprites.get(key);
  if (!cv) {
    cv = document.createElement('canvas');
    cv.width = Math.ceil(w * SPRITE_SCALE);
    cv.height = Math.ceil(h * SPRITE_SCALE);
    const c = cv.getContext('2d');
    if (c) {
      c.scale(SPRITE_SCALE, SPRITE_SCALE);
      draw(c);
    }
    sprites.set(key, cv);
  }
  return cv;
}

function blit(ctx: CanvasRenderingContext2D, cv: HTMLCanvasElement, x: number, y: number, w: number, h: number): void {
  ctx.drawImage(cv, x, y, w, h);
}

/** Small deterministic hash for tile variation (no randomness in the sim, none needed here). */
export function hash2(x: number, y: number): number {
  let h = (Math.imul(x | 0, 73856093) ^ Math.imul(y | 0, 19349663)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

// ---- Drawing kit ----

export function rr(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function vGrad(c: CanvasRenderingContext2D, y0: number, y1: number, stops: [number, string][]): CanvasGradient {
  const g = c.createLinearGradient(0, y0, 0, y1);
  for (const [o, col] of stops) g.addColorStop(o, col);
  return g;
}

function hGrad(c: CanvasRenderingContext2D, x0: number, x1: number, stops: [number, string][]): CanvasGradient {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  for (const [o, col] of stops) g.addColorStop(o, col);
  return g;
}

/** A brushed-metal box with a top highlight and a dark edge. */
function metalBox(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, tone = 0): void {
  rr(c, x, y, w, h, r);
  c.fillStyle = hGrad(c, x, x + w, [
    [0, shade(PALETTE.metalHi, tone)],
    [0.18, shade(PALETTE.metalMid, tone)],
    [0.82, shade(PALETTE.metalLo, tone)],
    [1, shade(PALETTE.metalMid, tone)],
  ]);
  c.fill();
  c.strokeStyle = 'rgba(0,0,0,0.55)';
  c.lineWidth = 1;
  c.stroke();
  // Top-edge highlight: light from the top of the screen.
  c.strokeStyle = 'rgba(255,255,255,0.10)';
  c.beginPath();
  c.moveTo(x + r, y + 0.5);
  c.lineTo(x + w - r, y + 0.5);
  c.stroke();
}

/** Lightens (+) or darkens (−) a #rrggbb colour by `amt` (−1..1). */
function shade(hex: string, amt: number): string {
  if (!amt) return hex;
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt > 0 ? v + (255 - v) * amt : v * (1 + amt))));
  return `rgb(${f((n >> 16) & 255)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** A glowing LED dot. */
export function led(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, on = 1): void {
  if (on > 0.05) {
    // The halo is a cached sprite: hundreds of LEDs per frame can't each build a gradient.
    const halo = sprite(`halo:${color}`, 8, 8, (k) => {
      const g = k.createRadialGradient(4, 4, 0, 4, 4, 4);
      g.addColorStop(0, alpha(color, 0.55));
      g.addColorStop(1, alpha(color, 0));
      k.fillStyle = g;
      k.fillRect(0, 0, 8, 8);
    });
    const prev = c.globalAlpha;
    c.globalAlpha = prev * on;
    blit(c, halo, x - r * 3, y - r * 3, r * 6, r * 6);
    c.globalAlpha = prev;
  }
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = on > 0.05 ? color : shade(color, -0.65);
  c.fill();
}

function screw(c: CanvasRenderingContext2D, x: number, y: number): void {
  c.beginPath();
  c.arc(x, y, 0.9, 0, Math.PI * 2);
  c.fillStyle = '#5a6573';
  c.fill();
  c.fillStyle = 'rgba(0,0,0,0.5)';
  c.fillRect(x - 0.7, y - 0.15, 1.4, 0.3);
}

/** Soft drop shadow under an object (cached). */
function shadow(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const cv = sprite(`shadow:${w}x${h}`, w + 12, h + 12, (c) => {
    c.filter = 'blur(3px)';
    rr(c, 6, 6, w, h, 4);
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.fill();
  });
  blit(ctx, cv, x - 6 + 2, y - 6 + 3, w + 12, h + 12);
}

// ---- Floor and walls ----

export type FloorVariant = 'a' | 'b' | 'worn' | 'vent';

/** v2.0 each era's room looks different (DESIGN §25.1): a basement, a garage, a data hall, a campus HQ. */
export type Look = 'basement' | 'garage' | 'hall' | 'campus';

export function lookOf(tier: number): Look {
  return tier <= 1 ? 'basement' : tier === 2 ? 'garage' : tier === 3 ? 'hall' : 'campus';
}

/** Bare concrete: the Basement's painted slab or the Garage's smooth floor with oil stains. */
function drawConcrete(c: CanvasRenderingContext2D, seed: number, look: 'basement' | 'garage', v: FloorVariant): void {
  const base = look === 'basement' ? (v === 'b' ? '#3a3631' : '#3d3934') : v === 'b' ? '#454a50' : '#484d53';
  c.fillStyle = base;
  c.fillRect(0, 0, T, T);
  // Speckle, so the slab doesn't read as flat paint.
  for (let i = 0; i < 26; i++) {
    const h = hash2(seed + 3, i);
    c.fillStyle = h % 2 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    c.fillRect(h % T, (h >>> 7) % T, 1, 1);
  }
  if (look === 'garage') {
    // Expansion joints every few tiles, and the odd oil stain.
    c.fillStyle = 'rgba(0,0,0,0.25)';
    if (seed % 3 === 0) c.fillRect(0, 0, T, 1);
    if (v === 'worn') {
      const g = c.createRadialGradient(T * 0.55, T * 0.5, 2, T * 0.55, T * 0.5, T * 0.38);
      g.addColorStop(0, 'rgba(10,12,16,0.45)');
      g.addColorStop(1, 'rgba(10,12,16,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, T, T);
    }
  } else if (v === 'worn') {
    // A hairline crack and a damp patch: it's a basement.
    c.strokeStyle = 'rgba(0,0,0,0.3)';
    c.lineWidth = 0.7;
    c.beginPath();
    let x = 4 + (hash2(seed, 9) % 20);
    let y = 3;
    c.moveTo(x, y);
    for (let i = 0; i < 6; i++) {
      x += ((hash2(seed, i) % 9) - 4) * 0.9;
      y += 6 + (hash2(seed, i + 20) % 4);
      c.lineTo(x, y);
    }
    c.stroke();
    c.fillStyle = 'rgba(40,52,60,0.12)';
    c.beginPath();
    c.ellipse(T * 0.7, T * 0.3, 8, 5, 0.4, 0, Math.PI * 2);
    c.fill();
  }
}

function drawFloorTile(c: CanvasRenderingContext2D, v: FloorVariant, seed: number, look: Look = 'hall'): void {
  if (look === 'basement' || look === 'garage') return drawConcrete(c, seed, look, v);
  // Raised-floor panel: seam, bevel, corner pins.
  c.fillStyle = PALETTE.seam;
  c.fillRect(0, 0, T, T);
  const base = look === 'campus' ? (v === 'b' ? '#222c37' : '#25303c') : v === 'b' ? PALETTE.floorB : PALETTE.floorA;
  rr(c, 1, 1, T - 2, T - 2, 1.5);
  c.fillStyle = vGrad(c, 1, T - 1, [
    [0, shade(base, 0.06)],
    [1, shade(base, -0.12)],
  ]);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.05)';
  c.lineWidth = 1;
  c.beginPath();
  c.moveTo(1.5, T - 2);
  c.lineTo(1.5, 1.5);
  c.lineTo(T - 2, 1.5);
  c.stroke();
  c.strokeStyle = 'rgba(0,0,0,0.35)';
  c.beginPath();
  c.moveTo(T - 1.5, 2);
  c.lineTo(T - 1.5, T - 1.5);
  c.lineTo(2, T - 1.5);
  c.stroke();
  for (const [sx, sy] of [[4, 4], [T - 4, 4], [4, T - 4], [T - 4, T - 4]] as const) {
    c.beginPath();
    c.arc(sx, sy, 0.9, 0, Math.PI * 2);
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fill();
  }
  if (v === 'vent') {
    // Perforated tile: a grid of holes with cold air under it.
    rr(c, 8, 8, T - 16, T - 16, 2);
    c.fillStyle = 'rgba(56,139,253,0.07)';
    c.fill();
    c.fillStyle = 'rgba(5,8,12,0.75)';
    for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
      c.beginPath();
      c.arc(11 + i * 4.3, 11 + j * 4.3, 1.1, 0, Math.PI * 2);
      c.fill();
    }
  }
  if (v === 'worn') {
    // A few scuffs and a faint cable-tray line under the panel.
    c.strokeStyle = 'rgba(255,255,255,0.035)';
    c.lineWidth = 1;
    for (let i = 0; i < 4; i++) {
      const h = hash2(seed, i);
      const x = 6 + (h % 34);
      const y = 6 + ((h >>> 8) % 34);
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(x + 3 + ((h >>> 16) % 6), y + 1 - ((h >>> 20) % 3));
      c.stroke();
    }
  }
}

export function floorSprite(v: FloorVariant, seed: number, look: Look = 'hall'): HTMLCanvasElement {
  const bare = look === 'basement' || look === 'garage';
  const s = v === 'worn' || bare ? seed % 6 : 0;
  return sprite(`floor:${look}:${v}:${s}`, T, T, (c) => drawFloorTile(c, v, s, look));
}

export type WallSide = 'top' | 'bottom' | 'left' | 'right' | 'corner';

/** Wall colours by look: painted breeze block, corrugated steel, concrete, a glass-and-steel HQ. */
const WALL: Record<Look, { face: string; top: string }> = {
  basement: { face: '#5b564c', top: '#7a7366' },
  garage: { face: '#4a535c', top: '#66717c' },
  hall: { face: PALETTE.wallFace, top: PALETTE.wallTop },
  campus: { face: '#34465a', top: '#5a7896' },
};

function drawWallTile(c: CanvasRenderingContext2D, side: WallSide, look: Look = 'hall'): void {
  // Blocks with mortar lines; the edge facing the floor is a lit lip that gives depth.
  const W = WALL[look];
  c.fillStyle = vGrad(c, 0, T, [
    [0, W.face],
    [1, shade(W.face, -0.15)],
  ]);
  c.fillRect(0, 0, T, T);
  c.strokeStyle = 'rgba(0,0,0,0.22)';
  c.lineWidth = 1;
  if (look === 'garage') {
    // Corrugated steel instead of blocks.
    for (let x = 0; x < T; x += 4) {
      c.fillStyle = 'rgba(255,255,255,0.05)';
      c.fillRect(x, 0, 1.5, T);
      c.fillStyle = 'rgba(0,0,0,0.12)';
      c.fillRect(x + 2, 0, 1, T);
    }
  } else for (let row = 0; row < 4; row++) {
    const y = row * 12 + 0.5;
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(T, y);
    c.stroke();
    const off = row % 2 ? 12 : 0;
    for (let x = off; x < T; x += 24) {
      c.beginPath();
      c.moveTo(x + 0.5, y);
      c.lineTo(x + 0.5, y + 12);
      c.stroke();
    }
  }
  if (side === 'corner') {
    c.fillStyle = W.top;
    c.fillRect(T / 2 - 6, T / 2 - 6, 12, 12);
    c.strokeStyle = 'rgba(0,0,0,0.4)';
    c.strokeRect(T / 2 - 5.5, T / 2 - 5.5, 11, 11);
    return;
  }
  const lip = 7;
  c.fillStyle = W.top;
  c.strokeStyle = 'rgba(255,255,255,0.12)';
  if (side === 'top') {
    c.fillRect(0, T - lip, T, lip);
    c.fillStyle = 'rgba(0,0,0,0.35)';
    c.fillRect(0, T - 2, T, 2);
  } else if (side === 'bottom') {
    c.fillRect(0, 0, T, lip);
    c.fillStyle = 'rgba(255,255,255,0.08)';
    c.fillRect(0, 0, T, 1);
  } else if (side === 'left') {
    c.fillRect(T - lip, 0, lip, T);
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.fillRect(T - 2, 0, 2, T);
  } else {
    c.fillRect(0, 0, lip, T);
    c.fillStyle = 'rgba(0,0,0,0.3)';
    c.fillRect(0, 0, 2, T);
  }
}

export function wallSprite(side: WallSide, look: Look = 'hall'): HTMLCanvasElement {
  return sprite(`wall:${look}:${side}`, T, T, (c) => drawWallTile(c, side, look));
}

/**
 * The details that make each place itself, drawn on the walls (DESIGN §25.1): the Basement's fuse box
 * (it flashes when the fuse blows), a high window and a pipe run; the Garage's roller door, pegboard
 * and strip light. World coordinates; the room's floor is (0, 0)–(cols, rows) tiles.
 */
export function drawRoomDecor(c: CanvasRenderingContext2D, look: Look, cols: number, rows: number, now: number, fuseOut: boolean): void {
  if (look === 'basement') {
    // Pipes along the top wall.
    c.fillStyle = '#6d6a63';
    c.fillRect(-T * 0.6, -T * 0.55, (cols + 1.2) * T, 3);
    c.fillStyle = '#8a857b';
    c.fillRect(-T * 0.6, -T * 0.55, (cols + 1.2) * T, 1);
    // The fuse box, top left.
    const fx = T * 0.6;
    const fy = -T * 0.9;
    rr(c, fx, fy, 22, 26, 2);
    c.fillStyle = '#9a958b';
    c.fill();
    c.fillStyle = '#2b2a27';
    c.fillRect(fx + 4, fy + 5, 14, 14);
    const blink = fuseOut && Math.floor(now / 220) % 2 === 0;
    led(c, fx + 11, fy + 22, 1.6, blink ? PALETTE.bad : PALETTE.okDim, blink ? 1 : 0.8);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = fuseOut && i === 1 ? '#5a2320' : '#cfc9bd';
      c.fillRect(fx + 6 + i * 4, fy + 8, 2, 8);
    }
    // A small window high on the top wall, with daylight in it.
    const wx = (cols - 2.4) * T;
    rr(c, wx, -T * 0.92, T * 1.4, 18, 2);
    c.fillStyle = '#2d3a44';
    c.fill();
    c.fillStyle = 'rgba(190,215,235,0.25)';
    c.fillRect(wx + 3, -T * 0.92 + 3, T * 1.4 - 6, 12);
    c.fillStyle = '#4a4740';
    c.fillRect(wx + T * 0.7 - 1, -T * 0.92 + 2, 2, 14);
    // One warm bulb on a cord from the pipe (BS1); it goes out with the fuse.
    const bx = (cols * T) / 2;
    const cordTop = -T * 0.55 + 3;
    const by = -T * 0.24;
    c.save();
    c.lineCap = 'round';
    c.strokeStyle = 'rgba(0,0,0,0.55)';
    c.lineWidth = 2;
    c.beginPath();
    c.moveTo(bx, cordTop);
    c.lineTo(bx, by - 3);
    c.stroke();
    c.strokeStyle = '#3a3833';
    c.lineWidth = 1;
    c.stroke();
    c.restore();
    c.fillStyle = '#5b574f';
    c.fillRect(bx - 1.5, by - 4, 3, 2.5); // the holder
    led(c, bx, by, 2.6, '#ffd08a', fuseOut ? 0 : 1);
  } else if (look === 'garage') {
    // The roller door across the bottom wall.
    const w = Math.min(4, cols - 2) * T;
    const x = (cols * T - w) / 2;
    c.fillStyle = '#5e6873';
    c.fillRect(x, rows * T + 4, w, T - 10);
    c.fillStyle = 'rgba(0,0,0,0.25)';
    for (let y = rows * T + 7; y < rows * T + T - 7; y += 4) c.fillRect(x, y, w, 1.2);
    c.fillStyle = '#e3b341';
    c.fillRect(x, rows * T + 4, w, 2); // hazard edge
    // Pegboard with a tool on the left wall.
    const py = T * 0.8;
    c.fillStyle = '#8a6d4c';
    c.fillRect(-T * 0.86, py, T * 0.62, T * 1.6);
    c.fillStyle = 'rgba(0,0,0,0.35)';
    for (let i = 0; i < 4; i++) for (let j = 0; j < 9; j++) c.fillRect(-T * 0.8 + i * 7, py + 4 + j * 8, 1.2, 1.2);
    c.strokeStyle = '#c9ced4';
    c.lineWidth = 1.5;
    c.beginPath();
    c.moveTo(-T * 0.7, py + 12);
    c.lineTo(-T * 0.5, py + 30);
    c.stroke();
    // A strip light on the top wall.
    c.fillStyle = '#d8e6ee';
    c.fillRect((cols * T) / 2 - 30, -T * 0.4, 60, 3);
  }
}

/** Each era's light (DESIGN §25.1): one warm bulb in the Basement, cold strip light in the Garage. */
export function drawEraLight(c: CanvasRenderingContext2D, look: Look, cols: number, rows: number): void {
  const w = cols * T;
  const h = rows * T;
  if (look === 'basement') {
    const g = c.createRadialGradient(w / 2, h * 0.45, T, w / 2, h * 0.45, Math.max(w, h) * 0.75);
    g.addColorStop(0, 'rgba(255,196,120,0.10)');
    g.addColorStop(0.6, 'rgba(0,0,0,0.05)');
    g.addColorStop(1, 'rgba(0,0,0,0.42)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  } else if (look === 'garage') {
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, 'rgba(200,225,255,0.07)');
    g.addColorStop(1, 'rgba(0,0,0,0.18)');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
  } else if (look === 'campus') {
    c.fillStyle = 'rgba(120,170,255,0.035)';
    c.fillRect(0, 0, w, h);
  }
}


// ---- Role badges ----

/** Small vector icon for a rack role, centred on (x, y), about 10px across: a hammer or a gamepad. */
export function roleIcon(c: CanvasRenderingContext2D, role: Exclude<Role, 'contracts'>, x: number, y: number): void {
  const col = ROLE_COLORS[role];
  c.save();
  c.strokeStyle = col;
  c.fillStyle = col;
  c.lineWidth = 1.2;
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (role === 'dev') {
    // Hammer: a diagonal handle and a head.
    c.beginPath();
    c.moveTo(x - 3.5, y + 3.5);
    c.lineTo(x + 1, y - 1);
    c.stroke();
    c.save();
    c.translate(x + 1.5, y - 1.5);
    c.rotate(-Math.PI / 4);
    c.fillRect(-3.2, -1.6, 6.4, 3.2);
    c.restore();
  } else {
    // Gamepad: a rounded body, a d-pad and two buttons.
    rr(c, x - 4.5, y - 2.5, 9, 5.5, 2.5);
    c.stroke();
    c.fillRect(x - 3.1, y - 0.2, 2.6, 0.9);
    c.fillRect(x - 2.25, y - 1.05, 0.9, 2.6);
    c.beginPath();
    c.arc(x + 1.8, y - 0.3, 0.7, 0, Math.PI * 2);
    c.arc(x + 3.1, y + 0.9, 0.7, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

function badge(c: CanvasRenderingContext2D, role: Exclude<Role, 'contracts'>, x: number, y: number): void {
  blit(c, sprite(`badge:${role}`, 16, 16, (k) => drawBadge(k, role, 8, 8)), x - 8, y - 8, 16, 16);
}

function drawBadge(c: CanvasRenderingContext2D, role: Exclude<Role, 'contracts'>, x: number, y: number): void {
  c.beginPath();
  c.arc(x, y, 6.5, 0, Math.PI * 2);
  c.fillStyle = '#0d1117';
  c.fill();
  c.lineWidth = 1.2;
  c.strokeStyle = ROLE_COLORS[role];
  c.stroke();
  roleIcon(c, role, x, y);
}

// ---- Racks ----

/** Cabinet outer box inside a tile, and the bay the servers sit in. */
const CAB = { x: 6, y: 2, w: T - 12, h: T - 4 };
const BAY = { x: CAB.x + 4, y: CAB.y + 5, w: CAB.w - 8, h: CAB.h - 8 };

function cabinetSprite(role: Role): HTMLCanvasElement {
  return sprite(`cab:${role}`, T, T, (c) => {
    metalBox(c, CAB.x, CAB.y, CAB.w, CAB.h, 3);
    // Top vent slots above the bay.
    c.fillStyle = 'rgba(0,0,0,0.6)';
    for (let i = 0; i < 6; i++) c.fillRect(CAB.x + 6 + i * 4.2, CAB.y + 1.8, 2.4, 1.4);
    // Bay with mounting rails and their holes.
    c.fillStyle = PALETTE.bay;
    c.fillRect(BAY.x - 1, BAY.y - 1, BAY.w + 2, BAY.h + 2);
    c.fillStyle = '#2a323c';
    c.fillRect(BAY.x - 2.6, BAY.y - 1, 1.6, BAY.h + 2);
    c.fillRect(BAY.x + BAY.w + 1, BAY.y - 1, 1.6, BAY.h + 2);
    c.fillStyle = 'rgba(0,0,0,0.7)';
    for (let y = BAY.y + 1; y < BAY.y + BAY.h; y += 3) {
      c.fillRect(BAY.x - 2.2, y, 0.8, 0.8);
      c.fillRect(BAY.x + BAY.w + 1.4, y, 0.8, 0.8);
    }
    // Role accent: a coloured strip along the cabinet's foot.
    if (role !== 'contracts') {
      c.fillStyle = alpha(ROLE_COLORS[role], 0.85);
      c.fillRect(CAB.x + 3, CAB.y + CAB.h - 2.2, CAB.w - 6, 1.4);
    }
  });
}

const FACE: Record<ServerKind, { face: string; trim: string }> = {
  tower: { face: '#2b2f36', trim: '#8b949e' }, // towers stand on shelves; never in a rack
  basic: { face: '#3a4350', trim: '#5b6675' },
  pro: { face: '#2f3b4b', trim: PALETTE.cool },
  blade: { face: '#2a2f3b', trim: '#a371f7' },
};

/** One server faceplate (static part), cached per kind and unit height. */
function faceSprite(kind: ServerKind, h: number, build: ServerBuild = DEFAULT_BUILD): HTMLCanvasElement {
  const w = BAY.w;
  const key = `${build.cpu}.${build.mem}.${build.accel}.${build.psu}`;
  return sprite(`face:${kind}:${h.toFixed(2)}:${key}`, w, h, (c) => {
    const f = FACE[kind];
    c.fillStyle = vGrad(c, 0, h, [
      [0, shade(f.face, 0.12)],
      [1, shade(f.face, -0.15)],
    ]);
    c.fillRect(0, 0, w, h);
    c.fillStyle = f.trim;
    c.fillRect(0, 0, 1.6, h);
    if (kind === 'blade') {
      // Dense blade modules.
      c.fillStyle = 'rgba(0,0,0,0.5)';
      for (let x = 3.5; x < w - 6; x += 2.4) c.fillRect(x, 0.6, 0.7, h - 1.2);
    } else if (h >= 4) {
      // Vent slots.
      c.fillStyle = 'rgba(0,0,0,0.55)';
      const rows = h >= 7 ? 2 : 1;
      for (let r = 0; r < rows; r++) {
        const y = rows === 1 ? h / 2 - 0.4 : h * (0.33 + 0.34 * r) - 0.4;
        for (let x = 4; x < w - 8; x += 3) c.fillRect(x, y, 1.8, 0.8);
      }
    }
    partAccents(c, build, w, h);
    c.fillStyle = 'rgba(255,255,255,0.08)';
    c.fillRect(0, 0, w, 0.5);
  });
}

/**
 * Marks on a faceplate for its parts (DESIGN §17.1): a CPU mark after the trim, memory ticks, a GPU
 * stripe before the LEDs, and a Titanium tag at the edge. Readable from 4-slot racks
 * up; at 12 slots they shrink to coloured slivers.
 */
function partAccents(c: CanvasRenderingContext2D, b: ServerBuild, w: number, h: number): void {
  const top = Math.min(0.6, h * 0.15);
  const ih = h - 2 * top;
  if (b.cpu === 'highClock') {
    c.fillStyle = '#ff7b72';
    c.fillRect(2.4, top, Math.min(2.4, ih), ih);
  } else if (b.cpu === 'manyCore') {
    c.fillStyle = '#56d4dd';
    const d = Math.max(0.6, ih / 3);
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) c.fillRect(2.4 + i * (d + 0.4), top + j * (d + 0.4), d, d);
  }
  if (b.mem === 'highMem') {
    c.fillStyle = '#e3b341';
    for (let i = 0; i < 4; i++) c.fillRect(w / 2 - 3 + i * 1.6, top, 0.8, ih);
  }
  if (b.accel === 'gpu') {
    c.fillStyle = '#7ee787';
    c.fillRect(w - 10, top, 3, ih);
    c.fillStyle = 'rgba(0,0,0,0.45)';
    for (let y = top + 0.6; y < top + ih - 0.4; y += 1.2) c.fillRect(w - 10, y, 3, 0.4);
  }
  if (b.psu === 'titanium') {
    c.fillStyle = '#d0d7de';
    c.fillRect(w - 1, top, 0.8, ih);
  }
}

function blankSprite(h: number): HTMLCanvasElement {
  const w = BAY.w;
  return sprite(`blank:${h.toFixed(2)}`, w, h, (c) => {
    c.fillStyle = '#141920';
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.04)';
    c.fillRect(0, 0, w, 0.5);
    if (h >= 3) {
      screw(c, 2.2, h / 2);
      screw(c, w - 2.2, h / 2);
    }
  });
}

/** LED brightness and colour for a server right now. */
function statusLed(server: Server, now: number): { color: string; on: number } {
  switch (server.status) {
    case 'online': {
      // Worn servers alternate amber with their green (DESIGN §18.3).
      if (server.wear >= BALANCE.wear.failFrom && Math.floor(now / 600 + server.id) % 2) return { color: PALETTE.warn, on: 1 };
      // Activity flicker, out of phase per server.
      const k = hash2(server.id, Math.floor(now / 140)) % 100;
      return { color: PALETTE.ok, on: k < 18 ? 0.35 : 1 };
    }
    case 'restarting':
      return { color: PALETTE.warn, on: 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(now / 120)) };
    case 'repairing':
      return { color: PALETTE.warn, on: Math.floor(now / 500) % 2 ? 1 : 0.4 };
    case 'failed':
      return { color: PALETTE.bad, on: Math.floor(now / 250) % 2 ? 1 : 0.25 };
    case 'tripped':
      return { color: PALETTE.off, on: 0 };
  }
}

const STATUS_TINT: Partial<Record<ServerStatus, string>> = {
  failed: 'rgba(248,81,73,0.32)',
  tripped: 'rgba(0,0,0,0.45)',
  restarting: 'rgba(210,153,34,0.12)',
  repairing: 'rgba(210,153,34,0.2)',
};

/** Bay layout for a rack of `n` slots: unit height and gap. */
function bayLayout(n: number): { u: number; gap: number } {
  const gap = n > 8 ? 0.6 : n > 4 ? 0.9 : 1.2;
  return { u: (BAY.h - gap * (n - 1)) / n, gap };
}

/**
 * Everything static about a rack (cabinet, faceplates, status tints, badge) as one cached sprite,
 * keyed by its role and each slot's kind and status. Only LEDs and glows are drawn per frame.
 * The cache is dropped when it grows large, since statuses churn over a long game.
 */
const rackCache = new Map<string, HTMLCanvasElement>();
const RACK_CACHE_MAX = 600;

function rackSprite(role: Role, slots: readonly (Server | null)[], build: ServerBuild): HTMLCanvasElement {
  let key = `${role}:${build.cpu}.${build.mem}.${build.accel}.${build.psu}`;
  for (const s of slots) key += s ? `|${s.kind}:${s.status}` : '|-';
  let cv = rackCache.get(key);
  if (cv) return cv;
  if (rackCache.size >= RACK_CACHE_MAX) rackCache.clear();
  cv = document.createElement('canvas');
  cv.width = T * SPRITE_SCALE;
  cv.height = T * SPRITE_SCALE;
  const c = cv.getContext('2d');
  if (c) {
    c.scale(SPRITE_SCALE, SPRITE_SCALE);
    blit(c, cabinetSprite(role), 0, 0, T, T);
    const { u, gap } = bayLayout(slots.length);
    slots.forEach((server, i) => {
      const y = BAY.y + i * (u + gap);
      if (!server) {
        blit(c, blankSprite(u), BAY.x, y, BAY.w, u);
        return;
      }
      blit(c, faceSprite(server.kind, u, build), BAY.x, y, BAY.w, u);
      const tint = STATUS_TINT[server.status];
      if (tint) {
        c.fillStyle = tint;
        c.fillRect(BAY.x, y, BAY.w, u);
      }
    });
    if (role !== 'contracts') badge(c, role, CAB.x + CAB.w - 1, CAB.y + 3);
  }
  rackCache.set(key, cv);
  return cv;
}

const PUBLIC: ReadonlySet<Role> = new Set<Role>(['contracts', 'live']);

function drawRack(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, px: number, py: number): void {
  const role = rackRole(e);
  const slots = e.slots ?? [null, null, null, null];
  shadow(c, px + CAB.x, py + CAB.y, CAB.w, CAB.h);
  blit(c, rackSprite(role, slots, e.build ?? DEFAULT_BUILD), px, py, T, T);
  if (a.isOff(e.id)) {
    // Powered down for the sale: dark cabinet, no lights.
    rr(c, px + CAB.x, py + CAB.y, CAB.w, CAB.h, 3);
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.fill();
    return;
  }
  const { u, gap } = bayLayout(slots.length);
  const ledR = Math.min(1.3, u / 2.4);
  // Level of detail: halos and link LEDs only when they're big enough to see.
  const fine = a.detail >= 1;
  const link = fine && PUBLIC.has(role) && u >= 3;
  for (let i = 0; i < slots.length; i++) {
    const server = slots[i];
    if (!server || server.status === 'tripped') continue;
    const y = py + BAY.y + i * (u + gap) + u / 2;
    const x = px + BAY.x + BAY.w - 2.6;
    const s = statusLed(server, a.now);
    if (fine) led(c, x, y, ledR, s.color, s.on);
    else {
      c.fillStyle = s.on > 0.5 ? s.color : shade(s.color, -0.5);
      c.fillRect(x - ledR, y - ledR, ledR * 2, ledR * 2);
    }
    if (link && server.status === 'online') {
      const blink = hash2(server.id + 7, Math.floor(a.now / 90)) % 3 ? 1 : 0.3;
      led(c, x - 3.4, y, ledR * 0.8, PALETTE.coolHi, blink);
    }
  }
  // Racks building a game run flat out and glow warm at the foot of the cabinet.
  if (role === 'dev' && slots.some((x) => x?.status === 'online')) {
    const pulse = 0.5 + 0.5 * Math.sin(a.now / 400 + e.id);
    const prev = c.globalAlpha;
    c.globalAlpha = prev * (0.6 + 0.4 * pulse);
    blit(c, footGlow(role), px, py + T - 22, T, 22);
    c.globalAlpha = prev;
  }
  // Worn servers: an amber service badge on the cabinet's top-left corner (DESIGN §18.3).
  if (slots.some((x) => x !== null && x.status !== 'failed' && x.wear >= BALANCE.wear.failFrom)) wornBadge(c, px + CAB.x + 1, py + CAB.y + 1);
  // A leaking DDoS attack: public racks flash red.
  if (a.ddosLeak && PUBLIC.has(role) && Math.floor(a.now / 250) % 2 === 0) {
    rr(c, px + CAB.x, py + CAB.y, CAB.w, CAB.h, 3);
    c.fillStyle = 'rgba(248,81,73,0.28)';
    c.fill();
  }
}

/** A small amber tag with a wrench: "this rack needs a service". */
function wornBadge(c: CanvasRenderingContext2D, x: number, y: number): void {
  blit(c, sprite('worn-badge', 9, 9, (k) => {
    rr(k, 0.5, 0.5, 8, 8, 2);
    k.fillStyle = PALETTE.warn;
    k.fill();
    k.strokeStyle = '#1a1206';
    k.lineWidth = 1.3;
    k.lineCap = 'round';
    k.beginPath();
    k.moveTo(2.6, 6.4);
    k.lineTo(5.4, 3.6);
    k.stroke();
    k.beginPath();
    k.arc(5.9, 3.1, 1.3, 0, Math.PI * 2);
    k.stroke();
  }), x, y, 9, 9);
}

function footGlow(role: 'dev'): HTMLCanvasElement {
  return sprite(`foot:${role}`, T, 22, (k) => {
    const g = k.createRadialGradient(T / 2, 19, 1, T / 2, 19, 18);
    g.addColorStop(0, alpha(ROLE_COLORS[role], 0.4));
    g.addColorStop(1, alpha(ROLE_COLORS[role], 0));
    k.fillStyle = g;
    k.fillRect(0, 0, T, 22);
  });
}

// ---- Cooling ----

/** A fan: shroud, blades at `angle`, hub. */
function fan(c: CanvasRenderingContext2D, x: number, y: number, r: number, angle: number, blades: number, color: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = '#0a0e13';
  c.fill();
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.fillStyle = alpha(color, 0.85);
  for (let i = 0; i < blades; i++) {
    c.rotate((Math.PI * 2) / blades);
    c.beginPath();
    c.moveTo(0, 0);
    c.quadraticCurveTo(r * 0.55, -r * 0.45, r * 0.92, -r * 0.12);
    c.quadraticCurveTo(r * 0.6, r * 0.12, 0, 0);
    c.fill();
  }
  c.restore();
  c.beginPath();
  c.arc(x, y, r * 0.24, 0, Math.PI * 2);
  c.fillStyle = '#5a6573';
  c.fill();
  c.lineWidth = 1;
  c.strokeStyle = 'rgba(255,255,255,0.12)';
  c.beginPath();
  c.arc(x, y, r, Math.PI * 1.1, Math.PI * 1.9);
  c.stroke();
}

/** Grille bars over a fan. */
function grille(c: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  c.strokeStyle = 'rgba(160,175,190,0.25)';
  c.lineWidth = 0.6;
  for (let k = 1; k <= 3; k++) {
    c.beginPath();
    c.arc(x, y, (r * k) / 3.2, 0, Math.PI * 2);
    c.stroke();
  }
  c.beginPath();
  c.moveTo(x - r, y);
  c.lineTo(x + r, y);
  c.moveTo(x, y - r);
  c.lineTo(x, y + r);
  c.stroke();
}

function drawFanWall(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, px: number, py: number): void {
  const x0 = px + 4;
  const y0 = py + 4;
  const s = T - 8;
  shadow(c, x0, y0, s, s);
  blit(c, sprite('fanwall', T, T, (k) => {
    metalBox(k, 4, 4, T - 8, T - 8, 4);
    for (const [sx, sy] of [[7, 7], [T - 7, 7], [7, T - 7], [T - 7, T - 7]] as const) screw(k, sx, sy);
  }), px, py, T, T);
  fan(c, px + T / 2, py + T / 2, 16, a.fanAngle(e.id), 5, '#8fb8e8');
  grille(c, px + T / 2, py + T / 2, 16);
  coolGlow(c, px, py, a.coolLoad(e.id));
}

function coolGlow(c: CanvasRenderingContext2D, px: number, py: number, load: number): void {
  const glow = sprite('coolglow', T * 1.5, T * 1.5, (k) => {
    const g = k.createRadialGradient(T * 0.75, T * 0.75, 4, T * 0.75, T * 0.75, T * 0.75);
    g.addColorStop(0, 'rgba(56,139,253,0.18)');
    g.addColorStop(1, 'rgba(56,139,253,0)');
    k.fillStyle = g;
    k.fillRect(0, 0, T * 1.5, T * 1.5);
  });
  const prev = c.globalAlpha;
  c.globalAlpha = prev * (0.33 + 0.67 * load);
  blit(c, glow, px - T / 4, py - T / 4, T * 1.5, T * 1.5);
  c.globalAlpha = prev;
}

function drawCrac(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, px: number, py: number): void {
  shadow(c, px + 2, py + 2, T - 4, T - 4);
  blit(c, sprite('crac', T, T, (k) => {
    metalBox(k, 2, 2, T - 4, T - 4, 4, 0.04);
    // Return-air louvres down the left, a control strip on the right.
    k.fillStyle = 'rgba(0,0,0,0.55)';
    for (let i = 0; i < 9; i++) k.fillRect(5, 6 + i * 4, 7, 1.6);
    rr(k, T - 11, 6, 6, 14, 1.5);
    k.fillStyle = '#0d1117';
    k.fill();
    k.fillStyle = '#1f6feb';
    k.fillRect(T - 10, 8, 4, 3);
    k.fillStyle = 'rgba(255,255,255,0.08)';
    k.fillRect(5, T - 9, T - 10, 4);
  }), px, py, T, T);
  const ang = a.fanAngle(e.id);
  fan(c, px + 25, py + 17, 8.5, ang, 5, '#8fb8e8');
  fan(c, px + 25, py + 34, 8.5, -ang * 0.93, 5, '#8fb8e8');
  grille(c, px + 25, py + 17, 8.5);
  grille(c, px + 25, py + 34, 8.5);
  led(c, px + T - 8, py + 24, 1.2, PALETTE.ok, 1);
  coolGlow(c, px, py, a.coolLoad(e.id));
}

function drawChiller(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, px: number, py: number): void {
  shadow(c, px + 1, py + 1, T - 2, T - 2);
  blit(c, sprite('chiller', T, T, (k) => {
    metalBox(k, 1, 1, T - 2, T - 2, 6, -0.05);
    // Heat-exchanger fins around the fan, coolant pipes in two corners.
    k.strokeStyle = 'rgba(140,160,180,0.28)';
    k.lineWidth = 0.8;
    for (let i = 0; i < 24; i++) {
      const t = (i / 24) * Math.PI * 2;
      k.beginPath();
      k.moveTo(T / 2 + Math.cos(t) * 18.5, T / 2 + Math.sin(t) * 18.5);
      k.lineTo(T / 2 + Math.cos(t) * 22, T / 2 + Math.sin(t) * 22);
      k.stroke();
    }
    for (const [x, y, col] of [[6, 6, '#58a6ff'], [T - 6, T - 6, '#f0883e']] as const) {
      k.beginPath();
      k.arc(x, y, 3.2, 0, Math.PI * 2);
      k.fillStyle = col;
      k.fill();
      k.beginPath();
      k.arc(x, y, 1.5, 0, Math.PI * 2);
      k.fillStyle = '#0d1117';
      k.fill();
    }
  }), px, py, T, T);
  fan(c, px + T / 2, py + T / 2, 17, a.fanAngle(e.id), 7, '#a5d0ff');
  grille(c, px + T / 2, py + T / 2, 17);
  coolGlow(c, px, py, a.coolLoad(e.id));
}

// ---- Power ----

function drawPdu(c: CanvasRenderingContext2D, a: ArtCtx, px: number, py: number): void {
  shadow(c, px + 9, py + 4, T - 18, T - 8);
  blit(c, sprite('pdu', T, T, (k) => {
    // Cable stubs run off the bottom edge.
    k.strokeStyle = '#11161c';
    k.lineWidth = 2.2;
    k.lineCap = 'round';
    for (const x of [16, 22, 28, 34]) {
      k.beginPath();
      k.moveTo(x, T - 7);
      k.quadraticCurveTo(x + (x - 25) * 0.4, T - 2, x + (x - 25) * 0.9, T + 1);
      k.stroke();
    }
    metalBox(k, 9, 4, T - 18, T - 8, 3, 0.02);
    // Two columns of sockets.
    for (let r = 0; r < 4; r++) for (let col = 0; col < 2; col++) {
      const x = 14 + col * 11;
      const y = 15 + r * 7;
      rr(k, x, y, 8, 5, 1.2);
      k.fillStyle = '#0d1117';
      k.fill();
      k.fillStyle = '#3a4350';
      k.fillRect(x + 2, y + 1.5, 1, 2);
      k.fillRect(x + 5, y + 1.5, 1, 2);
    }
    rr(k, 13, 7, T - 26, 5, 1);
    k.fillStyle = '#0b1a10';
    k.fill();
  }), px, py, T, T);
  // Load meter.
  const w = (T - 28) * Math.min(1, a.powerLoad);
  c.fillStyle = a.powerLoad > 0.9 ? PALETTE.bad : a.powerLoad > 0.75 ? PALETTE.warn : PALETTE.ok;
  c.fillRect(px + 14, py + 8, w, 3);
}

function drawUps(c: CanvasRenderingContext2D, a: ArtCtx, px: number, py: number): void {
  shadow(c, px + 7, py + 5, T - 14, T - 10);
  blit(c, sprite('ups', T, T, (k) => {
    metalBox(k, 7, 5, T - 14, T - 10, 3, -0.03);
    rr(k, 12, 9, T - 24, 7, 1.2);
    k.fillStyle = '#0b1a10';
    k.fill();
    k.fillStyle = 'rgba(0,0,0,0.5)';
    for (let i = 0; i < 5; i++) k.fillRect(12, T - 13 + (i % 2) * 3, T - 24, 1);
  }), px, py, T, T);
  // Charge bars ripple gently: the batteries are floating at full charge.
  for (let i = 0; i < 5; i++) {
    const on = 0.55 + 0.45 * Math.sin(a.now / 500 - i * 0.7);
    c.fillStyle = alpha(PALETTE.ok, 0.4 + 0.6 * on);
    c.fillRect(px + 13 + i * 4.6, py + 20, 3.4, 12);
  }
  c.fillStyle = PALETTE.ok;
  c.font = '600 5px ui-monospace, Consolas, monospace';
  c.fillText('100%', px + 14, py + 14.5);
}

function drawSubstation(c: CanvasRenderingContext2D, px: number, py: number): void {
  shadow(c, px + 2, py + 2, T - 4, T - 4);
  blit(c, sprite('substation', T, T, (k) => {
    metalBox(k, 2, 2, T - 4, T - 4, 3, -0.12);
    // Radiator fins on both sides.
    k.fillStyle = '#1b2129';
    for (let i = 0; i < 8; i++) {
      k.fillRect(4, 8 + i * 4, 6, 2.2);
      k.fillRect(T - 10, 8 + i * 4, 6, 2.2);
    }
    // Transformer tank with three insulator bushings.
    rr(k, 12, 9, T - 24, T - 22, 3);
    k.fillStyle = '#2b333e';
    k.fill();
    for (const x of [17, 24, 31]) {
      for (let d = 0; d < 3; d++) {
        k.beginPath();
        k.ellipse(x, 14 + d * 3.2, 3 - d * 0.5, 1.3, 0, 0, Math.PI * 2);
        k.fillStyle = d % 2 ? '#a9b4c0' : '#d0d7de';
        k.fill();
      }
      k.fillStyle = '#e3b341';
      k.fillRect(x - 0.6, 10, 1.2, 2);
    }
    // Hazard stripes along the foot.
    k.save();
    rr(k, 4, T - 10, T - 8, 6, 1);
    k.clip();
    k.fillStyle = '#d29922';
    k.fillRect(4, T - 10, T - 8, 6);
    k.fillStyle = '#11161d';
    for (let x = -6; x < T; x += 6) {
      k.beginPath();
      k.moveTo(x, T - 4);
      k.lineTo(x + 3, T - 10);
      k.lineTo(x + 6, T - 10);
      k.lineTo(x + 3, T - 4);
      k.fill();
    }
    k.restore();
    // A small bolt on the tank.
    k.fillStyle = '#d29922';
    k.beginPath();
    k.moveTo(26, 25);
    k.lineTo(21, 32);
    k.lineTo(24, 32);
    k.lineTo(22, 37);
    k.lineTo(28, 29);
    k.lineTo(25, 29);
    k.closePath();
    k.fill();
  }), px, py, T, T);
}

/** v0.8 Battery Bank: a cabinet of cells with a charge gauge; it pulses green charging, amber discharging. */
function drawBattery(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, px: number, py: number): void {
  shadow(c, px + 6, py + 4, T - 12, T - 8);
  blit(c, sprite('battery', T, T, (k) => {
    metalBox(k, 6, 4, T - 12, T - 8, 3, -0.05);
    // Three cell modules with terminals.
    for (let i = 0; i < 3; i++) {
      const x = 10 + i * 9.5;
      rr(k, x, 9, 7.5, 18, 1.5);
      k.fillStyle = '#1a2a22';
      k.fill();
      k.fillStyle = '#9aa5b1';
      k.fillRect(x + 2.5, 7.5, 2.5, 1.5);
    }
    // Gauge window.
    rr(k, 10, T - 17, T - 20, 7, 1.5);
    k.fillStyle = '#0b1a10';
    k.fill();
  }), px, py, T, T);
  if (a.isOff(e.id)) return;
  const { fill, mode } = a.battery;
  const colour = mode === 'discharging' ? PALETTE.amber : PALETTE.ok;
  const pulse = mode === 'idle' ? 0.75 : 0.55 + 0.45 * Math.sin(a.now / 260);
  c.fillStyle = alpha(colour, pulse);
  c.fillRect(px + 11, py + T - 16, (T - 22) * Math.max(0, Math.min(1, fill)), 5);
  // Each cell shows its share of the charge as a lit band.
  for (let i = 0; i < 3; i++) {
    const lit = Math.max(0, Math.min(1, fill * 3 - i));
    if (lit <= 0) continue;
    c.fillStyle = alpha(colour, 0.25 + 0.35 * lit * pulse);
    c.fillRect(px + 11 + i * 9.5, py + 10 + 16 * (1 - lit), 5.5, 16 * lit);
  }
  led(c, px + T - 10, py + 7, 0.9, mode === 'idle' ? PALETTE.coolHi : colour, mode === 'idle' ? 0.6 : pulse);
}

// ---- v0.9 network (DESIGN §23.1) ----

/** One colour per cluster, picked by its id so it stays put while the cluster's first rack does. */
const CLUSTER_COLORS = ['#58a6ff', '#3fb950', '#e3b341', '#bc8cff', '#ff7b72', '#39c5cf', '#f778ba', '#d29922'];

export function clusterColor(id: number): string {
  return CLUSTER_COLORS[hash2(id, 7) % CLUSTER_COLORS.length] ?? '#58a6ff';
}

/** Network Switch: a low 1U box with two rows of port LEDs that blink while cables carry traffic. */
function drawNetSwitch(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, px: number, py: number): void {
  shadow(c, px + 6, py + 14, T - 12, T - 26);
  blit(c, sprite('netSwitch', T, T, (k) => {
    metalBox(k, 6, 14, T - 12, T - 26, 3, -0.02);
    for (let r = 0; r < 2; r++)
      for (let i = 0; i < 3; i++) {
        rr(k, 10 + i * 10, 17 + r * 6, 7, 4, 0.8);
        k.fillStyle = '#0d1117';
        k.fill();
      }
    k.fillStyle = 'rgba(255,255,255,0.12)';
    k.fillRect(T - 13, 18, 3, 9);
  }), px, py, T, T);
  if (a.isOff(e.id)) return;
  for (let r = 0; r < 2; r++)
    for (let i = 0; i < 3; i++) {
      const port = r * 3 + i;
      const used = port < a.portsUsed(e.id);
      const on = used ? (hash2(e.id * 7 + port, Math.floor(a.now / 120)) % 3 ? 1 : 0.25) : 0;
      if (used) led(c, px + 13.5 + i * 10, py + 19 + r * 6, 0.8, PALETTE.ok, on);
    }
}

// ---- Security ----

function drawFirewall(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, px: number, py: number): void {
  shadow(c, px + 5, py + 9, T - 10, T - 18);
  blit(c, sprite('firewall', T, T, (k) => {
    metalBox(k, 5, 9, T - 10, T - 18, 3, -0.04);
    // Brick face.
    k.save();
    rr(k, 8, 12, T - 16, 15, 1.5);
    k.clip();
    k.fillStyle = '#163156';
    k.fillRect(8, 12, T - 16, 15);
    k.strokeStyle = '#0d1d33';
    k.lineWidth = 1;
    for (let r = 0; r < 3; r++) {
      const y = 12 + r * 5;
      k.beginPath();
      k.moveTo(8, y + 0.5);
      k.lineTo(T - 8, y + 0.5);
      k.stroke();
      for (let x = 8 + (r % 2 ? 4 : 0); x < T - 8; x += 8) {
        k.beginPath();
        k.moveTo(x + 0.5, y);
        k.lineTo(x + 0.5, y + 5);
        k.stroke();
      }
    }
    k.restore();
    // Port row.
    for (let i = 0; i < 6; i++) {
      rr(k, 9 + i * 5, T - 18, 4, 4, 0.8);
      k.fillStyle = '#0d1117';
      k.fill();
    }
  }), px, py, T, T);
  if (a.isOff(e.id)) return;
  for (let i = 0; i < 6; i++) {
    const on = hash2(e.id * 13 + i, Math.floor(a.now / (a.ddosActive ? 60 : 160))) % 3 ? 1 : 0.2;
    led(c, px + 11 + i * 5, py + T - 13, 0.8, a.ddosActive ? PALETTE.coolHi : PALETTE.ok, on);
  }
  if (a.ddosActive) {
    // A shield arc pulses while it soaks up an attack.
    const p = 0.5 + 0.5 * Math.sin(a.now / 150);
    c.strokeStyle = `rgba(88,166,255,${(0.35 + 0.4 * p).toFixed(3)})`;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(px + T / 2, py + T / 2 + 6, 21 + p * 2, Math.PI * 1.1, Math.PI * 1.9);
    c.stroke();
  }
}

// ---- v2.0 the Basement kit (DESIGN §25.4): a wire shelf of tower PCs, and a box fan ----

/** Tower case colours: a mismatched second-hand collection, picked per server. */
const TOWER_CASES = ['#1f2329', '#2c3038', '#cfc8bb', '#3a2f2a', '#23303a'];
const SHELF_TOWER = { w: 10.5, h: 27, gap: 1.6, y: 13 };

function shelfFrame(): HTMLCanvasElement {
  return sprite('shelf-frame', T, T, (k) => {
    // Two chrome posts and the wire deck the towers stand on; a top shelf with clutter.
    k.fillStyle = '#7d8793';
    k.fillRect(4, 3, 2, T - 6);
    k.fillRect(T - 6, 3, 2, T - 6);
    k.fillStyle = '#5b6470';
    k.fillRect(4, T - 7, T - 8, 2.2);
    k.fillRect(4, 9, T - 8, 1.6);
    k.strokeStyle = 'rgba(160,172,186,0.35)';
    k.lineWidth = 0.5;
    for (let x = 7; x < T - 6; x += 3) {
      k.beginPath();
      k.moveTo(x, T - 7);
      k.lineTo(x, T - 4.8);
      k.stroke();
    }
    // A coil of cable and a router on the top shelf.
    k.fillStyle = '#11161c';
    rr(k, 8, 4.5, 12, 4.4, 1);
    k.fill();
    k.strokeStyle = '#3d4652';
    k.lineWidth = 0.9;
    k.beginPath();
    k.arc(T - 14, 6.6, 2.6, 0, Math.PI * 2);
    k.stroke();
  });
}

function towerSprite(server: Server, role: Role): HTMLCanvasElement {
  const color = TOWER_CASES[hash2(server.id, 11) % TOWER_CASES.length] ?? TOWER_CASES[0] ?? '#222';
  const { w, h } = SHELF_TOWER;
  return sprite(`tower:${color}:${server.status}:${role}`, w, h, (k) => {
    k.fillStyle = vGrad(k, 0, h, [
      [0, shade(color, 0.14)],
      [1, shade(color, -0.12)],
    ]);
    rr(k, 0, 0, w, h, 1.4);
    k.fill();
    // Front bezel: a drive bay, vents and the power button.
    k.fillStyle = 'rgba(0,0,0,0.45)';
    k.fillRect(1.6, 3, w - 3.2, 2.2);
    for (let y = 9; y < h - 4; y += 2.2) k.fillRect(2.2, y, w - 4.4, 0.8);
    k.fillStyle = 'rgba(255,255,255,0.12)';
    k.fillRect(0.6, 0.6, w - 1.2, 0.6);
    if (role !== 'contracts') {
      k.fillStyle = alpha(ROLE_COLORS[role], 0.9);
      k.fillRect(0.8, h - 1.8, w - 1.6, 1);
    }
    const tint = STATUS_TINT[server.status];
    if (tint) {
      k.fillStyle = tint;
      rr(k, 0, 0, w, h, 1.4);
      k.fill();
    }
  });
}

function drawShelf(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, px: number, py: number): void {
  const role = rackRole(e);
  const slots = e.slots ?? [null, null, null];
  shadow(c, px + 4, py + 4, T - 8, T - 8);
  blit(c, shelfFrame(), px, py, T, T);
  const { w, h, gap, y } = SHELF_TOWER;
  const x0 = px + (T - (slots.length * w + (slots.length - 1) * gap)) / 2;
  slots.forEach((server, i) => {
    const x = x0 + i * (w + gap);
    if (!server) {
      c.strokeStyle = 'rgba(140,152,166,0.18)';
      c.setLineDash([1.5, 1.5]);
      c.strokeRect(x + 0.5, py + y + 0.5, w - 1, h - 1);
      c.setLineDash([]);
      return;
    }
    blit(c, towerSprite(server, role), x, py + y, w, h);
    if (a.isOff(e.id) || server.status === 'tripped') return;
    const s = statusLed(server, a.now);
    led(c, x + w / 2, py + y + 7.4, 0.9, s.color, s.on);
  });
  if (role !== 'contracts') badge(c, role, px + T - 7, py + 8);
  if (slots.some((x) => x !== null && x.status !== 'failed' && x.wear >= BALANCE.wear.failFrom)) wornBadge(c, px + 3, py + 3);
  if (a.ddosLeak && PUBLIC.has(role) && Math.floor(a.now / 250) % 2 === 0) {
    c.fillStyle = 'rgba(248,81,73,0.25)';
    c.fillRect(px + 4, py + 3, T - 8, T - 6);
  }
}

function drawBoxFan(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, px: number, py: number): void {
  const s = T - 14;
  const x0 = px + 7;
  const y0 = py + 7;
  shadow(c, x0, y0, s, s);
  blit(c, sprite('boxfan', T, T, (k) => {
    rr(k, 7, 7, T - 14, T - 14, 3);
    k.fillStyle = vGrad(k, 7, T - 7, [
      [0, '#e6e1d6'],
      [1, '#b9b2a4'],
    ]);
    k.fill();
    k.fillStyle = 'rgba(0,0,0,0.25)';
    k.fillRect(T - 14, T - 12, 4, 2.4); // the speed dial
  }), px, py, T, T);
  fan(c, px + T / 2, py + T / 2, 12, a.fanAngle(e.id) * 1.4, 3, '#9aa4b1');
  grille(c, px + T / 2, py + T / 2, 12);
  coolGlow(c, px, py, a.coolLoad(e.id) * 0.6);
}

// ---- Entry point ----

export function drawEntityArt(c: CanvasRenderingContext2D, e: Entity, a: ArtCtx, alphaMul: number): void {
  const px = e.x * T;
  const py = e.y * T;
  c.save();
  c.globalAlpha = alphaMul;
  switch (e.kind) {
    case 'rack':
      drawRack(c, e, a, px, py);
      break;
    case 'shelf':
      drawShelf(c, e, a, px, py);
      break;
    case 'boxFan':
      drawBoxFan(c, e, a, px, py);
      break;
    case 'fanWall':
      drawFanWall(c, e, a, px, py);
      break;
    case 'crac':
      drawCrac(c, e, a, px, py);
      break;
    case 'chiller':
      drawChiller(c, e, a, px, py);
      break;
    case 'pdu':
      drawPdu(c, a, px, py);
      break;
    case 'ups':
      drawUps(c, a, px, py);
      break;
    case 'substation':
      drawSubstation(c, px, py);
      break;
    case 'firewall':
      drawFirewall(c, e, a, px, py);
      break;
    case 'battery':
      drawBattery(c, e, a, px, py);
      break;
    case 'netSwitch':
      drawNetSwitch(c, e, a, px, py);
      break;
  }
  c.restore();
}

// ---- Build menu thumbnails ----

const thumbs = new Map<EntityKind, string>();

/** A PNG data URL of `kind` drawn with the room art, for the build menu (DESIGN §14.6). */
export function entityThumb(kind: EntityKind): string {
  let url = thumbs.get(kind);
  if (url === undefined) {
    const cv = document.createElement('canvas');
    const px = 2;
    cv.width = T * px;
    cv.height = T * px;
    const c = cv.getContext('2d');
    if (c) {
      c.scale(px, px);
      const demo: Entity =
        kind === 'rack'
          ? { id: 1, kind, x: 0, y: 0, slots: [
              { id: 2, kind: 'pro', status: 'online', timer: 0, wear: 0 },
              { id: 3, kind: 'basic', status: 'online', timer: 0, wear: 0 },
              { id: 4, kind: 'basic', status: 'online', timer: 0, wear: 0 },
              null,
            ] }
          : kind === 'shelf'
            ? { id: 1, kind, x: 0, y: 0, slots: [
                { id: 2, kind: 'tower', status: 'online', timer: 0, wear: 0 },
                { id: 5, kind: 'tower', status: 'online', timer: 0, wear: 0 },
                null,
              ] }
            : { id: 1, kind, x: 0, y: 0 };
      drawEntityArt(c, demo, STILL, 1);
    }
    url = cv.toDataURL();
    thumbs.set(kind, url);
  }
  return url;
}
