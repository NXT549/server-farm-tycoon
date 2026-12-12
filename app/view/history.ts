// What the Stats view remembers (rebuild step 8.7, DESIGN §16.2): the chart samples, one per tick, and the event log.
// View-only: never saved, so a reload starts the charts fresh, as in the legacy. Ported from src/render/history.ts;
// the log replaces the legacy world.events.log, which the rebuild dropped (ARCHITECTURE §2.5): the same lines (random
// events and DDoS), worded by eventText, which the parity test holds to the legacy toasts.
import { BALANCE, type EraId } from '../../content/index';
import { derive, type Game, type GameEvent } from '../../core/index';
import type { IconId } from '../icons/index';
import { eventText } from '../text/en';
import { TIMELINE_TEXT } from '../text/timeline';

export interface LogLine {
  /** The tick the event happened in. */
  tick: number;
  text: string;
}

export interface History {
  /** What every client paid, per tick (the anchor's included). */
  contracts: number[];
  draw: number[];
  capacity: number[];
  /** Hottest floor tile, °C. */
  hottest: number[];
  /** W bought from the grid and W from Rooftop Solar (DESIGN §22.5). */
  grid: number[];
  solar: number[];
  /** Random events and DDoS lines, oldest first, at most BALANCE.events.logSize. */
  log: LogLine[];
  /** Reports › Timeline (M97): the milestones seen happen since the charts started, oldest first. */
  timeline: Milestone[];
  /** What was already true at the last sample (null until the first: a loaded game's past is not news). */
  seen: Seen | null;
}

export interface Milestone {
  tick: number;
  icon: IconId;
  text: string;
}

interface Seen {
  server: boolean;
  contract: boolean;
  renewal: boolean;
  site: boolean;
  hire: boolean;
  era: number;
  projects: number;
}

function seenNow(g: Game): Seen {
  const w = g.world;
  return {
    server: derive(g).servers.length > 0,
    // Your friend's MMO is signed from the start: the first contract is the first client you take on.
    contract: w.contracts.active.some((c) => !c.anchor) || w.contracts.completed > 0,
    renewal: w.progress.exp.renewals > 0,
    site: w.sites.length > 0,
    hire: w.research.staff.length > 0,
    era: w.era,
    projects: w.infra.built.length,
  };
}

/** The milestones between two samples: first times, each era move, each project built. */
function milestones(g: Game, was: Seen, now: Seen, tick: number): Milestone[] {
  const out: Milestone[] = [];
  const first = (key: 'server' | 'contract' | 'renewal' | 'site' | 'hire', icon: IconId): void => {
    if (now[key] && !was[key]) out.push({ tick, icon, text: TIMELINE_TEXT[key] });
  };
  first('server', 'rack');
  first('contract', 'briefcase');
  first('renewal', 'heart');
  first('site', 'network');
  first('hire', 'people');
  for (let e = was.era + 1; e <= now.era; e++) out.push({ tick, icon: 'trendUp', text: TIMELINE_TEXT.era(e as EraId) });
  for (const id of g.world.infra.built.slice(was.projects, now.projects)) out.push({ tick, icon: 'globe', text: TIMELINE_TEXT.project(id) });
  return out;
}

export function emptyHistory(): History {
  return { contracts: [], draw: [], capacity: [], hottest: [], grid: [], solar: [], log: [], timeline: [], seen: null };
}

/** Clears it in place (a loaded or new company starts the charts fresh). */
export function resetHistory(h: History): void {
  Object.assign(h, emptyHistory());
}

function push(list: number[], v: number): void {
  list.push(v);
  if (list.length > BALANCE.ui.historyTicks) list.shift();
}

/** The legacy log took these: random events and the DDoS lines. */
const LOGGED = /^(event|ddos)\./;

/** Samples the game after one tick, and logs that tick's events. */
export function recordTick(h: History, g: Game, events: readonly GameEvent[]): void {
  const w = g.world;
  push(h.contracts, w.stats.income.contracts);
  push(h.draw, w.power.draw);
  push(h.capacity, w.power.capacity);
  push(h.hottest, w.room.temps.reduce((a, t) => Math.max(a, t), BALANCE.heat.ambient));
  push(h.grid, w.energy.last.gridW);
  push(h.solar, w.energy.last.solarW);
  // tick() has already moved the clock on: the events happened in the tick before.
  const at = w.tick - 1;
  for (const e of events) {
    if (!LOGGED.test(e.t)) continue;
    const line = eventText(e);
    if (line && line.level !== 'card') h.log.push({ tick: at, text: line.text });
  }
  if (h.log.length > BALANCE.events.logSize) h.log.splice(0, h.log.length - BALANCE.events.logSize);
  // The timeline: what became true since the last sample. A company in its first hour starts from nothing (a new
  // game starts paused, so its first server is often bought before the first hour); a game opened later notes what
  // is already true, since its past is not news (the charts start fresh too, RB-L4).
  const now = seenNow(g);
  const was = h.seen ?? (w.tick <= 1 ? { server: false, contract: false, renewal: false, site: false, hire: false, era: w.era, projects: 0 } : now);
  h.timeline.push(...milestones(g, was, now, at));
  h.seen = now;
}
