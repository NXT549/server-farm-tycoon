// The effects layer (V23 M112, decision UI7, DESIGN §29): life in the room, drawn over the machines. What the tick
// reports (store.onTick, wired in app/ui/Stage.tsx) and what stands in the room feed two fixed pools of particles,
// so the layer never grows and never allocates a particle while it runs: when a pool is full its oldest gives way
// (the effects are cosmetic).
//   - Income: each cluster's "+$" every few seconds, summed from its `income` events, rising from its racks in turn.
//   - Completions: a finished contract's bonus, in gold, over the rack it ran on.
//   - Script markers: the script's icon pops over each holder its run worked on (script.ran's `at`), so the room
//     shows automation at work, not only the Log.
//   - Trouble and air, after src/render/particles.ts, redrawn in hard pixels: sparks when a server fails, smoke over
//     a holder with a failed server until it is repaired, mist from CRACs and Chillers, shimmer over racks above
//     the heat's warn line.
// Off under Reduced motion and while the frame clock is frozen (the screenshot baselines): nothing spawns and
// nothing draws. Presentation only: it reads the game and never changes it (CLAUDE.md rule 4), and its noise is a
// hash, not Math.random (rule 2).
import { BALANCE } from '../../../content/index';
import { clusterOf, derive, type Entity, type Game, type GameEvent } from '../../../core/index';
import { ART16, type BubbleIconId as IconId } from '../../icons/art';
import { SCRIPT_ICON } from '../../icons/maps';
import type { FlatKey } from '../../icons/shade';
import { formatMoney } from '../../text/format';
import { RISE } from '../art/entities';
import { drawLabel, textHeight, textWidth } from '../font';
import { ctxOf, hash2, LP, spriteOf, surface, type Painter, type Surface } from '../px';

const MS_PER_SECOND = 1000; // unit conversion, not a tunable
const HALF = 0.5;
const TAU = 2 * Math.PI;
const UINT32 = 2 ** 32;
const HALF_TILE = LP / 2;
/** Pixels per side of a script's icon (app/icons). */
const ICON_PX = 16;

/** The air (smoke, mist, shimmer) and the news (sparks, floaters, markers) have a pool each. */
const AIR_MAX = 256;
const NEWS_MAX = 96;

/** A cluster's income shows once in this many seconds of real time, summed; smaller sums are not shown. */
export const INCOME_EVERY_S = 3;
const INCOME_MIN = 0.01;
const INCOME_COLOUR: FlatKey = 'e';
const BONUS_COLOUR: FlatKey = 'y';

/** Floaters rise this many pixels over their life, and fade over the last part of it. */
const FLOAT_S = 1.8;
const FLOAT_RISE = 14;
const BONUS_S = 2.6;
const BONUS_RISE = 20;
/** A bonus starts this much higher than an income floater, so the two don't cover each other. */
const BONUS_LIFT = 10;
const FADE_FROM = 0.6;
/** Gap between a machine's top and what floats over it. */
const GAP = 2;
const OUTLINE = 1;

/** A marker pops up this many pixels in its first moment, then holds. */
const MARK_S = 1.4;
const MARK_POP_S = 0.15;
const MARK_POP = 4;
/** Its bubble, a tooltip's cream (DESIGN §27): the icon inset this far, and a tail this tall pointing at the holder. */
const BUBBLE_PAD = 2;
const BUBBLE_TAIL = 2;

/** Sparks a failed server throws. */
export const SPARKS = 12;
const SPARK_S = 0.4;
const SPARK_S_MORE = 0.3;
const SPARK_V = 25;
const SPARK_V_MORE = 40;
const SPARK_UP = 12;
const SPARK_SPREAD = 6;
const GRAVITY = 70;
/** A spark's tail: where it was this long ago. */
const TRAIL_S = 0.03;

/** Puffs a second for each failed server. */
const SMOKE_PER_FAILED = 3;
const SMOKE_S = 1.8;
const SMOKE_S_MORE = 1;
const SMOKE_UP = 6;
const SMOKE_UP_MORE = 4;
const SMOKE_DRIFT = 2;
const SMOKE_SPREAD = 8;
/** Dark, so it shows over the grey machines it rises past: a failed server is trouble. */
const SMOKE_ALPHA = 0.6;
const SMOKE_SIZE = 2;
const SMOKE_GROW = 3;
const SMOKE_SWAY = 1.5;
const SMOKE_SWAY_MS = 400;

const MIST_PER_S: Readonly<Record<'crac' | 'chiller', number>> = { crac: 3, chiller: 5 };
const MIST_S = 1;
const MIST_S_MORE = 0.6;
const MIST_V = 6;
const MIST_V_MORE = 6;
const MIST_DRAG = 1.6;
const MIST_ALPHA = 0.6;
/** How quickly mist fades in (the share of its life). */
const MIST_IN = 0.2;

const SHIMMER_PER_S = 2;
const SHIMMER_PER_S_HOT = 6;
const SHIMMER_S = 1;
const SHIMMER_S_MORE = 0.5;
const SHIMMER_UP = 8;
const SHIMMER_UP_MORE = 6;
const SHIMMER_SPREAD = 10;
const SHIMMER_ALPHA = 0.5;
const SHIMMER_LONG = 3;
const SHIMMER_WOBBLE = 1.5;
const SHIMMER_WOBBLE_MS = 90;

/** DEV fill (the frame budget): particles that outlive the measurement. */
const FILL_LIFE_S = 60;
const FILL_TEXT = '+$1,234';
const FILL_ICON: IconId = 'wrench';
/** Text sprites kept: a cluster's income repeats while it is steady. */
const TEXT_CACHE_MAX = 48;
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
  /** In the room's logical pixels (LP a tile); velocity in logical pixels a second. A floater's x is its centre. */
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds lived, and to live. */
  age: number;
  life: number;
  size: number;
  seed: number;
  /** A floater's text and colour, a marker's icon, and the sprite either is drawn from (made at its first frame). */
  text: string;
  colour: FlatKey;
  icon: IconId;
  img: Surface | null;
}

const blank = (): Particle => ({ live: false, kind: 'mist', x: 0, y: 0, vx: 0, vy: 0, age: 0, life: 1, size: 1, seed: 0, text: '', colour: 'w', icon: FILL_ICON, img: null });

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
    p.img = null;
    return p;
  }

  clear(): void {
    for (const p of this.items) {
      p.live = false;
      p.img = null;
    }
  }
}

/** A floater's amount: cents under $10, whole dollars to $10,000, then thousands and millions (the room is small). */
export function floatText(n: number): string {
  if (n < CENTS_BELOW) return `+${formatMoney(n, TWO_DECIMALS)}`;
  if (n < TEN_K) return `+${formatMoney(n)}`;
  if (n < MILLION) return `+$${(n / THOUSAND).toFixed(ONE_DECIMAL)}K`;
  return `+$${(n / MILLION).toFixed(TWO_DECIMALS)}M`;
}

const labels = new Map<string, Surface>();

/** Outlined text as a sprite, made once per text and colour, so a floater costs one blit a frame. */
function labelSprite(text: string, colour: FlatKey): Surface {
  const key = `${colour}${text}`;
  let img = labels.get(key);
  if (!img) {
    if (labels.size >= TEXT_CACHE_MAX) labels.clear();
    img = surface(textWidth(text) + 2 * OUTLINE, textHeight() + 2 * OUTLINE);
    drawLabel(ctxOf(img), text, OUTLINE, OUTLINE, colour);
    labels.set(key, img);
  }
  return img;
}

/** How faded a floater or a marker is: whole, then fading over its last part. */
const fadeOf = (k: number): number => (k < FADE_FROM ? 1 : Math.max(0, 1 - (k - FADE_FROM) / (1 - FADE_FROM)));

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
  census(): { kinds: Record<Kind, number>; floats: { text: string; colour: FlatKey; x: number }[]; marks: { icon: IconId; x: number }[] } {
    const kinds: Record<Kind, number> = { smoke: 0, mist: 0, shimmer: 0, spark: 0, float: 0, mark: 0 };
    const floats: { text: string; colour: FlatKey; x: number }[] = [];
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

  /** One tick's events (store.onTick). */
  feed(g: Game, events: readonly GameEvent[]): void {
    if (this.enabled) {
      for (const e of events) {
        if (e.t === 'income') this.earn(g, e.rack, e.amount);
        else if (e.t === 'contract.completed') this.completed(g, e.contract, e.bonus);
        else if (e.t === 'server.failed') this.sparks(e.x * LP + HALF_TILE, e.y * LP + HALF_TILE - RISE);
        else if (e.t === 'script.ran') for (const t of e.at) this.mark(t.x, t.y, SCRIPT_ICON[e.script]);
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

  /** 'room': the air and the sparks, among the machines (night darkens them). 'top': floaters and markers, over everything. */
  draw(p: Painter, phase: 'room' | 'top', now: number): void {
    if (!this.enabled) return;
    p.at(0, 0);
    if (phase === 'room') {
      for (const q of this.air.items) if (q.live) this.drawAir(p, q, now);
      for (const q of this.news.items) if (q.live && q.kind === 'spark') this.drawSpark(p, q);
    } else {
      for (const q of this.news.items) if (q.live && q.kind !== 'spark') this.drawNews(p, q);
    }
    p.c.globalAlpha = 1;
  }

  /** DEV, for the frame budget (tests/e2e/room.spec.ts): every slot of both pools alive, spread over the room. */
  fill(g: Game): void {
    const list = derive(g).entities;
    if (!list.length) return;
    const air: readonly Kind[] = ['smoke', 'mist', 'shimmer'];
    const news: readonly Kind[] = ['spark', 'float', 'mark'];
    for (let i = 0; i < AIR_MAX; i++) {
      const e = list[i % list.length];
      if (e) this.put(this.air, air[i % air.length] ?? 'mist', e.x * LP + HALF_TILE, e.y * LP - RISE, 0, 0, FILL_LIFE_S, 1);
    }
    for (let i = 0; i < NEWS_MAX; i++) {
      const e = list[i % list.length];
      if (!e) continue;
      const q = this.put(this.news, news[i % news.length] ?? 'spark', e.x * LP + HALF_TILE, e.y * LP - RISE, 0, 0, FILL_LIFE_S, 1);
      q.text = FILL_TEXT;
      q.colour = INCOME_COLOUR;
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

  private floater(e: Entity, text: string, colour: FlatKey, life: number, rise: number, lift: number): void {
    const q = this.put(this.news, 'float', e.x * LP + HALF_TILE, e.y * LP - RISE - GAP - textHeight() - 2 * OUTLINE - lift, 0, -rise / life, life, 1);
    q.text = text;
    q.colour = colour;
  }

  private mark(tx: number, ty: number, icon: IconId): void {
    const q = this.put(this.news, 'mark', tx * LP + (LP - ICON_PX) / 2, ty * LP - RISE - GAP - BUBBLE_TAIL - BUBBLE_PAD - ICON_PX, 0, 0, MARK_S, 1);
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
      const cx = e.x * LP + HALF_TILE;
      const top = e.y * LP - RISE;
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
          this.put(this.air, 'smoke', cx + (this.rand() - HALF) * SMOKE_SPREAD, top + GAP, (this.rand() - HALF) * SMOKE_DRIFT, -(SMOKE_UP + this.rand() * SMOKE_UP_MORE), life, 1);
        }
        const temp = w.room.temps[e.y * w.room.cols + e.x] ?? 0;
        if (servers === 0 || temp <= H.warn) continue;
        const k = Math.min(1, (temp - H.warn) / (H.crit - H.warn));
        for (let n = this.count((SHIMMER_PER_S + SHIMMER_PER_S_HOT * k) * dt); n > 0; n--) {
          const life = SHIMMER_S + this.rand() * SHIMMER_S_MORE;
          this.put(this.air, 'shimmer', cx + (this.rand() - HALF) * SHIMMER_SPREAD, top, 0, -(SHIMMER_UP + this.rand() * SHIMMER_UP_MORE), life, 1);
        }
      } else if (e.kind === 'crac' || e.kind === 'chiller') {
        for (let n = this.count(MIST_PER_S[e.kind] * dt); n > 0; n--) {
          const a = this.rand() * TAU;
          const v = MIST_V + this.rand() * MIST_V_MORE;
          this.put(this.air, 'mist', cx, e.y * LP + HALF_TILE, Math.cos(a) * v, Math.sin(a) * v, MIST_S + this.rand() * MIST_S_MORE, 1);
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
        q.img = null;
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

  // ---- Drawing: whole pixels in the palette, faded with the context's alpha ----

  private drawAir(p: Painter, q: Particle, now: number): void {
    const k = q.age / q.life;
    if (q.kind === 'smoke') {
      const s = Math.round(SMOKE_SIZE + SMOKE_GROW * k);
      p.c.globalAlpha = SMOKE_ALPHA * (1 - k);
      const sway = Math.sin(now / SMOKE_SWAY_MS + q.seed) * SMOKE_SWAY * k;
      p.rect(Math.round(q.x + sway - s / 2), Math.round(q.y - s / 2), s, s, 'k');
    } else if (q.kind === 'mist') {
      p.c.globalAlpha = MIST_ALPHA * (1 - k) * Math.min(1, k / MIST_IN);
      p.px(Math.round(q.x), Math.round(q.y), 'i');
    } else {
      p.c.globalAlpha = SHIMMER_ALPHA * Math.sin(Math.PI * k);
      const wobble = Math.sin(now / SHIMMER_WOBBLE_MS + q.seed) * SHIMMER_WOBBLE;
      p.v(Math.round(q.x + wobble), Math.round(q.y), SHIMMER_LONG, 'y');
    }
  }

  private drawSpark(p: Painter, q: Particle): void {
    const k = q.age / q.life;
    p.c.globalAlpha = 1 - k;
    const col: FlatKey = k < HALF ? 'y' : 'c';
    p.px(Math.round(q.x - q.vx * TRAIL_S), Math.round(q.y - q.vy * TRAIL_S), col);
    p.px(Math.round(q.x), Math.round(q.y), 'w');
  }

  private drawNews(p: Painter, q: Particle): void {
    const k = q.age / q.life;
    p.c.globalAlpha = fadeOf(k);
    if (q.kind === 'float') {
      q.img ??= labelSprite(q.text, q.colour);
      p.blit(q.img, Math.round(q.x - q.img.width / 2), Math.round(q.y));
    } else {
      // The script's icon in a tooltip's bubble, its tail on the holder it worked on.
      q.img ??= spriteOf(`fx-icon:${q.icon}`, ART16[q.icon]);
      const x = Math.round(q.x);
      const y = Math.round(q.y - Math.min(1, q.age / MARK_POP_S) * MARK_POP);
      const side = ICON_PX + 2 * BUBBLE_PAD;
      p.box(x - BUBBLE_PAD, y - BUBBLE_PAD, side, side, 'q');
      const mid = x + ICON_PX / 2;
      p.h(mid - BUBBLE_TAIL, y + ICON_PX + BUBBLE_PAD - 1, 2 * BUBBLE_TAIL, 'q');
      for (let i = 0; i < BUBBLE_TAIL; i++) {
        const row = y + ICON_PX + BUBBLE_PAD + i;
        p.px(mid - BUBBLE_TAIL + i, row, 'k');
        p.h(mid - BUBBLE_TAIL + i + 1, row, 2 * (BUBBLE_TAIL - i - 1), 'q');
        p.px(mid + BUBBLE_TAIL - 1 - i, row, 'k');
      }
      p.blit(q.img, x, y);
    }
  }
}
