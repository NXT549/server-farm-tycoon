// The Upgrade Impact box (DESIGN §27.8.1, gameplay change G1; UI only, no sim change): what fitting a part, or adding
// a server, would change on a rack before you pay for it: its compute and what clients pay for it (V22: every rack
// serves the clients its cluster hosts), power, heat and the build "Class". Pure: the numbers come from the core's
// own queries on a hypothetical build, so the box can't promise what the rules won't do (tests/vm/impact.test.ts
// applies each choice and checks the prediction).
import { BALANCE, PART_SLOTS, type ServerBuild, type ServerKind } from '../../content/index';
import { clusterOf, derive, type Entity, type Game, type Server } from '../../core/index';
import { allocate } from '../../core/queries/contracts';
import { partDef, placedStats, rackBuild } from '../../core/queries/stats';
import { formatMoney, formatNumber } from '../text/format';
import type { ImpactChoice } from '../view/state';
import { hostedAt, workText } from './cluster';

export type { ImpactChoice };

export interface ImpactLine {
  label: string;
  value: string;
  /** ▲ better, ▼ worse, or no arrow. */
  dir: 'up' | 'down' | null;
}

export interface ImpactVM {
  /** Who the rack's cluster hosts: "Hosts Thornkeep Online and 2 clients". */
  role: string;
  lines: ImpactLine[];
  /** The build's class after the choice, with its part tiers summed ("Performance [8]"). */
  cls: { name: string; tier: number; dir: 'up' | 'down' | null };
  /** The raw numbers behind the lines: compute and watts of the rack's working servers, before and after. */
  numbers: { compute: [number, number]; watts: [number, number] };
}

/** Build classes by the sum of the four parts' tiers (4 = all standard … 12 = the best of each). */
const CLASSES: readonly { from: number; name: string }[] = [
  { from: 11, name: 'Enterprise' },
  { from: 9, name: 'Workstation' },
  { from: 7, name: 'Performance' },
  { from: 5, name: 'Tuned' },
  { from: 0, name: 'Standard' },
];

/** The sum of a build's part tiers. */
export function buildTier(build: ServerBuild): number {
  return PART_SLOTS.reduce((a, slot) => a + partDef(slot, build[slot]).tier, 0);
}

export function className(tier: number): string {
  return CLASSES.find((c) => tier >= c.from)?.name ?? 'Standard';
}

const working = (e: Entity): Server[] => (e.slots ?? []).filter((x): x is Server => x !== null && x.status === 'online');

/** Compute, watts and heat of a rack's working servers, with `build` and one `extra` server if asked. */
function totals(g: Game, e: Entity, build: ServerBuild, extra: ServerKind | null): { compute: number; watts: number; heat: number } {
  const m = derive(g).mods;
  const at = { build, tuned: e.tuned };
  const kinds = working(e).map((s) => s.kind);
  if (extra) kinds.push(extra);
  let compute = 0;
  let watts = 0;
  let heat = 0;
  for (const k of kinds) {
    const st = placedStats(k, at, m);
    compute += st.compute;
    watts += st.watts;
    heat += st.heat;
  }
  return { compute, watts, heat };
}

/** What clients pay per compute an hour now: the average of the active contracts, else the offers, else the middle rate. */
export function clientRate(g: Game): number {
  const pick = (list: readonly { payPerTick: number; compute: number }[]): number | null => {
    const compute = list.reduce((a, c) => a + c.compute, 0);
    return compute > 0 ? list.reduce((a, c) => a + c.payPerTick, 0) / compute : null;
  };
  const C = BALANCE.contracts;
  return pick(g.world.contracts.active) ?? pick(g.world.contracts.offers) ?? (C.rateMin + C.rateMax) / 2;
}

const dirOf = (d: number): 'up' | 'down' | null => (d > 0 ? 'up' : d < 0 ? 'down' : null);
const signed = (n: number, digits = 0): string => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${formatNumber(Math.abs(Number(n.toFixed(digits))))}`;
const signedMoney = (n: number): string => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${formatMoney(Math.abs(n), 2)}`;

/** The build a choice makes (a server choice keeps the rack's build). */
export function buildAfter(e: Entity, choice: ImpactChoice): ServerBuild {
  const build = rackBuild(e);
  return choice.k === 'part' ? ({ ...build, [choice.slot]: choice.id } as ServerBuild) : build;
}

/** The impact of a choice on a rack or shelf, or null when there is nothing to show (no such holder). */
export function impactVM(g: Game, rackId: number, choice: ImpactChoice): ImpactVM | null {
  const w = g.world;
  const e = w.entities[rackId];
  if (!e?.slots) return null;
  const d = derive(g);
  const before = totals(g, e, rackBuild(e), null);
  const nextBuild = buildAfter(e, choice);
  const after = totals(g, e, nextBuild, choice.k === 'server' ? choice.kind : null);
  const dc = after.compute - before.compute;
  const lines: ImpactLine[] = [];
  const cluster = clusterOf(d, e.id);
  const roleText = workText(cluster ? hostedAt(g, allocate(g, d.mods), cluster.id) : []);
  lines.push({ label: 'Compute', value: `${formatNumber(Math.round(before.compute))} → ${formatNumber(Math.round(after.compute))}`, dir: dirOf(dc) });
  lines.push({ label: 'Clients pay', value: `up to ${signedMoney(dc * clientRate(g))}/h`, dir: dirOf(dc) });
  const dw = after.watts - before.watts;
  const dh = after.heat - before.heat;
  lines.push({ label: 'Power', value: `${signed(dw)} W`, dir: dirOf(-dw) });
  lines.push({ label: 'Heat', value: signed(dh, 1), dir: dirOf(-dh) });
  const tier = buildTier(nextBuild);
  return { role: roleText, lines, cls: { name: className(tier), tier, dir: dirOf(tier - buildTier(rackBuild(e))) }, numbers: { compute: [before.compute, after.compute], watts: [before.watts, after.watts] } };
}
