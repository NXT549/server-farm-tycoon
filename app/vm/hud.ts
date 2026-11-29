// HUD view-models (rebuild step 8.2, docs/ARCHITECTURE.md Phase 8): the top bar, the objective card and the
// alert pills as plain data. Pure selectors over the Game: they read, never write, and run under Node in
// tests. Components in app/ui/hud/ draw them; a pill's button is a HudAction the shell turns into a command
// or a view change, so the vm never touches the store. Ported from src/render/hud.ts.
import { BALANCE, type EraId, type HolidayId, type Season } from '../../content/index';
import { check, derive, effectiveEra, eraDef, type Game, type Reason, type Speed } from '../../core/index';
import { MAX_ERA } from '../../core/derived/mods';
import { availability } from '../../core/queries/availability';
import { holidayAt, seasonOf, yearOf } from '../../core/queries/calendar';
import { ddosFactor, ddosLeak, defenceOf, filteredStrength } from '../../core/queries/ddos';
import { batteryCapacity, tariffBand, tariffMult, type TariffBand } from '../../core/queries/energy';
import { eraGoals, nextEra, type GoalKind } from '../../core/queries/goals';
import { hottestTile } from '../../core/queries/heat';
import { moveCost, siteEra } from '../../core/queries/progressionActs';
import { failedServers, repairAllCost, serviceAllCost, wornRacks } from '../../core/queries/servers';
import { openLocations } from '../../core/queries/sites';
import { hostCluster } from '../../core/queries/studio';
import { eraName, GOAL_LABEL } from '../text/era';
import { reasonText } from '../text/en';
import { formatMoney, formatNumber, formatSignedMoney } from '../text/format';
import { HOLIDAY_LABEL, SEASON_LABEL } from '../text/labels';
import { CALL_TEXT } from '../text/story';
import type { IconId } from '../icons/index';
import { ERA_ICON, HOLIDAY_ICON_ID, SEASON_ICON_ID } from '../icons/maps';
import type { ProgramId } from '../view/state';
import type { EntityKind } from '../../content/index';

/** What an alert's button, or the objective's, does. The shell runs it (app/ui/shell.ts runHud). */
export type HudAction =
  | { k: 'program'; program: ProgramId }
  | { k: 'build'; item: EntityKind }
  | { k: 'overlay'; overlay: 'heat' | 'power' }
  | { k: 'repairAll' }
  | { k: 'tuneAll' };

/** A meter turns amber above this share of its capacity (the legacy bar's threshold). */
const POWER_WARN_LOAD = 0.85;
/** Income under this is shown with cents. */
const CENTS_BELOW = 10;
const WATTS_PER_KW = 1000;
const KW_WHOLE_FROM = 10_000;
const PERCENT = 100;
const MAX_ALERTS = 3;

export type Level = 'ok' | 'warn' | 'bad';

export function formatWatts(w: number): string {
  return w >= WATTS_PER_KW ? `${(w / WATTS_PER_KW).toFixed(w >= KW_WHOLE_FROM ? 0 : 1)} kW` : `${formatNumber(w)} W`;
}

/** Players online across every live game: the load on your servers (DESIGN §25.3). */
export function playersOnline(g: Game): number {
  return g.world.studio.games.reduce((a, x) => a + x.players, 0);
}

// ---- Top bar ----

export interface TopBarVM {
  era: { id: EraId; icon: IconId; name: string; of: number; title: string };
  cash: { text: string; negative: boolean; income: string; incomePositive: boolean; title: string };
  players: { live: boolean; text: string; label: string; title: string };
  power: { load: number; level: Level; text: string; title: string };
  heat: { level: Level; text: string; title: string };
  clock: { text: string; when: string; whenIcon: IconId; holiday: boolean; title: string };
  speed: Speed;
}

export function topBarVM(g: Game): TopBarVM {
  const w = g.world;
  const era = effectiveEra(w);
  const def = eraDef(era);
  const hist = w.stats.incomeHistory;
  const income = hist.length ? hist.reduce((a, b) => a + b, 0) / hist.length : 0;
  const live = w.studio.games.length > 0;

  const { draw, capacity, overloaded } = w.power;
  const load = capacity > 0 ? draw / capacity : 1;
  const band: TariffBand = tariffBand(w);
  const priceNote = band === 'flat' ? '' : ` Electricity ×${tariffMult(w)} now (${band}).`;
  const cap = batteryCapacity(g);
  const batt = cap > 0 ? ` Batteries ${Math.round((PERCENT * w.energy.stored) / cap)}% full.` : '';
  const solar = w.energy.last.solarW > 0 ? ` Solar ${formatWatts(w.energy.last.solarW)}.` : '';

  const hot = hottestTile(w).t;
  const H = BALANCE.heat;
  const heatLevel: Level = hot > H.crit ? 'bad' : hot > H.warn ? 'warn' : 'ok';

  const holiday = holidayAt(w.tick);
  const season: Season = seasonOf(w.tick);
  const perDay = BALANCE.time.ticksPerDay;

  return {
    era: { id: era, icon: ERA_ICON[era], name: def.name, of: MAX_ERA, title: `Era ${era} of ${MAX_ERA}: ${def.name}. The Dashboard has your goals; Research, your tech.` },
    cash: {
      text: formatMoney(Math.floor(w.cash)),
      negative: w.cash < 0,
      income: `${formatSignedMoney(income, Math.abs(income) < CENTS_BELOW ? 2 : 0)}/h`,
      incomePositive: income >= 0,
      title: "Cash. Buying never takes you below $0; bills and penalties can. 48 hours below $0 and you're bankrupt.",
    },
    players: {
      live,
      text: live ? formatNumber(playersOnline(g)) : '—',
      label: live ? 'players online' : 'no game live',
      title: live ? 'Players online across your games. They are the load on your servers: keep enough compute for them.' : 'No game is live yet. Build and launch your game in the Studio.',
    },
    power: {
      load,
      level: overloaded ? 'bad' : load > POWER_WARN_LOAD ? 'warn' : 'ok',
      text: `${formatWatts(draw)} / ${formatWatts(capacity)}`,
      title: `Power: ${formatNumber(draw)} W of ${formatNumber(capacity)} W. Over capacity, servers trip.${priceNote}${batt}${solar}`,
    },
    heat: {
      level: heatLevel,
      text: `${Math.round(hot)}°C`,
      title: `Hottest tile ${hot.toFixed(1)}°C. Above ${H.warn}°C servers wear faster; above ${H.crit}°C they fail. Press H for the heat map.`,
    },
    clock: {
      text: `Day ${Math.floor(w.tick / perDay) + 1} · ${String(w.tick % perDay).padStart(2, '0')}:00`,
      when: holiday ? HOLIDAY_LABEL[holiday as HolidayId] : `${SEASON_LABEL[season]} · Y${yearOf(w.tick)}`,
      whenIcon: holiday ? HOLIDAY_ICON_ID[holiday as HolidayId] : SEASON_ICON_ID[season],
      holiday: holiday !== null,
      title: '1 hour in game = 1 second at 1×',
    },
    speed: w.speed,
  };
}

// ---- Objective card (DESIGN §25.9): the era, the next turning point, the one primary action ----

export interface GoalVM {
  kind: GoalKind;
  label: string;
  have: number;
  need: number;
  met: boolean;
}

export type ObjectiveBody =
  | { kind: 'move'; goals: GoalVM[]; label: string; /** Why it cannot happen yet, or null. */ blocked: string | null; title: string; /** The Network era's act is choosing a site in the Network tab. */ toNetwork: boolean }
  | { kind: 'won' }
  | { kind: 'finish'; lifetime: string; target: string; pct: number };

export interface ObjectiveVM {
  icon: IconId;
  name: string;
  /** "Next: Garage", or "The last era". */
  next: string;
  nextIcon: IconId | null;
  body: ObjectiveBody;
}

/** The goals for moving into `era`, as the objective card and the Company tab show them. */
export function goalVMs(g: Game, era: EraId): GoalVM[] {
  return eraGoals(g, era).map((x): GoalVM => ({ kind: x.kind, label: GOAL_LABEL[x.kind], have: x.have, need: x.need, met: x.met }));
}

/** Why the move into `next` can't happen now, or null. The Network era's move needs a location: the first open one. */
export function moveReason(g: Game, next: EraId): Reason | null {
  return check(g, { t: 'era.advance', ...(siteEra(next) ? { location: openLocations(g.world)[0] } : {}) });
}

/** Null while no company runs (the end and rebirth screens own the room then). */
export function objectiveVM(g: Game): ObjectiveVM | null {
  const w = g.world;
  if (w.status !== 'running') return null;
  const era = effectiveEra(w);
  const def = eraDef(era);
  const next = nextEra(w);
  const head = { icon: ERA_ICON[era], name: def.name, next: next ? `Next: ${eraName(next)}` : 'The last era', nextIcon: next ? ERA_ICON[next] : null };
  if (next) {
    const goals = goalVMs(g, next);
    const cost = moveCost(next, derive(g).mods);
    const toNetwork = siteEra(next);
    const reason = moveReason(g, next);
    const label = goals.every((x) => x.met) && w.cash < cost ? `Save up: ${formatMoney(Math.max(0, w.cash))} / ${formatMoney(cost)}` : `${eraDef(next).act} · ${formatMoney(cost)}`;
    return { ...head, body: { kind: 'move', goals, label, blocked: reason ? reasonText(reason, 'era.advance') : null, title: reason ? reasonText(reason, 'era.advance') : 'Everything you built comes with you', toNetwork } };
  }
  if (w.win.reached) return { ...head, body: { kind: 'won' } };
  const target = BALANCE.economy.winLifetime;
  return { ...head, body: { kind: 'finish', lifetime: formatMoney(Math.min(target, w.lifetimeEarnings)), target: formatMoney(target), pct: Math.min(PERCENT, (PERCENT * w.lifetimeEarnings) / target) } };
}

// ---- Alert pills (DESIGN §25.9): problems with their fix on the pill, worst first ----

export interface AlertVM {
  level: 'bad' | 'warn';
  icon: IconId;
  text: string;
  title: string;
  button?: { label: string; action: HudAction };
}

export function alertsVM(g: Game): AlertVM[] {
  const w = g.world;
  if (w.status !== 'running') return [];
  const out: AlertVM[] = [];
  const m = derive(g).mods;
  // A Founder's Call waits for an answer (DESIGN §25.7).
  const call = w.story.call;
  if (call) {
    const hours = Math.max(0, call.until - w.tick);
    out.push({ level: 'warn', icon: 'scroll', text: `${CALL_TEXT[call.id]?.title ?? call.id}: a decision for you`, title: `Answer in ${hours}h or the default stands`, button: { label: 'Decide', action: { k: 'program', program: 'dashboard' } } });
  }
  if (w.power.overloaded) {
    out.push({ level: 'bad', icon: 'bolt', text: 'Power overload: servers are tripping', title: 'Draw is over capacity. Add power, or sell some servers.', ...(availability(w, 'pdu').ok ? { button: { label: 'Add a PDU', action: { k: 'build', item: 'pdu' } } } : {}) });
  }
  const failed = failedServers(g).length;
  if (failed) {
    out.push({ level: 'bad', icon: 'wrench', text: `${failed} server${failed > 1 ? 's' : ''} failed`, title: 'Failed servers earn nothing until repaired.', button: { label: `Repair · ${formatMoney(repairAllCost(g, m))}`, action: { k: 'repairAll' } } });
  }
  const act = w.ddos.active;
  if (act && ddosLeak(g, m) > 0) {
    out.push({ level: 'bad', icon: 'shield', text: `DDoS: public services down ${Math.round((1 - ddosFactor(g, m)) * PERCENT)}%, ${act.ticksLeft}h left`, title: `Attack ${Math.round(filteredStrength(act.strength, m))} against your defence of ${Math.round(defenceOf(g))}. Firewalls absorb attacks.` });
  } else if (w.ddos.incoming) {
    const inc = w.ddos.incoming;
    const eff = Math.round(filteredStrength(inc.strength, m));
    const def = Math.round(defenceOf(g));
    if (def < eff) {
      out.push({ level: 'warn', icon: 'shield', text: `DDoS in ${Math.max(0, inc.startsAt - w.tick)}h: ${eff} vs your defence ${def}`, title: 'Threat intel. Firewalls absorb attack traffic.', ...(availability(w, 'firewall').ok ? { button: { label: 'Add a Firewall', action: { k: 'build', item: 'firewall' } } } : {}) });
    }
  }
  const lag = w.studio.games.find((x) => x.launchTicks === 0 && (x.served < 1 || !hostCluster(g, x)));
  if (lag) {
    out.push({ level: 'bad', icon: 'snail', text: hostCluster(g, lag) ? `${lag.title} is lagging: ${Math.floor(PERCENT * lag.served)}% served` : `${lag.title} is offline: no servers host it`, title: 'Players leave a laggy game and its rating falls. Give its cluster more servers.', button: { label: 'Fix it', action: { k: 'program', program: 'studio' } } });
  }
  const H = BALANCE.heat;
  const cols = w.room.cols;
  if (Object.values(w.entities).some((e) => e.slots?.some((x) => x?.status === 'online') && (w.room.temps[e.y * cols + e.x] ?? 0) > H.crit)) {
    out.push({ level: 'bad', icon: 'fire', text: `A rack is over ${H.crit}°C: servers may fail`, title: 'Add cooling next to it.', button: { label: 'Show heat', action: { k: 'overlay', overlay: 'heat' } } });
  }
  const worn = wornRacks(g).length;
  if (worn) {
    out.push({ level: 'warn', icon: 'toolbox', text: `${worn} rack${worn > 1 ? 's' : ''} worn out`, title: `Worn servers may fail. A Quick tune services them (wear back to 0, no downtime) and gives +${Math.round(BALANCE.tune.base * PERCENT)}% compute for ${BALANCE.tune.ticks}h.`, button: { label: `Quick tune · ${formatMoney(serviceAllCost(g, m))}`, action: { k: 'tuneAll' } } });
  }
  for (const e of w.events.active) {
    out.push({ level: 'warn', icon: 'sun', text: `Heatwave: server heat ×${BALANCE.events.heatwave.mult}, ${e.ticksLeft}h left`, title: 'Everything runs hotter for a while.' });
  }
  return out.slice(0, MAX_ALERTS);
}
