// The Statistics window (DESIGN §27.4, decision RB-L7): what v2.0's top bar, objective card and alert pills showed,
// plus what was hidden in tabs (reputation, fans, ◆, sites), always on screen down the right of the desktop. Pure:
// built on the HUD selectors, so the numbers and their tooltips are the ones the legacy top bar had.
import { BALANCE } from '../../content/index';
import { derive, type Game } from '../../core/index';
import { roleCompute } from '../../core/queries/contracts';
import { reachMult } from '../../core/queries/sites';
import type { IconId } from '../icons/index';
import { formatNumber } from '../text/format';
import { alertsVM, objectiveVM, playersOnline, topBarVM, type AlertVM, type ObjectiveVM, type TopBarVM } from './hud';
import { bankruptBanner } from './screens';

const PERCENT = 100;

export interface StatRow {
  label: string;
  value: string;
  tone?: '' | 'pos' | 'neg' | 'warn-text' | 'meta-text';
  title?: string;
}

export interface StatSection {
  id: 'money' | 'company' | 'machines' | 'studio' | 'network';
  head: string;
  icon: IconId;
  rows: StatRow[];
  /** Machines: the power bar (0–100) and its tone. */
  meter?: { pct: number; tone: '' | 'warn' | 'bad'; title: string };
}

export interface StatisticsVM {
  /** A bankruptcy countdown, above the alerts. */
  banner: string | null;
  alerts: AlertVM[];
  sections: StatSection[];
  objective: ObjectiveVM | null;
  top: TopBarVM;
}

function serverCounts(g: Game): { online: number; total: number } {
  let online = 0;
  let total = 0;
  for (const e of derive(g).holders) {
    for (const s of e.slots ?? []) {
      if (!s) continue;
      total += 1;
      if (s.status === 'online') online += 1;
    }
  }
  return { online, total };
}

export function statisticsVM(g: Game): StatisticsVM {
  const w = g.world;
  const top = topBarVM(g);
  const m = derive(g).mods;
  const servers = serverCounts(g);
  const compute = roleCompute(g, 'contracts', m) + roleCompute(g, 'dev', m) + roleCompute(g, 'live', m);
  const sections: StatSection[] = [
    {
      id: 'money',
      head: 'MONEY',
      icon: 'cash',
      rows: [
        { label: 'Cash:', value: top.cash.text, tone: top.cash.negative ? 'neg' : '', title: top.cash.title },
        { label: 'Income:', value: top.cash.income, tone: top.cash.incomePositive ? 'pos' : 'neg', title: 'Net cash per game hour, averaged over the last few hours' },
      ],
    },
    {
      id: 'company',
      head: 'COMPANY',
      icon: 'building',
      rows: [
        { label: 'Era:', value: `${top.era.name} (${top.era.id}/${top.era.of})`, title: top.era.title },
        { label: 'Reputation:', value: String(Math.round(w.reputation)), title: 'Clients and players trust a reliable host. Served contracts raise it; cancelled ones cost it.' },
        ...(g.profile.founderPoints > 0 ? [{ label: 'Founder Points:', value: `◆ ${formatNumber(g.profile.founderPoints)}`, tone: 'meta-text' as const, title: 'Earned by selling a company; spent on skills between companies' }] : []),
      ],
    },
    {
      id: 'machines',
      head: 'MACHINES',
      icon: 'computer',
      rows: [
        { label: 'Servers:', value: `${formatNumber(servers.online)} on / ${formatNumber(servers.total)}`, title: 'Servers online, out of every server you own' },
        { label: 'Compute:', value: formatNumber(Math.round(compute)), title: 'Compute your online servers deliver, on gigs, builds and live games together' },
        { label: 'Hottest:', value: top.heat.text, tone: top.heat.level === 'bad' ? 'neg' : top.heat.level === 'warn' ? 'warn-text' : '', title: top.heat.title },
      ],
      meter: { pct: Math.min(PERCENT, PERCENT * top.power.load), tone: top.power.level === 'ok' ? '' : top.power.level, title: `${top.power.text}. ${top.power.title}` },
    },
    {
      id: 'studio',
      head: 'STUDIO',
      icon: 'gamepad',
      rows: [
        { label: 'Players:', value: top.players.live ? formatNumber(playersOnline(g)) : '—', title: top.players.title },
        { label: 'Fans:', value: formatNumber(Math.floor(w.studio.fans)), title: "Fans raise every game's audience and the next launch" },
        { label: 'Live games:', value: String(w.studio.games.length), title: 'Games your players can play now' },
      ],
    },
  ];
  if (w.sites.length > 0) {
    const lowest = Math.min(...w.sites.map((s) => s.health));
    sections.push({
      id: 'network',
      head: 'NETWORK',
      icon: 'network',
      rows: [
        { label: 'Sites:', value: `HQ + ${w.sites.length}`, title: 'Remote sites add capacity and reach' },
        { label: 'Reach:', value: `×${reachMult(w).toFixed(2)}`, title: "Every remote site widens every game's audience" },
        { label: 'Lowest health:', value: `${Math.round(PERCENT * lowest)}%`, tone: lowest < BALANCE.automation.siteServiceAt ? 'warn-text' : '', title: 'A site loses capacity as its health falls. Service it in the Network program.' },
      ],
    });
  }
  return { banner: bankruptBanner(g), alerts: alertsVM(g), sections, objective: objectiveVM(g), top };
}
