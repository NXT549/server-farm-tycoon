// The Company tab's Stats view-model (rebuild step 8.7, DESIGN §16.2, §15.4, §16.3): the head tiles, the charts of
// the last few days, the DDoS defence card, the event log and the profile's achievements. Pure: it reads the Game and
// the view's History and returns plain data, chart geometry included (SVG points and paths in a 100 × 34 box, as the
// legacy drew them). Ported from src/render/company.ts renderStats.
import { ACHIEVEMENT_IDS, BALANCE, RETIRED_ACHIEVEMENTS, type AchievementId } from '../../content/index';
import { derive, effectiveEra, type Game } from '../../core/index';
import { anchorPlayers } from '../../core/queries/contracts';
import { ddosFactor, ddosLeak, filteredStrength, firewallCount, publicCompute } from '../../core/queries/ddos';
import { batteryCount, tariffOn } from '../../core/queries/energy';
import { hottestTile } from '../../core/queries/heat';
import { pue } from '../../core/queries/power';
import { ACHIEVEMENT_TEXT } from '../text/achievements';
import { formatClock, formatMoney, formatNumber } from '../text/format';
import type { History, Milestone } from '../view/history';
import type { Tone } from './buttons';

export const CHART_W = 100;
export const CHART_H = 34;
const PERCENT = 100;
const INCOME_HEADROOM = 1.1;
const POWER_HEADROOM = 1.05;
const HEAT_HEADROOM = 5; // °C above critical the heat chart always shows
const PUE_GOOD = 1.3;
const PUE_FAIR = 1.6;
const LOG_SHOWN = 8;

/** SVG points for `values` scaled to [0, max], oldest on the left, newest at the right edge. */
export function chartPoints(values: readonly number[], max: number, len: number): string {
  const n = Math.max(2, len);
  const off = n - values.length;
  return values.map((v, i) => `${(((off + i) / (n - 1)) * CHART_W).toFixed(1)},${(CHART_H - 1 - (Math.min(v, max) / max) * (CHART_H - 2)).toFixed(1)}`).join(' ');
}

/** A closed area under `top`, down to `base` (stacked) or to the axis. */
export function areaPath(top: readonly number[], base: readonly number[] | null, max: number, len: number): string {
  if (top.length < 2) return '';
  const upper = chartPoints(top, max, len).split(' ');
  let lower: string[];
  if (base) {
    lower = chartPoints(base, max, len).split(' ').reverse();
  } else {
    const x = (p: string | undefined) => (p ?? '0,0').split(',')[0];
    lower = [`${x(upper[upper.length - 1])},${CHART_H}`, `${x(upper[0])},${CHART_H}`];
  }
  return `M${[...upper, ...lower].join(' L')} Z`;
}

/** The y of a horizontal guide line. */
export function guideY(value: number, max: number): string {
  return (CHART_H - 1 - (Math.min(value, max) / max) * (CHART_H - 2)).toFixed(1);
}

export interface ChartsVM {
  title: string;
  income: { now: string; area: string };
  power: { text: string; capacity: string; draw: string };
  heat: { text: string; tone: Tone; warnY: string; critY: string; line: string };
  energy: { saved: string; solar: string; draw: string; grid: string } | null;
  pue: { text: string; tone: Tone };
}

export interface StatsVM {
  tiles: { label: string; value: string; title: string; meta?: boolean }[];
  kv: { k: string; v: string }[];
  /** Null until two ticks have been sampled. */
  charts: ChartsVM | null;
  defence: { total: string; kv: { k: string; v: string }[]; status: { text: string; tone: Tone } | null } | null;
  log: { when: string; text: string }[];
  achievements: { got: number; total: number; items: { name: string; goal: string; done: boolean }[] };
}

function chartsVM(g: Game, h: History): ChartsVM | null {
  if (h.draw.length < 2) return null;
  const w = g.world;
  const len = BALANCE.ui.historyTicks;
  const incMax = Math.max(1, ...h.contracts) * INCOME_HEADROOM;
  const pwrMax = Math.max(1, ...h.capacity, ...h.draw) * POWER_HEADROOM;
  const H = BALANCE.heat;
  const tMax = Math.max(H.crit + HEAT_HEADROOM, ...h.hottest);
  const hotNow = h.hottest[h.hottest.length - 1] ?? H.ambient;
  const p = pue(g);
  const m = derive(g).mods;
  let energy: ChartsVM['energy'] = null;
  if (tariffOn(w) || batteryCount(g) > 0 || m.solarPeakW > 0) {
    const max = Math.max(1, ...h.draw, ...h.grid, ...h.solar) * POWER_HEADROOM;
    energy = { saved: `saved ${formatMoney(w.energy.saved)}`, solar: areaPath(h.solar, null, max, len), draw: chartPoints(h.draw, max, len), grid: chartPoints(h.grid, max, len) };
  }
  return {
    title: `The last ${len / BALANCE.time.ticksPerDay} days`,
    income: { now: `${formatMoney(h.contracts[h.contracts.length - 1] ?? 0, 0)}/h`, area: areaPath(h.contracts, null, incMax, len) },
    power: { text: `${formatNumber(w.power.draw)} / ${formatNumber(w.power.capacity)}W`, capacity: chartPoints(h.capacity, pwrMax, len), draw: chartPoints(h.draw, pwrMax, len) },
    heat: { text: `${hotNow.toFixed(1)}°C`, tone: hotNow > H.crit ? 'neg' : hotNow > H.warn ? 'warn-text' : '', warnY: guideY(H.warn, tMax), critY: guideY(H.crit, tMax), line: chartPoints(h.hottest, tMax, len) },
    energy,
    pue: { text: p === null ? 'n/a' : p.toFixed(2), tone: p === null ? '' : p <= PUE_GOOD ? 'pos' : p <= PUE_FAIR ? 'warn-text' : 'neg' },
  };
}

/** The defence card (DESIGN §15.4): from the era attacks start in, or while one is on its way. */
function defenceVM(g: Game): StatsVM['defence'] {
  const w = g.world;
  const D = BALANCE.ddos;
  if (effectiveEra(w) < D.fromTier && !w.ddos.incoming && !w.ddos.active) return null;
  const m = derive(g).mods;
  const pub = publicCompute(g, m);
  const typical = `${formatNumber(Math.round(filteredStrength(pub * D.fracMin, m)))}–${formatNumber(Math.round(filteredStrength(pub * D.fracMax, m)))}`;
  const act = w.ddos.active;
  const leak = ddosLeak(g, m);
  return {
    total: formatNumber(firewallCount(g) * D.firewallAbsorb),
    kv: [
      { k: 'Firewalls', v: `${firewallCount(g)} × ${D.firewallAbsorb}` },
      { k: 'Filtering', v: `${Math.round(m.ddosMult * PERCENT)}% attack strength` },
      { k: 'Typical attack', v: typical },
      { k: 'Record', v: `${w.ddos.repelled} repelled of ${w.ddos.attacks}` },
    ],
    status: act
      ? { text: `Under attack: ${act.ticksLeft}h more${leak > 0 ? `, public compute −${Math.round((1 - ddosFactor(g, m)) * PERCENT)}%` : ', fully absorbed'}`, tone: leak > 0 ? 'neg' : 'pos' }
      : null,
  };
}

export function statsVM(g: Game, h: History): StatsVM {
  const w = g.world;
  const up = w.stats.uptimeHistory;
  const uptime = up.length ? (PERCENT * up.filter(Boolean).length) / up.length : PERCENT;
  const hot = hottestTile(w);
  const got = new Set(g.profile.achievements);
  const shown = achievementsShown(g);
  return {
    tiles: [
      { label: 'Rep', value: String(Math.round(w.reputation)), title: 'Reputation 0–100: bigger offers, and an era goal' },
      { label: 'Clients', value: String(w.contracts.active.length), title: "Clients you host now, your friend's MMO included" },
      { label: 'Uptime', value: `${Math.round(uptime)}%`, title: 'Share of the last day with every client served' },
      { label: '◆ Points', value: String(g.profile.founderPoints), title: 'Founder Points, spent between companies', meta: true },
    ],
    kv: [
      { k: 'Lifetime earnings', v: formatMoney(w.lifetimeEarnings) },
      { k: 'Clients pay', v: `${formatMoney(w.stats.income.contracts, 2)}/h` },
      { k: 'Hottest tile', v: `${hot.t.toFixed(1)}°C at (${hot.x}, ${hot.y})` },
      { k: 'Company', v: `#${g.profile.runs}` },
    ],
    charts: chartsVM(g, h),
    defence: defenceVM(g),
    log: [...h.log].reverse().slice(0, LOG_SHOWN).map((l) => ({ when: formatClock(l.tick).replace('Day ', 'D'), text: l.text })),
    achievements: { got: shown.filter((id) => got.has(id)).length, total: shown.length, items: shown.map((id) => ({ ...ACHIEVEMENT_TEXT[id], done: got.has(id) })) },
  };
}

/** The achievements a profile is shown (V22): every one it can still earn, and a retired studio one only if it has it. */
export function achievementsShown(g: Game): AchievementId[] {
  return ACHIEVEMENT_IDS.filter((id) => !RETIRED_ACHIEVEMENTS.includes(id) || g.profile.achievements.includes(id));
}

// ---- Reports › Records and Timeline (M97, DESIGN §27.8.5) ----

/** A record, from what the game already keeps. */
export interface RecordVM {
  label: string;
  value: string;
  title?: string;
}

const DAY_HOURS = BALANCE.time.ticksPerDay;
const dayOf = (tick: number): string => `day ${Math.floor(tick / DAY_HOURS) + 1}`;

/** The records: this company's, and the profile's across every company. */
export function recordsVM(g: Game): RecordVM[] {
  const w = g.world;
  const p = g.profile;
  const mmo = w.contracts.active.find((c) => c.anchor);
  return [
    { label: 'Fastest to $1M', value: p.fastest1MTicks === null ? 'Not yet' : `${dayOf(p.fastest1MTicks - 1)} (${formatNumber(p.fastest1MTicks)}h)`, title: 'Lifetime earnings of $1,000,000 in one company, the quickest any of yours has done it' },
    { label: 'Earned, this company', value: formatMoney(w.lifetimeEarnings) },
    { label: 'Earned, every company', value: formatMoney(p.totalLifetime + w.lifetimeEarnings) },
    { label: 'Peak load', value: formatNumber(Math.round(w.progress.exp.peakLoad)), title: 'The most compute your clients used at once' },
    { label: 'Clients completed', value: formatNumber(w.progress.exp.contracts), title: 'Contracts that ran their term, and renewals' },
    { label: 'Renewals', value: formatNumber(w.progress.exp.renewals) },
    ...(mmo ? [{ label: mmo.client, value: `${formatNumber(Math.round(anchorPlayers(mmo)))} players`, title: "Your friend's MMO, your first client" }] : []),
    { label: 'Companies founded', value: formatNumber(p.runs) },
    { label: 'Achievements', value: `${p.achievements.length} of ${achievementsShown(g).length}` },
    { label: 'Projects built', value: `${w.infra.built.length} of ${Object.keys(BALANCE.infra).length}` },
    { label: 'Finance studies', value: `${w.research.finance.length} of ${Object.keys(BALANCE.research.finance).length}` },
  ];
}

/** The timeline, newest first, each line stamped with its day. */
export function timelineVM(h: History): { when: string; icon: Milestone['icon']; text: string }[] {
  return [...h.timeline].reverse().map((m) => ({ when: dayOf(m.tick), icon: m.icon, text: m.text }));
}
