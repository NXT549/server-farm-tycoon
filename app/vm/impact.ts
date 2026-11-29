// The Upgrade Impact box (DESIGN §27.8.1, gameplay change G1; UI only, no sim change): what fitting a part, or adding
// a server, would change on a rack before you pay for it. "Current", "Change", "Total" in the rack's own terms (a
// gig rack's compute and what clients pay for it, a dev rack's build speed, a live rack's players), and the build
// "Class". Pure: the numbers come from the core's own queries on a hypothetical build, so the box can't promise what
// the rules won't do (tests/vm/impact.test.ts applies each choice and checks the prediction).
import { BALANCE, PART_SLOTS, type ServerBuild, type ServerKind } from '../../content/index';
import { derive, type Entity, type Game, type Server } from '../../core/index';
import { partDef, placedStats, rackBuild, rackRole } from '../../core/queries/stats';
import { formatMoney, formatNumber } from '../text/format';
import type { ImpactChoice } from '../view/state';

export type { ImpactChoice };

export interface ImpactLine {
  label: string;
  value: string;
  /** ▲ better, ▼ worse, or no arrow. */
  dir: 'up' | 'down' | null;
}

export interface ImpactVM {
  /** "Gigs", "Building Ashen Reach", "Hosting Thornkeep Online". */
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
  const at = { task: e.task, build };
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
  const m = derive(g).mods;
  const before = totals(g, e, rackBuild(e), null);
  const nextBuild = buildAfter(e, choice);
  const after = totals(g, e, nextBuild, choice.k === 'server' ? choice.kind : null);
  const dc = after.compute - before.compute;
  const lines: ImpactLine[] = [];
  const role = rackRole(e);
  let roleText = 'Gigs';
  if (role === 'contracts') {
    const rate = clientRate(g);
    lines.push({ label: 'Compute', value: `${formatNumber(Math.round(before.compute))} → ${formatNumber(Math.round(after.compute))}`, dir: dirOf(dc) });
    lines.push({ label: 'Clients pay', value: `${signedMoney(dc * rate)}/h`, dir: dirOf(dc) });
  } else if (role === 'dev') {
    const p = w.studio.projects.find((x) => x.id === e.task?.id);
    roleText = p ? `Building ${p.title}` : 'Building';
    lines.push({ label: 'Build speed', value: `${formatNumber(Math.round(before.compute * m.devMult))} → ${formatNumber(Math.round(after.compute * m.devMult))} CH/h`, dir: dirOf(dc) });
    if (p) {
      const left = Math.max(0, p.need - p.work);
      const hours = (c: number): number => (c > 0 ? Math.ceil(left / (c * m.devMult)) : Number.POSITIVE_INFINITY);
      const was = hours(before.compute);
      const now = hours(after.compute);
      if (left > 0 && Number.isFinite(now)) lines.push({ label: 'Ready in', value: Number.isFinite(was) ? `${was}h → ${now}h` : `${now}h`, dir: dirOf(was - now) });
    }
  } else {
    const game = w.studio.games.find((x) => x.id === e.task?.id);
    roleText = game ? `Hosting ${game.title}` : 'Hosting';
    if (game) {
      const G = BALANCE.studio.genres[game.genre];
      const pay = G.payPerCompute * BALANCE.studio.models[game.model].hourlyMult;
      lines.push({ label: 'Players', value: `${formatNumber(Math.floor(before.compute / G.computePerPlayer))} → ${formatNumber(Math.floor(after.compute / G.computePerPlayer))}`, dir: dirOf(dc) });
      lines.push({ label: 'Worth up to', value: `${signedMoney(dc * pay)}/h`, dir: dirOf(dc) });
    } else {
      lines.push({ label: 'Compute', value: `${formatNumber(Math.round(before.compute))} → ${formatNumber(Math.round(after.compute))}`, dir: dirOf(dc) });
    }
  }
  const dw = after.watts - before.watts;
  const dh = after.heat - before.heat;
  lines.push({ label: 'Power', value: `${signed(dw)} W`, dir: dirOf(-dw) });
  lines.push({ label: 'Heat', value: signed(dh, 1), dir: dirOf(-dh) });
  const tier = buildTier(nextBuild);
  return { role: roleText, lines, cls: { name: className(tier), tier, dir: dirOf(tier - buildTier(rackBuild(e))) }, numbers: { compute: [before.compute, after.compute], watts: [before.watts, after.watts] } };
}
