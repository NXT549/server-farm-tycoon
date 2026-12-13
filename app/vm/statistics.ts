// The Statistics window (DESIGN §27.4, decision RB-L7): what v2.0's top bar, objective card and alert pills showed,
// plus what was hidden in tabs (reputation, ◆, sites), always on screen down the right of the desktop. Pure: built
// on the HUD selectors, so the numbers and their tooltips are the ones the top bar has. V22 (DESIGN §28.6): Load and
// Clients replace Players and the Studio, and Automation shows how far the company runs itself. M109 (V23, decision
// UI1): the window drew below the fold at 1280×720 once V22 added Clients and Automation, the next era's goals with it,
// so Money and Company are one section, Automation is one line until a script is learned, and the window draws the
// next era first (app/ui/desktop/Statistics.tsx).
import { BALANCE, SCRIPT_IDS } from '../../content/index';
import { derive, type Game } from '../../core/index';
import { MAX_AUTOMATION, automationFee, automationLevel, handsOff, scriptLearned } from '../../core/queries/automation';
import { onlineCompute, slotsUsed } from '../../core/queries/contracts';
import { reachMult } from '../../core/queries/sites';
import type { IconId } from '../icons/index';
import { formatMoney, formatNumber } from '../text/format';
import { alertsVM, mmoPlayers, objectiveVM, topBarVM, type AlertVM, type ObjectiveVM, type TopBarVM } from './hud';
import { bankruptBanner } from './screens';

const PERCENT = 100;
/** Decimals for the scripts' fees: a Basement script costs cents an hour. */
const FEE_CENTS = 2;

export interface StatRow {
  label: string;
  value: string;
  tone?: '' | 'pos' | 'neg' | 'warn-text' | 'meta-text';
  title?: string;
}

export interface StatSection {
  id: 'company' | 'machines' | 'clients' | 'automation' | 'network';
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
  const compute = onlineCompute(g, m);
  const players = mmoPlayers(g);
  const mmo = w.contracts.active.find((c) => c.anchor);
  const off = handsOff(w);
  const learned = SCRIPT_IDS.some((id) => scriptLearned(w, id));
  const sections: StatSection[] = [
    {
      id: 'company',
      head: 'COMPANY',
      icon: 'cash',
      rows: [
        { label: 'Cash:', value: top.cash.text, tone: top.cash.negative ? 'neg' : '', title: top.cash.title },
        { label: 'Income:', value: top.cash.income, tone: top.cash.incomePositive ? 'pos' : 'neg', title: 'Net cash per game hour, averaged over the last few hours' },
        { label: 'Era:', value: `${top.era.name} (${top.era.id}/${top.era.of})`, title: top.era.title },
        { label: 'Reputation:', value: String(Math.round(w.reputation)), title: 'Clients trust a reliable host, and the best offers go to the trusted. Served contracts raise it; cancelled ones cost it.' },
        ...(g.profile.founderPoints > 0 ? [{ label: 'Founder Points:', value: `◆ ${formatNumber(g.profile.founderPoints)}`, tone: 'meta-text' as const, title: 'Earned by selling a company; spent on skills between companies' }] : []),
      ],
    },
    {
      id: 'clients',
      head: 'CLIENTS',
      icon: 'briefcase',
      rows: [
        { label: 'Load:', value: top.load.text, title: top.load.title },
        { label: 'Clients:', value: `${slotsUsed(w)} / ${m.slots}`, title: "Contracts you run, of the slots you have. Your friend's MMO doesn't take one." },
        ...(players !== null && mmo ? [{ label: 'Players:', value: formatNumber(Math.round(players)), title: `Players online in ${mmo.client}, your friend's MMO. It grows while it is fully served.` }] : []),
      ],
    },
    {
      id: 'machines',
      head: 'MACHINES',
      icon: 'computer',
      rows: [
        { label: 'Servers:', value: `${formatNumber(servers.online)} on / ${formatNumber(servers.total)}`, title: 'Servers online, out of every server you own' },
        { label: 'Compute:', value: formatNumber(Math.round(compute)), title: 'Compute your online servers at HQ deliver, before network hops' },
        { label: 'Hottest:', value: top.heat.text, tone: top.heat.level === 'bad' ? 'neg' : top.heat.level === 'warn' ? 'warn-text' : '', title: top.heat.title },
      ],
      meter: { pct: Math.min(PERCENT, PERCENT * top.power.load), tone: top.power.level === 'ok' ? '' : top.power.level, title: `${top.power.text}. ${top.power.title}` },
    },
    {
      id: 'automation',
      head: 'AUTOMATION',
      icon: 'tasks',
      rows: learned ? [
        { label: 'Level:', value: `${automationLevel(w)} / ${MAX_AUTOMATION}`, title: "Every learned script's level, added up: the eras ask for it. Every script at its last level in Autonomy puts the lights out." },
        { label: 'Hands-off:', value: off === null ? '—' : `${Math.round(PERCENT * off)}%`, tone: off !== null && off >= 1 ? 'pos' : '', title: "The share of yesterday's chores your scripts did" },
        { label: 'Fees:', value: `${formatMoney(automationFee(g, m), FEE_CENTS)}/h`, title: 'What running scripts cost an hour. Switch them on and level them in the Automation program.' },
      ] : [
        { label: 'Scripts:', value: 'None yet', title: 'Do a chore by hand often enough and you learn its script, which can then do it for you. See the Automation program.' },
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
        { label: 'Reach:', value: `×${reachMult(w).toFixed(2)}`, title: "Every remote site makes new offers, and your friend's MMO, bigger" },
        { label: 'Lowest health:', value: `${Math.round(PERCENT * lowest)}%`, tone: lowest < BALANCE.scripts.siteOps.serviceAt ? 'warn-text' : '', title: 'A site loses capacity as its health falls. Service it in the Network program.' },
      ],
    });
  }
  return { banner: bankruptBanner(g), alerts: alertsVM(g), sections, objective: objectiveVM(g), top };
}
