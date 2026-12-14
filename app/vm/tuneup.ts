// The Tune-up program's view-model (M95, DESIGN §27.8.3): the holders with their wear, a Status box, and the block
// map a tune-up sweeps. The sweep is a small game played in the app: bad sectors turn up ahead of the head and a
// click saves one; the share saved is the score, and only the outcome reaches the sim, as one rack.tune command.
// Where the bad sectors go comes from a hash of the holder and the tick, not from an RNG stream, so watching a
// sweep never moves the game's randomness. Pure: progress (0–1) and the clicks are passed in.
import { BALANCE } from '../../content/index';
import { derive, type Entity, type Game } from '../../core/index';
import { rackWear, serviceRackCost, wornRacks } from '../../core/queries/servers';
import { hash2 } from '../canvas/noise';
import { formatMoney } from '../text/format';
import { BUILD_DEFS } from '../text/labels';
import { buttonFor, type ButtonVM } from './buttons';

const T = BALANCE.tune;
const PERCENT = 100;
/** Salt for the second hash, so the count and the places of the bad sectors are unrelated. */
const PLACE_SALT = 0x9e37;

/** How a block of the map looks. */
export type BlockKind = 'tuned' | 'worn' | 'free' | 'moved' | 'bad' | 'saved' | 'lost';

export interface SweepPlan {
  blocks: number;
  /** Each bad sector: its block, and the share of the sweep at which it shows. */
  bad: { at: number; shows: number }[];
}

/** Where a sweep of this holder, started at this tick, puts its bad sectors. */
export function sweepPlan(holder: number, tick: number, blocks: number): SweepPlan {
  if (blocks <= 0) return { blocks, bad: [] };
  const count = Math.min(blocks, T.badMin + (hash2(holder, tick) % (T.badMax - T.badMin + 1)));
  const taken = new Set<number>();
  const bad: SweepPlan['bad'] = [];
  for (let k = 0; bad.length < count && k < blocks * blocks; k++) {
    const at = hash2(holder ^ PLACE_SALT, tick + k) % blocks;
    if (taken.has(at)) continue;
    taken.add(at);
    bad.push({ at, shows: Math.max(0, at / blocks - T.badLead) });
  }
  return { blocks, bad: bad.sort((a, b) => a.at - b.at) };
}

/** The head's block at progress p (0–1). */
export const headAt = (plan: SweepPlan, p: number): number => Math.floor(Math.min(1, Math.max(0, p)) * plan.blocks);

/** Whether a click on block `i` at progress p saves a bad sector: it is showing and the head hasn't reached it. */
export function canSave(plan: SweepPlan, i: number, p: number, saved: ReadonlySet<number>): boolean {
  return !saved.has(i) && plan.bad.some((b) => b.at === i && p >= b.shows) && headAt(plan, p) <= i;
}

/** The score a sweep earns: the share of its bad sectors saved (0 when it had none). */
export function sweepScore(plan: SweepPlan, saved: ReadonlySet<number>): number {
  return plan.bad.length ? plan.bad.filter((b) => saved.has(b.at)).length / plan.bad.length : 0;
}

/** The map as the holder is: per slot, blocksPerServer blocks, the worn share of each server's cyan. */
export function holderBlocks(e: Entity): BlockKind[] {
  const out: BlockKind[] = [];
  for (const s of e.slots ?? []) {
    for (let k = 0; k < T.blocksPerServer; k++) {
      if (!s) out.push('free');
      else out.push(k < Math.round(s.wear * T.blocksPerServer) ? 'worn' : 'tuned');
    }
  }
  return out;
}

/** The map during (or after) a sweep at progress p. */
export function sweepBlocks(base: readonly BlockKind[], plan: SweepPlan, p: number, saved: ReadonlySet<number>): BlockKind[] {
  const head = headAt(plan, p);
  return base.map((k, i) => {
    const b = plan.bad.find((x) => x.at === i);
    if (b && p >= b.shows) return saved.has(i) ? 'saved' : i < head ? 'lost' : 'bad';
    if (i < head && k !== 'free') return 'moved';
    return k;
  });
}

export interface HolderRowVM {
  id: number | 'all';
  label: string;
  /** Its most worn server, 0–100. */
  wearPct: number;
  /** Worn out: a server may fail. */
  worn: boolean;
  /** "+12% for 31h" while a tune-up runs. */
  tuned: string | null;
}

export interface TuneUpVM {
  holders: HolderRowVM[];
  selected: number | 'all';
  status: { label: string; servers: number; wear: string; cost: string; bonus: string | null; reach: string };
  /** The map of a single holder (null for All racks). */
  blocks: BlockKind[] | null;
  /** The tune-up the sweep ends in, to show whether it can run now and why not. */
  start: ButtonVM | null;
  quick: ButtonVM;
}

const tunedText = (e: Entity): string | null => (e.tuned ? `+${Math.round(e.tuned.bonus * PERCENT)}% for ${e.tuned.ticks}h` : null);
const holderLabel = (e: Entity): string => `${BUILD_DEFS[e.kind].label} at (${e.x}, ${e.y})`;

export function tuneupVM(g: Game, want: number | 'all' | null): TuneUpVM {
  const holders = derive(g).holders.filter((e) => (e.slots ?? []).some((s) => s !== null));
  const worn = wornRacks(g);
  const selected = want !== null && want !== 'all' && holders.some((e) => e.id === want) ? want : 'all';
  const rows: HolderRowVM[] = [
    { id: 'all', label: 'All racks', wearPct: Math.round(PERCENT * Math.max(0, ...holders.map(rackWear))), worn: worn.length > 0, tuned: null },
    ...holders.map((e): HolderRowVM => ({ id: e.id, label: holderLabel(e), wearPct: Math.round(PERCENT * rackWear(e)), worn: rackWear(e) >= BALANCE.wear.failFrom, tuned: tunedText(e) })),
  ];
  const reach = `Up to +${Math.round((T.base + T.extra) * PERCENT)}% compute for ${T.ticks}h: +${Math.round(T.base * PERCENT)}% just for running it, more for every bad sector you save`;
  if (selected === 'all') {
    const cost = worn.reduce((a, e) => a + serviceRackCost(g, e.id), 0);
    return {
      holders: rows,
      selected,
      status: { label: 'All racks', servers: holders.reduce((a, e) => a + (e.slots ?? []).filter(Boolean).length, 0), wear: `${worn.length} worn out`, cost: formatMoney(cost), bonus: null, reach },
      blocks: null,
      start: null,
      quick: buttonFor(g, { t: 'rack.tune', rack: 'all', score: 0 }, `Quick tune all · ${formatMoney(cost)}`, `Every worn holder: wear back to 0 and +${Math.round(T.base * PERCENT)}% compute for ${T.ticks}h`, undefined, 'drive'),
    };
  }
  const e = holders.find((x) => x.id === selected) as Entity;
  const cost = serviceRackCost(g, e.id);
  return {
    holders: rows,
    selected,
    status: { label: holderLabel(e), servers: (e.slots ?? []).filter(Boolean).length, wear: `${Math.round(PERCENT * rackWear(e))}% at most`, cost: formatMoney(cost), bonus: tunedText(e), reach },
    blocks: holderBlocks(e),
    start: buttonFor(g, { t: 'rack.tune', rack: e.id, score: 0 }, 'Start', 'Sweep the servers: click the red bad sectors before the head reaches them', 'primary', 'drive'),
    quick: buttonFor(g, { t: 'rack.tune', rack: e.id, score: 0 }, `Quick tune · ${formatMoney(cost)}`, `Wear back to 0 and +${Math.round(T.base * PERCENT)}% compute for ${T.ticks}h, without the sweep`, undefined, 'drive'),
  };
}
