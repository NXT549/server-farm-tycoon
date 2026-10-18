// Lightweight particles over the room (DESIGN §15.6): smoke from failed servers, sparks when
// servers trip, mist from CRACs and Chillers, heat shimmer over hot racks. Particles live in a
// fixed pool, so effects never allocate. Render-only: reads GameState, never writes it.
import { BALANCE } from '../balance';
import type { GameState } from '../state';
import { T, hash2 } from './art';

type Kind = 'smoke' | 'spark' | 'mist' | 'shimmer';

interface Particle {
  live: boolean;
  kind: Kind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  seed: number;
}

const MAX = 420;
const pool: Particle[] = Array.from({ length: MAX }, () => ({ live: false, kind: 'smoke', x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1, seed: 0 }));
let cursor = 0;
/** Render-side noise source (art only, so it doesn't need the sim's seeded RNG). */
let noise = 1;

function rand(): number {
  noise = hash2(noise, 0x9e3779b9) || 1;
  return (noise % 10000) / 10000;
}

function spawn(kind: Kind, x: number, y: number, vx: number, vy: number, life: number, size: number): void {
  // Overwrite the oldest slot when the pool is full; effects are cosmetic.
  const p = pool[cursor]!;
  cursor = (cursor + 1) % MAX;
  p.live = true;
  p.kind = kind;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.age = 0;
  p.life = life;
  p.size = size;
  p.seed = rand() * 1000;
}

/** Servers seen tripped last frame, so a new trip throws sparks once. */
let tripped = new Set<number>();
let seen = new Set<number>();
/** Fractional emission carried between frames, per emitter key. */
const carry = new Map<string, number>();

function emit(key: string, perSecond: number, dt: number): number {
  const v = (carry.get(key) ?? 0) + perSecond * dt;
  const n = Math.floor(v);
  carry.set(key, v - n);
  return n;
}

/** A burst of `n` sparks at a world point (the sale cinematic's power-down, DESIGN §17.3). */
export function sparkBurst(x: number, y: number, n: number): void {
  for (let i = 0; i < n; i++) {
    const a = rand() * Math.PI * 2;
    const v = 30 + rand() * 60;
    spawn('spark', x + (rand() - 0.5) * 14, y + (rand() - 0.5) * 18, Math.cos(a) * v, Math.sin(a) * v - 25, 0.3 + rand() * 0.3, 1);
  }
}

/** Spawns this frame's particles from the state and moves the live ones. `dt` in seconds. */
export function updateParticles(s: GameState, dt: number, coolLoad: (id: number) => number): void {
  const H = BALANCE.heat;
  seen.clear();
  for (const e of s.entities) {
    const cx = e.x * T + T / 2;
    const cy = e.y * T + T / 2;
    if (e.slots) {
      const temp = s.temps[e.y * s.roomCols + e.x] ?? H.ambient;
      let failed = 0;
      for (const sv of e.slots) {
        if (!sv) continue;
        if (sv.status === 'failed') failed++;
        if (sv.status === 'tripped') {
          seen.add(sv.id);
          if (!tripped.has(sv.id)) {
            for (let i = 0; i < 9; i++) {
              const a = rand() * Math.PI * 2;
              const v = 40 + rand() * 70;
              spawn('spark', cx + (rand() - 0.5) * 16, cy + (rand() - 0.5) * 20, Math.cos(a) * v, Math.sin(a) * v - 20, 0.35 + rand() * 0.3, 1);
            }
          }
        }
      }
      for (let i = emit(`smoke:${e.id}`, failed * 2.2, dt); i > 0; i--) {
        spawn('smoke', cx + (rand() - 0.5) * 18, cy - 6, (rand() - 0.5) * 6, -12 - rand() * 8, 1.8 + rand(), 3 + rand() * 2);
      }
      if (temp > H.warn) {
        const k = Math.min(1, (temp - H.warn) / (H.crit - H.warn));
        for (let i = emit(`shim:${e.id}`, 2 + 6 * k, dt); i > 0; i--) {
          spawn('shimmer', cx + (rand() - 0.5) * 26, cy + 6, 0, -14 - rand() * 10, 1.1 + rand() * 0.6, 2 + 2 * k);
        }
      }
    } else if (e.kind === 'crac' || e.kind === 'chiller') {
      const load = coolLoad(e.id);
      const reach = e.kind === 'chiller' ? 34 : 24;
      for (let i = emit(`mist:${e.id}`, 3 + 7 * load, dt); i > 0; i--) {
        const a = rand() * Math.PI * 2;
        const v = reach * (0.6 + rand() * 0.6);
        spawn('mist', cx + Math.cos(a) * 8, cy + Math.sin(a) * 8, Math.cos(a) * v, Math.sin(a) * v, 1 + rand() * 0.6, 1.5 + rand() * 1.5);
      }
    }
  }
  [tripped, seen] = [seen, tripped];

  for (const p of pool) {
    if (!p.live) continue;
    p.age += dt;
    if (p.age >= p.life) {
      p.live = false;
      continue;
    }
    if (p.kind === 'spark') p.vy += 160 * dt; // falls back to the floor
    if (p.kind === 'mist') {
      p.vx *= 1 - 1.6 * dt;
      p.vy *= 1 - 1.6 * dt;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
  }
}

/** Draws the live particles in world space. */
export function drawParticles(c: CanvasRenderingContext2D, now: number): void {
  for (const p of pool) {
    if (!p.live) continue;
    const k = Math.min(1, Math.max(0, p.age / p.life));
    switch (p.kind) {
      case 'smoke': {
        const r = p.size * (1 + 2.2 * k);
        c.fillStyle = `rgba(40,44,52,${(0.55 * (1 - k)).toFixed(3)})`;
        c.beginPath();
        c.arc(p.x + Math.sin(now / 400 + p.seed) * 3 * k, p.y, r, 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'spark': {
        c.strokeStyle = k < 0.5 ? `rgba(255,236,150,${(1 - k).toFixed(3)})` : `rgba(121,192,255,${(1 - k).toFixed(3)})`;
        c.lineWidth = 1.2;
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
        c.stroke();
        break;
      }
      case 'mist': {
        c.fillStyle = `rgba(200,225,255,${(0.32 * (1 - k) * Math.min(1, k * 5)).toFixed(3)})`;
        c.beginPath();
        c.arc(p.x, p.y, p.size * (1 + k), 0, Math.PI * 2);
        c.fill();
        break;
      }
      case 'shimmer': {
        const wob = Math.sin(now / 90 + p.seed) * 2.5;
        c.strokeStyle = `rgba(255,140,60,${(0.28 * Math.sin(Math.PI * k)).toFixed(3)})`;
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(p.x - p.size + wob, p.y);
        c.quadraticCurveTo(p.x + wob * 0.3, p.y - p.size * 1.6, p.x + p.size - wob, p.y - p.size * 2.4);
        c.stroke();
        break;
      }
    }
  }
}

/** Drops every particle (a new company starts with a clean room). */
export function clearParticles(): void {
  for (const q of pool) q.live = false;
  tripped.clear();
  carry.clear();
}

/** Live particle count (DEV FPS readout). */
export function particleCount(): number {
  let n = 0;
  for (const p of pool) if (p.live) n++;
  return n;
}
