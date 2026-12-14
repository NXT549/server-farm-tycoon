// The taskbar's programs (DESIGN §27.2, §27.4, decision RB-L7): which programs exist, their names and icons, and
// the badge that says something there wants the player (v2.0's tab dots, DESIGN §25.9). Pure. Ported from
// src/render/ui.ts renderTabs, then split by program for the Windows 98 desktop (V21).
import { BALANCE } from '../../content/index';
import { derive, effectiveEra, type Game } from '../../core/index';
import { allocate, slotsUsed } from '../../core/queries/contracts';
import { wornRacks } from '../../core/queries/servers';
import { nextEra } from '../../core/queries/goals';
import { siteEra } from '../../core/queries/progressionActs';
import type { IconId } from '../icons/index';
import type { ProgramId } from '../view/state';
import { automationNeedsYou } from './automation';
import { moveReason } from './hud';
import { networkNeedsYou } from './network';

export interface ProgramVM {
  id: ProgramId;
  label: string;
  icon: IconId;
  badge: '' | 'on' | 'bad';
  title: string;
}

/** The Clients program's name: Clients in every era since V22 (DESIGN §28.6). */
export function gigsName(_g: Game): string {
  return 'Clients';
}

/** The Network program shows from its era, and one era early so the act that opens it has a place to go. */
export function networkVisible(g: Game): boolean {
  const next = nextEra(g.world);
  return effectiveEra(g.world) >= BALANCE.tech.sites.era || (next !== null && siteEra(next));
}

/** Something on the Dashboard wants the player: a Founder's Call is waiting, or the move is ready. */
export function companyNeedsYou(g: Game): boolean {
  const next = nextEra(g.world);
  return g.world.story.call !== null || (next !== null && moveReason(g, next) === null);
}

/** Every program the taskbar offers now, in its order. */
export function programsVM(g: Game): ProgramVM[] {
  const w = g.world;
  const alloc = allocate(g);
  // A client short of compute or with no host lights the badge red; an offer that fits a free slot lights it.
  const short = w.contracts.active.some((c) => (alloc.fraction[c.id] ?? 1) < 1);
  const gigOpen = slotsUsed(w) < derive(g).mods.slots && w.contracts.offers.some((o) => o.compute <= alloc.available - alloc.used);
  const list: ProgramVM[] = [
    { id: 'dashboard', label: 'Dashboard', icon: 'dashboard', badge: companyNeedsYou(g) ? 'on' : '', title: "Dashboard: the era, the next move, Founder's Calls" },
    { id: 'room', label: 'Server Room', icon: 'room', badge: '', title: 'Server Room: build, rack and cable your servers' },
    { id: 'clients', label: gigsName(g), icon: 'briefcase', badge: short ? 'bad' : gigOpen ? 'on' : '', title: `${gigsName(g)}: who you host, where they run, and the offers` },
    { id: 'automation', label: 'Automation', icon: 'tasks', badge: automationNeedsYou(g) ? 'on' : '', title: 'Automation: your scripts, their levels, and what they did' },
    { id: 'research', label: 'Research', icon: 'flask', badge: '', title: 'Research: your team, the queues, and what you have learned' },
    { id: 'tuneup', label: 'Tune-up', icon: 'drive', badge: wornRacks(g).length ? 'bad' : '', title: 'Tune-up: service a worn rack and tune it for more compute' },
  ];
  if (networkVisible(g)) list.push({ id: 'network', label: 'Network', icon: 'network', badge: networkNeedsYou(g) ? 'on' : '', title: 'Network: your sites around the world' });
  list.push(
    { id: 'upgrades', label: 'Upgrades', icon: 'upgrade', badge: '', title: 'Upgrades: make what you own better, level by level' },
    { id: 'bank', label: 'Bank', icon: 'bank', badge: '', title: 'Bank: borrow, and repay' },
    { id: 'reports', label: 'Reports', icon: 'chart', badge: '', title: 'Reports: charts, defence and achievements' },
  );
  return list;
}

/** The program to show: the one asked for, or the Server Room when it isn't offered now. */
export function shownProgram(g: Game, want: ProgramId): ProgramId {
  return programsVM(g).some((p) => p.id === want) ? want : 'room';
}

/** Hours in half a day: the tray clock reads like a desk clock (2:00 PM). A unit conversion, not a tunable. */
const HALF_DAY = 12;

/** The tray clock: the in-game day and hour, with the season and year in its tooltip. */
export function trayClock(g: Game): { text: string; title: string } {
  const perDay = BALANCE.time.ticksPerDay;
  const t = g.world.tick;
  const day = Math.floor(t / perDay) + 1;
  const hour = t % perDay;
  const h12 = hour % HALF_DAY === 0 ? HALF_DAY : hour % HALF_DAY;
  return { text: `Day ${day}  ${h12}:00 ${hour < HALF_DAY ? 'AM' : 'PM'}`, title: 'One hour in the game is one second at 1× speed' };
}

// ---- The console's nav rail (V24, DESIGN §30.2, decision LK1) ----

/** The nav rail's entries: seven places, each covering one or more programs. */
export type NavId = 'room' | 'clients' | 'automation' | 'upgrades' | 'research' | 'network' | 'company';

export interface NavVM {
  id: NavId;
  label: string;
  icon: IconId;
  badge: '' | 'on' | 'bad';
  title: string;
  /** The program a press opens. */
  home: ProgramId;
}

/** Company takes in the Dashboard (its Overview), the Bank and Reports; Tune-up opens from a rack or an alert. */
const NAV_OF: Record<ProgramId, NavId> = {
  room: 'room',
  tuneup: 'room',
  clients: 'clients',
  automation: 'automation',
  upgrades: 'upgrades',
  research: 'research',
  network: 'network',
  dashboard: 'company',
  bank: 'company',
  reports: 'company',
};

/** The nav entry a program sits under. */
export function navOf(program: ProgramId): NavId {
  return NAV_OF[program];
}

/** The programs Company's tabs switch between, in order. */
export const COMPANY_TABS: readonly { id: ProgramId; label: string }[] = [
  { id: 'dashboard', label: 'Overview' },
  { id: 'bank', label: 'Bank' },
  { id: 'reports', label: 'Reports' },
];

/** The nav rail now: the programs' badges gathered under their entries. Network shows as it does on the taskbar. */
export function navVM(g: Game): NavVM[] {
  const progs = programsVM(g);
  const badge = (ids: readonly ProgramId[]): NavVM['badge'] => {
    const b = ids.map((id) => progs.find((p) => p.id === id)?.badge ?? '');
    return b.includes('bad') ? 'bad' : b.includes('on') ? 'on' : '';
  };
  const list: NavVM[] = [
    { id: 'room', label: 'Room', icon: 'room', badge: badge(['room', 'tuneup']), title: 'Server Room: build, rack and cable your servers', home: 'room' },
    { id: 'clients', label: gigsName(g), icon: 'briefcase', badge: badge(['clients']), title: `${gigsName(g)}: who you host, where they run, and the offers`, home: 'clients' },
    { id: 'automation', label: 'Automation', icon: 'tasks', badge: badge(['automation']), title: 'Automation: your scripts, their levels, and what they did', home: 'automation' },
    { id: 'upgrades', label: 'Upgrades', icon: 'upgrade', badge: badge(['upgrades']), title: 'Upgrades: make what you own better', home: 'upgrades' },
    { id: 'research', label: 'Research', icon: 'flask', badge: badge(['research']), title: 'Research: your team, the queues, and what you have learned', home: 'research' },
  ];
  if (networkVisible(g)) list.push({ id: 'network', label: 'Network', icon: 'network', badge: badge(['network']), title: 'Network: your sites around the world', home: 'network' });
  list.push({ id: 'company', label: 'Company', icon: 'dashboard', badge: badge(['dashboard', 'bank', 'reports']), title: "Company: where you stand, the next move, Founder's Calls, the bank and reports", home: 'dashboard' });
  return list;
}
