// The effects layer (V23 M112, decision UI7, DESIGN §29; restyled in M119, DESIGN §30.5): life in the room, drawn
// over the machines. What the tick reports (store.onTick, wired in app/ui/Stage.tsx) and what stands in the room
// feed two fixed pools of particles, so the layer never grows and never allocates a particle while it runs: when a
// pool is full its oldest gives way (the effects are cosmetic).
//   - Income: each cluster's "+$" every few seconds, summed from its `income` events, rising from its racks in turn.
//   - Completions: a finished contract's bonus, in gold, over the rack it ran on.
//   - Script markers: the script's icon pops over each holder its run worked on (script.ran's `at`), in a bubble, so
//     the room shows automation at work, not only the Log.
//   - Trouble and air, after src/render/particles.ts, as soft round particles: sparks when a server fails, smoke over
//     a holder with a failed server until it is repaired, mist from CRACs and Chillers, shimmer over racks above the
//     heat's warn line.
// Positions are world pixels (BALANCE.room.tilePx a tile); text and bubbles are drawn in screen space, the same size
// at every zoom. Off under Reduced motion and while the frame clock is frozen (the screenshot baselines): nothing
// spawns and nothing draws. Presentation only: it reads the game and never changes it (CLAUDE.md rule 4), and its
// noise is a hash, not Math.random (rule 2).
import { BALANCE } from '../../../content/index';
import { clusterOf, derive, type Entity, type Game, type GameEvent } from '../../../core/index';
import { drawingOf, ICON_GRID, type IconId } from '../../icons/index';
import { SCRIPT_ICON } from '../../icons/maps';
import { formatMoney, formatPlain } from '../../text/format';
import { ctxOf, glowOf, HALF_T, label, surface, T, type Ctx2D, type Frame, type Surface } from '../frame';
import { hash2 } from '../noise';

const MS_PER_SECOND = 1000; // unit conversion, not a tunable
const HALF = 0.5;
const TAU = 2 * Math.PI;
const UINT32 = 2 ** 32;
/** The effects were tuned at 16 units a tile; this keeps their feel at the room's world pixels. */
const S = T / 16;

/** The air (smoke, mist, shimmer) and the news (sparks, floaters, markers) have a pool each. */
const AIR_MAX = 256;
const NEWS_MAX = 96;

/** A cluster's income shows once in this many seconds of real time, summed; smaller sums are not shown. */
export const INCOME_EVERY_S = 3;
const INCOME_MIN = 0.01;
/** A floater's colour: income green, a bonus gold (the console's --good and --gold). */
export const INCOME_COLOUR = '#3fb950';
export const BONUS_COLOUR = '#e3b341';

/** Floaters rise this many CSS pixels over their life, and fade over the last part of it. */
const FLOAT_S = 1.8;
const FLOAT_RISE = 26;
const BONUS_S = 2.6;
const BONUS_RISE = 34;
/** A bonus starts this much higher than an income floater (CSS pixels), so the two don't cover each other. */
const BONUS_LIFT = 16;
const FADE_FROM = 0.6;
const FLOAT_SIZE = 13;

/** A marker pops up this many CSS pixels in its first moment, then holds. */
const MARK_S = 1.4;
const MARK_POP_S = 0.15;
const MARK_POP = 6;
/** Its bubble: the icon this big, inset this far, a tail this tall pointing at the holder (CSS pixels). */
const MARK_ICON = 16;
const BUBBLE_PAD = 4;
const BUBBLE_TAIL = 5;
const BUBBLE_FILL = '#18212c';
const BUBBLE_EDGE = '#3d4b5c';
const BUBBLE_INK = '#e6edf3';

/** Sparks a failed server throws. */
export const SPARKS = 12;
const SPARK_S = 0.4;
const SPARK_S_MORE = 0.3;
const SPARK_V = 25 * S;
const SPARK_V_MORE = 40 * S;
const SPARK_UP = 12 * S;
const SPARK_SPREAD = 6 * S;
const GRAVITY = 70 * S;
/** A spark's tail: where it was this long ago. */
const TRAIL_S = 0.04;

/** Puffs a second for each failed server. */
const SMOKE_PER_FAILED = 3;
const SMOKE_S = 1.8;
const SMOKE_S_MORE = 1;
const SMOKE_UP = 6 * S;
const SMOKE_UP_MORE = 4 * S;
const SMOKE_DRIFT = 2 * S;
const SMOKE_SPREAD = 8 * S;
const SMOKE_ALPHA = 0.5;
const SMOKE_SIZE = 7 * S;
const SMOKE_GROW = 9 * S;
const SMOKE_SWAY = 1.5 * S;
const SMOKE_SWAY_MS = 400;

const MIST_PER_S: Readonly<Record<'crac' | 'chiller', number>> = { crac: 3, chiller: 5 };
const MIST_S = 1;
const MIST_S_MORE = 0.6;
const MIST_V = 6 * S;
const MIST_V_MORE = 6 * S;
const MIST_DRAG = 1.6;
const MIST_ALPHA = 0.55;
const MIST_SIZE = 4 * S;
/** How quickly mist fades in (the share of its life). */
const MIST_IN = 0.2;

const SHIMMER_PER_S = 2;
const SHIMMER_PER_S_HOT = 6;
const SHIMMER_S = 1;
const SHIMMER_S_MORE = 0.5;
const SHIMMER_UP = 8 * S;
const SHIMMER_UP_MORE = 6 * S;
const SHIMMER_SPREAD = 10 * S;
const SHIMMER_ALPHA = 0.45;
const SHIMMER_SIZE = 3 * S;
const SHIMMER_WOBBLE = 1.5 * S;
const SHIMMER_WOBBLE_MS = 90;

/** Gap between a machine's tile and what floats over it, in world pixels. */
const GAP = 2;

/** DEV fill (the frame budget): particles that outlive the measurement. */
const FILL_LIFE_S = 60;
const FILL_TEXT = '+$1,234';
const FILL_ICON: IconId = 'wrench';
/** Seeds span this many units: they only phase a sway or a wobble. */
const SEED_SPAN = 1000;
/** The noise's step (the golden ratio's 32-bit fraction, as src/render/particles.ts used). */
const NOISE_SALT = 0x9e3779b9;

const THOUSAND = 1000;
const MILLION = 1_000_000;
/** Under this, a floater shows cents; from TEN_K, thousands. */
const CENTS_BELOW = 10;
const TEN_K = 10 * THOUSAND;
const ONE_DECIMAL = 1;
const TWO_DECIMALS = 2;

type Kind = 'smoke' | 'mist' | 'shimmer' | 'spark' | 'float' | 'mark';

interface Particle {
  live: boolean;
  kind: Kind;
  /** In world pixels; velocity in world pixels a second. A floater's and a marker's x is its centre. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds lived, and to live. */
  age: number;
  life: number;
  size: number;
  seed: number;
  /** A floater's text, colour, rise and lift (CSS pixels), a marker's icon. */
  text: string;
  colour: string;
  rise: number;
  lift: number;
  icon: IconId;
}

const blank = (): Particle => ({ live: false, kind: 'mist', x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1, seed: 0, text: '', colour: INCOME_COLOUR, rise: 0, lift: 0, icon: FILL_ICON });

/** A fixed ring of particles: a new one takes the slot after the last, which is the oldest. */
class Pool {
  readonly items: Particle[];
  private cursor = 0;

  constructor(size: number) {
    this.items = Array.from({ length: size }, blank);
  }

  take(): Particle {
    // The cursor stays below the length, which never changes, so the fallback is never made.
    const p = this.items[this.cursor] ?? blank();
    this.cursor = (this.cursor + 1) % this.items.length;
    return p;
  }

  clear(): void {
    for (const p of this.items) p.live = false;
  }
}

/**
 * A floater's amount: cents under $10, whole dollars to $10,000, then thousands, and from a million the big-number
 * format (the room is small: "+$1.23M", "+$4.56e9" in scientific).
 */
export function floatText(n: number): string {
  if (n < CENTS_BELOW) return `+${formatMoney(n, TWO_DECIMALS)}`;
  if (n < TEN_K) return `+${formatMoney(n)}`;
  if (n < MILLION) return `+$${(n / THOUSAND).toFixed(ONE_DECIMAL)}K`;
  return `+${formatMoney(n)}`;
}

const BUBBLE_R = 6;

/** A rounded box with a tail under it pointing down at (tipX, its bottom + tail), as one path. */
function bubble(c: Ctx2D, x: number, y: number, w: number, h: number, r: number, tipX: number, tail: number): void {
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  c.lineTo(x + w, y + h - r);
  c.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  c.lineTo(tipX + tail, y + h);
  c.lineTo(tipX, y + h + tail);
  c.lineTo(tipX - tail, y + h);
  c.lineTo(x + r, y + h);
  c.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  c.lineTo(x, y + r);
  c.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  c.closePath();
}

/** How faded a floater or a marker is: whole, then fading over its last part. */
const fadeOf = (k: number): number => (k < FADE_FROM ? 1 : Math.max(0, 1 - (k - FADE_FROM) / (1 - FADE_FROM)));

/** A soft puff of smoke: a grey disc fading out to its edge, made once. Grey, not dark: it rises over a dark floor. */
let puff: Surface | null = null;
const PUFF_PX = 48;
function puffOf(): Surface {
  if (!puff) {
    puff = surface(PUFF_PX, PUFF_PX);
    const c = ctxOf(puff);
    const h = PUFF_PX / 2;
    const g = c.createRadialGradient(h, h, 0, h, h, h);
    g.addColorStop(0, 'rgba(150,158,170,0.85)');
    g.addColorStop(0.55, 'rgba(120,128,140,0.4)');
    g.addColorStop(1, 'rgba(120,128,140,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, PUFF_PX, PUFF_PX);
  }
  return puff;
}

const MIST_TINT = '#bfefff';
const SHIMMER_TINT = '#ffb347';
const SPARK_HOT = '#fff2b0';
const SPARK_COOL = '#ff7849';

/** An icon's three layers as Path2D in its 24-unit grid, made once per icon. */
const iconPaths = new Map<IconId, { line: Path2D | null; wash: Path2D | null; solid: Path2D | null }>();
function iconPathsOf(id: IconId): { line: Path2D | null; wash: Path2D | null; solid: Path2D | null } {
  let p = iconPaths.get(id);
  if (!p) {
    const d = drawingOf(id);
    p = { line: d.line ? new Path2D(d.line) : null, wash: d.wash ? new Path2D(d.wash) : null, solid: d.solid ? new Path2D(d.solid) : null };
    iconPaths.set(id, p);
  }
  return p;
}

/** Draws an icon `px` CSS pixels square with its top-left at CSS (x, y), in `colour` (the frame's dpr applies). */
export function drawIcon(f: Frame, id: IconId, x: number, y: number, px: number, colour: string): void {
  const c = f.c;
  const s = (px / ICON_GRID) * f.dpr;
  c.setTransform(s, 0, 0, s, x * f.dpr, y * f.dpr);
  const p = iconPathsOf(id);
  c.fillStyle = colour;
  c.strokeStyle = colour;
  if (p.wash) {
    c.globalAlpha *= 0.18;
    c.fill(p.wash, 'evenodd');
    c.globalAlpha /= 0.18;
  }
  if (p.line) {
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    c.stroke(p.line);
  }
  if (p.solid) c.fill(p.solid);
  f.screen();
}

export class Fx {
  private enabled = true;
  private readonly air = new Pool(AIR_MAX);
  private readonly news = new Pool(NEWS_MAX);
  /** Cluster id → income since its last floater, and how many it has shown (which rack the next rises from). */
  private readonly income = new Map<number, number>();
  private readonly turn = new Map<number, number>();
  /** Contract → where it ran as of the last tick: a completed contract has left the list by the time it reports. */
  private readonly hosts = new Map<number, number | null>();
  private sinceIncome = 0;
  private noise = 1;

  /** Whether the effects play (Reduced motion and a frozen clock turn them off, and empty the pools). */
  get on(): boolean {
    return this.enabled;
  }

  set on(v: boolean) {
    if (!v && this.enabled) this.clear();
    this.enabled = v;
  }

  /** Particles alive now. */
  get live(): number {
    let n = 0;
    for (const p of this.air.items) if (p.live) n += 1;
    for (const p of this.news.items) if (p.live) n += 1;
    return n;
  }

  /** The pools' fixed size. */
  get size(): number {
    return this.air.items.length + this.news.items.length;
  }

  /** What is alive now, kind by kind, with the floaters (centred on x) and the markers, in their slots' order (tests). */
  census(): { kinds: Record<Kind, number>; floats: { text: string; colour: string; x: number }[]; marks: { icon: IconId; x: number }[] } {
    const kinds: Record<Kind, number> = { smoke: 0, mist: 0, shimmer: 0, spark: 0, float: 0, mark: 0 };
    const floats: { text: string; colour: string; x: number }[] = [];
    const marks: { icon: IconId; x: number }[] = [];
    for (const pool of [this.air, this.news]) {
      for (const p of pool.items) {
        if (!p.live) continue;
        kinds[p.kind] += 1;
        if (p.kind === 'float') floats.push({ text: p.text, colour: p.colour, x: p.x });
        if (p.kind === 'mark') marks.push({ icon: p.icon, x: p.x });
      }
    }
    return { kinds, floats, marks };
  }

  clear(): void {
    this.air.clear();
    this.news.clear();
    this.income.clear();
    this.sinceIncome = 0;
  }

  /** One tick's events (store.onTick), or a command's (store.onCommand: a milestone). */
  feed(g: Game, events: readonly GameEvent[]): void {
    if (this.enabled) {
      for (const e of events) {
        if (e.t === 'income') this.earn(g, e.rack, e.amount);
        else if (e.t === 'contract.completed') this.completed(g, e.contract, e.bonus);
        else if (e.t === 'server.failed') this.sparks(e.x * T + HALF_T, e.y * T + HALF_T);
        else if (e.t === 'script.ran') for (const t of e.at) this.mark(t.x, t.y, SCRIPT_ICON[e.script]);
        else if (e.t === 'milestone') this.milestone(g, e.rack, e.mult);
      }
    }
    this.hosts.clear();
    for (const c of g.world.contracts.active) this.hosts.set(c.id, c.host);
  }

  /** Before a frame is drawn: what the room gives off, the income due, and every particle moved on. */
  update(g: Game, dtMs: number): void {
    if (!this.enabled) return;
    const dt = Math.min(Math.max(dtMs, 0), BALANCE.ui.maxFrameMs) / MS_PER_SECOND;
    if (dt <= 0) return;
    this.emit(g, dt);
    this.sinceIncome += dt;
    if (this.sinceIncome >= INCOME_EVERY_S) {
      this.sinceIncome = 0;
      this.showIncome(g);
    }
    this.age(this.air, dt);
    this.age(this.news, dt);
  }

  /**
   * 'room': the air and the sparks, among the machines (night darkens them). 'top': floaters and markers, over
   * everything. The frame's world transform must be set; it is set again on return.
   */
  draw(f: Frame, phase: 'room' | 'top', now: number): void {
    if (!this.enabled) return;
    const c = f.c;
    if (phase === 'room') {
      for (const q of this.air.items) if (q.live) this.drawAir(f, q, now);
      c.globalCompositeOperation = 'lighter';
      c.lineCap = 'round';
      for (const q of this.news.items) if (q.live && q.kind === 'spark') this.drawSpark(f, q);
      c.lineCap = 'butt';
      c.globalCompositeOperation = 'source-over';
    } else {
      f.screen();
      for (const q of this.news.items) if (q.live && q.kind !== 'spark') this.drawNews(f, q);
      f.world();
    }
    c.globalAlpha = 1;
  }

  /** DEV, for the frame budget (tests/e2e/room.spec.ts): every slot of both pools alive, spread over the room. */
  fill(g: Game): void {
    const list = derive(g).entities;
    if (!list.length) return;
    const air: readonly Kind[] = ['smoke', 'mist', 'shimmer'];
    const news: readonly Kind[] = ['spark', 'float', 'mark'];
    for (let i = 0; i < AIR_MAX; i++) {
      const e = list[i % list.length];
      if (e) this.put(this.air, air[i % air.length] ?? 'mist', e.x * T + HALF_T, e.y * T, 0, 0, FILL_LIFE_S, 1);
    }
    for (let i = 0; i < NEWS_MAX; i++) {
      const e = list[i % list.length];
      if (!e) continue;
      const q = this.put(this.news, news[i % news.length] ?? 'spark', e.x * T + HALF_T, e.y * T, 0, 0, FILL_LIFE_S, 1);
      q.text = FILL_TEXT;
      q.colour = INCOME_COLOUR;
      q.rise = FLOAT_RISE;
      q.lift = 0;
      q.icon = FILL_ICON;
    }
  }

  // ---- Spawning ----

  /** Noise in [0, 1): a hash stepped each call, so the effects need no Math.random. */
  private rand(): number {
    this.noise = hash2(this.noise, NOISE_SALT) || 1;
    return this.noise / UINT32;
  }

  /** On average `expected` particles, rounded at random, so an emitter carries nothing between frames. */
  private count(expected: number): number {
    return Math.floor(expected + this.rand());
  }

  private put(pool: Pool, kind: Kind, x: number, y: number, vx: number, vy: number, life: number, size: number): Particle {
    const q = pool.take();
    q.live = true;
    q.kind = kind;
    q.x = x;
    q.y = y;
    q.vx = vx;
    q.vy = vy;
    q.age = 0;
    q.life = life;
    q.size = size;
    q.seed = this.rand() * SEED_SPAN;
    return q;
  }

  private earn(g: Game, rack: number, amount: number): void {
    const cluster = clusterOf(derive(g), rack);
    if (cluster) this.income.set(cluster.id, (this.income.get(cluster.id) ?? 0) + amount);
  }

  /** Each cluster's income since the last: one floater, from the next of its racks. */
  private showIncome(g: Game): void {
    const d = derive(g);
    for (const [id, amount] of this.income) {
      if (amount < INCOME_MIN) continue;
      const cluster = clusterOf(d, id);
      if (!cluster?.racks.length) continue;
      const n = this.turn.get(id) ?? 0;
      this.turn.set(id, n + 1);
      const rack = cluster.racks[n % cluster.racks.length];
      const e = rack === undefined ? undefined : g.world.entities[rack];
      if (e) this.floater(e, floatText(amount), INCOME_COLOUR, FLOAT_S, FLOAT_RISE, 0);
    }
    this.income.clear();
  }

  private completed(g: Game, contract: number, bonus: number): void {
    const host = this.hosts.get(contract);
    const e = host === undefined || host === null ? undefined : g.world.entities[host];
    if (e && bonus > 0) this.floater(e, floatText(bonus), BONUS_COLOUR, BONUS_S, BONUS_RISE, BONUS_LIFT);
  }

  /** A milestone (DESIGN §31.3): the kind's new multiplier, in gold, over the holder that reached it. */
  private milestone(g: Game, rack: number, mult: number): void {
    const e = g.world.entities[rack];
    if (e) this.floater(e, `×${formatPlain(mult)} compute`, BONUS_COLOUR, BONUS_S, BONUS_RISE, BONUS_LIFT);
  }

  private floater(e: Entity, text: string, colour: string, life: number, rise: number, lift: number): void {
    const q = this.put(this.news, 'float', e.x * T + HALF_T, e.y * T - GAP, 0, 0, life, 1);
    q.text = text;
    q.colour = colour;
    q.rise = rise;
    q.lift = lift;
  }

  private mark(tx: number, ty: number, icon: IconId): void {
    const q = this.put(this.news, 'mark', tx * T + HALF_T, ty * T - GAP, 0, 0, MARK_S, 1);
    q.icon = icon;
  }

  private sparks(x: number, y: number): void {
    for (let i = 0; i < SPARKS; i++) {
      const a = this.rand() * TAU;
      const v = SPARK_V + this.rand() * SPARK_V_MORE;
      const sx = x + (this.rand() - HALF) * SPARK_SPREAD;
      const sy = y + (this.rand() - HALF) * SPARK_SPREAD;
      this.put(this.news, 'spark', sx, sy, Math.cos(a) * v, Math.sin(a) * v - SPARK_UP, SPARK_S + this.rand() * SPARK_S_MORE, 1);
    }
  }

  /** What the room gives off this frame: smoke from failed servers, shimmer over hot racks, mist from cooling units. */
  private emit(g: Game, dt: number): void {
    const w = g.world;
    const H = BALANCE.heat;
    for (const e of derive(g).entities) {
      const cx = e.x * T + HALF_T;
      const top = e.y * T + GAP;
      if (e.slots) {
        let servers = 0;
        let failed = 0;
        for (const s of e.slots) {
          if (!s) continue;
          servers += 1;
          if (s.status === 'failed') failed += 1;
        }
        for (let n = failed > 0 ? this.count(failed * SMOKE_PER_FAILED * dt) : 0; n > 0; n--) {
          const life = SMOKE_S + this.rand() * SMOKE_S_MORE;
          this.put(this.air, 'smoke', cx + (this.rand() - HALF) * SMOKE_SPREAD, top + HALF_T / 2, (this.rand() - HALF) * SMOKE_DRIFT, -(SMOKE_UP + this.rand() * SMOKE_UP_MORE), life, 1);
        }
        const temp = w.room.temps[e.y * w.room.cols + e.x] ?? 0;
        if (servers === 0 || temp <= H.warn) continue;
        const k = Math.min(1, (temp - H.warn) / (H.crit - H.warn));
        for (let n = this.count((SHIMMER_PER_S + SHIMMER_PER_S_HOT * k) * dt); n > 0; n--) {
          const life = SHIMMER_S + this.rand() * SHIMMER_S_MORE;
          this.put(this.air, 'shimmer', cx + (this.rand() - HALF) * SHIMMER_SPREAD, top + HALF_T / 2, 0, -(SHIMMER_UP + this.rand() * SHIMMER_UP_MORE), life, 1);
        }
      } else if (e.kind === 'crac' || e.kind === 'chiller') {
        for (let n = this.count(MIST_PER_S[e.kind] * dt); n > 0; n--) {
          const a = this.rand() * TAU;
          const v = MIST_V + this.rand() * MIST_V_MORE;
          this.put(this.air, 'mist', cx, e.y * T + HALF_T, Math.cos(a) * v, Math.sin(a) * v, MIST_S + this.rand() * MIST_S_MORE, 1);
        }
      }
    }
  }

  private age(pool: Pool, dt: number): void {
    for (const q of pool.items) {
      if (!q.live) continue;
      q.age += dt;
      if (q.age >= q.life) {
        q.live = false;
        continue;
      }
      if (q.kind === 'spark') q.vy += GRAVITY * dt;
      else if (q.kind === 'mist') {
        const drag = Math.max(0, 1 - MIST_DRAG * dt);
        q.vx *= drag;
        q.vy *= drag;
      }
      q.x += q.vx * dt;
      q.y += q.vy * dt;
    }
  }

  // ---- Drawing ----

  private drawAir(f: Frame, q: Particle, now: number): void {
    const c = f.c;
    const k = q.age / q.life;
    if (q.kind === 'smoke') {
      const s = SMOKE_SIZE + SMOKE_GROW * k;
      c.globalAlpha = SMOKE_ALPHA * (1 - k);
      const sway = Math.sin(now / SMOKE_SWAY_MS + q.seed) * SMOKE_SWAY * k;
      c.drawImage(puffOf(), q.x + sway - s / 2, q.y - s / 2, s, s);
    } else if (q.kind === 'mist') {
      c.globalAlpha = MIST_ALPHA * (1 - k) * Math.min(1, k / MIST_IN);
      c.drawImage(glowOf(MIST_TINT), q.x - MIST_SIZE, q.y - MIST_SIZE, 2 * MIST_SIZE, 2 * MIST_SIZE);
    } else {
      c.globalAlpha = SHIMMER_ALPHA * Math.sin(Math.PI * k);
      const wobble = Math.sin(now / SHIMMER_WOBBLE_MS + q.seed) * SHIMMER_WOBBLE;
      c.drawImage(glowOf(SHIMMER_TINT), q.x + wobble - SHIMMER_SIZE, q.y - SHIMMER_SIZE, 2 * SHIMMER_SIZE, 2 * SHIMMER_SIZE);
    }
  }

  private drawSpark(f: Frame, q: Particle): void {
    const c = f.c;
    const k = q.age / q.life;
    c.globalAlpha = 1 - k;
    c.strokeStyle = k < HALF ? SPARK_HOT : SPARK_COOL;
    c.lineWidth = 1.4;
    c.beginPath();
    c.moveTo(q.x - q.vx * TRAIL_S, q.y - q.vy * TRAIL_S);
    c.lineTo(q.x, q.y);
    c.stroke();
  }

  /** Floaters and markers, in screen space (the frame's screen transform is set). */
  private drawNews(f: Frame, q: Particle): void {
    const c = f.c;
    const k = q.age / q.life;
    c.globalAlpha = fadeOf(k);
    const sx = f.sx(q.x);
    const sy = f.sy(q.y);
    if (q.kind === 'float') {
      label(c, q.text, sx, sy - q.lift - q.rise * k, { size: FLOAT_SIZE, colour: q.colour, weight: 700, baseline: 'bottom', outline: true });
      return;
    }
    // The script's icon in a bubble, its tail on the holder it worked on.
    const side = MARK_ICON + 2 * BUBBLE_PAD;
    const pop = Math.min(1, q.age / MARK_POP_S) * MARK_POP;
    const left = sx - side / 2;
    const top = sy - BUBBLE_TAIL - side - pop;
    c.beginPath();
    bubble(c, left, top, side, side, BUBBLE_R, sx, BUBBLE_TAIL);
    c.fillStyle = BUBBLE_FILL;
    c.fill();
    c.strokeStyle = BUBBLE_EDGE;
    c.lineWidth = 1;
    c.stroke();
    drawIcon(f, q.icon, left + BUBBLE_PAD, top + BUBBLE_PAD, MARK_ICON, BUBBLE_INK);
  }
}
