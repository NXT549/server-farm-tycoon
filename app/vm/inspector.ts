// The inspector's view-model (rebuild step 8.4, DESIGN §25.9): what is selected in the room, as a header with a row of
// stat tiles, the cluster card, the rack's servers, its parts, and the sell button. Pure: it reads the Game and returns
// plain data; every button carries the command it sends (app/vm/buttons.ts). Ported from src/render/inspector.ts.
import { BALANCE, PART_SLOTS, SERVER_KINDS, type EntityKind, type PartSlot, type Role, type ServerBuild, type ServerKind, type ServerStatus } from '../../content/index';
import { check, derive, type Entity, type Game, type Server } from '../../core/index';
import { availability, partOpen } from '../../core/queries/availability';
import { sellValue } from '../../core/queries/build';
import { rackCompute } from '../../core/queries/contracts';
import { defenceOf } from '../../core/queries/ddos';
import { batteryCapacity, batteryCount, batteryMode } from '../../core/queries/energy';
import { coolingOf, tempAt } from '../../core/queries/heat';
import { serverDraws, serverWatts } from '../../core/queries/power';
import { partPrice, repairCostOf, serverPriceIn, serverRefund } from '../../core/queries/prices';
import { expandRackPrice, fillRackPlan, fitsIn, nextRackSize, refitCost, serviceRackCost } from '../../core/queries/servers';
import { partDef, placedStats, rackBuild, rackRole } from '../../core/queries/stats';
import { isNode } from '../../core/derived/topology';
import { formatMoney, formatNumber } from '../text/format';
import { BUILD_DEFS, PART_BLURB, PART_LABEL, PART_SLOT_LABEL, ROLE_LABEL, SERVER_LABEL, SERVER_SHORT } from '../text/labels';
import { buttonFor, type ButtonVM, type ChipVM } from './buttons';
import { clusterCardVM, portsText, type ClusterCardVM } from './cluster';
import type { IconId } from '../icons/index';
import { ENTITY_ICON } from '../icons/maps';

const TENTH = 10; // one decimal at most: 6.6 cooling, 11 compute
const KILO = 1000; // W per kW, Wh per kWh
const PERCENT = 100;

/** One decimal at most. */
export function trim(n: number): string {
  return String(Math.round(n * TENTH) / TENTH);
}

/** 750 W, 1.2 kW: short enough for a stat tile. */
export function wattsText(w: number): string {
  return w >= KILO ? `${(w / KILO).toFixed(1)} kW` : `${formatNumber(w)} W`;
}

const kwh = (wh: number): string => (wh / KILO).toFixed(1);
const mult = (x: number): string => `×${x.toFixed(2)}`;

export interface TileVM {
  label: string;
  value: string;
  cls: '' | 'neg' | 'warn-text';
}

const tile = (label: string, value: string, cls: TileVM['cls'] = ''): TileVM => ({ label, value, cls });

export interface SlotVM {
  index: number;
  pip: ServerStatus | 'empty';
  /** An occupied slot: the server's name and its state ("online", "repairing (3h)"). */
  name: string | null;
  status: string;
  health: { pct: number; worn: boolean; title: string } | null;
  /** An empty slot: one button per kind this rack takes. */
  add: ButtonVM[];
  repair: ButtonVM | null;
  sell: ButtonVM | null;
}

export interface ServersCardVM {
  slots: SlotVM[];
  /** Service, when something is worn. */
  service: ButtonVM | null;
  /** Fill with…, and Grow. */
  controls: ButtonVM[];
}

/** A part's chip: which part it fits, for the Upgrade Impact box. */
export interface PartChipVM extends ChipVM {
  part: string;
}

export interface PartsVM {
  /** "×1.20 compute · ×1.10 W · ×1.00 heat". */
  summary: string;
  rows: { label: string; slot: PartSlot; chips: PartChipVM[] }[];
}

export interface SellVM {
  /** The key the two-step button arms by (app/view/confirm.ts). */
  key: string;
  armed: boolean;
  /** A rack with servers takes two presses (DESIGN §16.1). */
  twoStep: boolean;
  value: string;
  cmd: ButtonVM['cmd'];
}

export interface InspectorVM {
  id: number;
  kind: EntityKind;
  icon: IconId;
  title: string;
  lead: string;
  tiles: TileVM[];
  cluster: ClusterCardVM | null;
  servers: ServersCardVM | null;
  parts: PartsVM | null;
  sell: SellVM;
}

const STATUS_TEXT: Record<ServerStatus, string> = {
  online: 'online',
  tripped: 'no power',
  restarting: 'restarting',
  failed: 'failed',
  repairing: 'repairing',
};

/** The header's lead line and stat tiles, by what is selected. */
function headerOf(g: Game, e: Entity): { lead: string; tiles: TileVM[] } {
  const w = g.world;
  const d = derive(g);
  const m = d.mods;
  const stats = BALANCE.entities[e.kind];
  switch (e.kind) {
    case 'rack':
    case 'shelf': {
      const servers = (e.slots ?? []).filter((x): x is Server => x !== null);
      const draw = servers.filter(serverDraws).reduce((a, x) => a + serverWatts(x, e, m), 0);
      const temp = tempAt(w, e);
      const H = BALANCE.heat;
      const health = servers.length ? Math.round(PERCENT * (1 - Math.max(...servers.map((x) => x.wear)))) : PERCENT;
      return {
        lead: `${ROLE_LABEL[rackRole(e)]} · ${servers.length} of ${(e.slots ?? []).length} slots filled`,
        tiles: [
          tile('Compute', formatNumber(rackCompute(e, m))),
          tile('Power', wattsText(draw)),
          tile('Temp', `${Math.round(temp)}°C`, temp > H.crit ? 'neg' : temp > H.warn ? 'warn-text' : ''),
          tile('Health', `${health}%`, health <= PERCENT * (1 - BALANCE.wear.failFrom) ? 'warn-text' : ''),
        ],
      };
    }
    case 'boxFan':
    case 'fanWall':
    case 'crac':
    case 'chiller': {
      const reach = 2 * stats.radius + 1;
      return { lead: BUILD_DEFS[e.kind].blurb, tiles: [tile('Cooling', trim(coolingOf(e.kind, m))), tile('Reach', `${reach}×${reach}`), tile('Power', wattsText(stats.watts))] };
    }
    case 'pdu':
    case 'substation':
      return { lead: BUILD_DEFS[e.kind].blurb, tiles: [tile('Capacity', `+${wattsText(stats.capacityW)}`), tile('Room total', wattsText(w.power.capacity))] };
    case 'ups':
      return { lead: BUILD_DEFS[e.kind].blurb, tiles: [tile('Power', wattsText(stats.watts)), tile('Effect', 'No flickers')] };
    case 'battery': {
      const mode = batteryMode(w);
      return {
        lead: `${batteryCount(g)} batteries share one pool: they buy power at night and power the room at the evening peak.`,
        tiles: [
          tile('Stored', `${kwh(w.energy.stored)} kWh`),
          tile('Of', `${kwh(batteryCapacity(g))} kWh`),
          tile('Now', mode === 'charging' ? 'charging' : mode === 'discharging' ? 'powering' : 'idle'),
          tile('Saved', formatMoney(w.energy.saved)),
        ],
      };
    }
    case 'netSwitch':
      return { lead: BUILD_DEFS[e.kind].blurb, tiles: [tile('Ports', portsText(g, e.id)), tile('Power', wattsText(stats.watts))] };
    case 'firewall':
      return { lead: BUILD_DEFS[e.kind].blurb, tiles: [tile('Absorbs', `${BALANCE.ddos.firewallAbsorb}`), tile('All defence', formatNumber(defenceOf(g))), tile('Power', wattsText(stats.watts))] };
  }
}

/** Server kinds this rack can take that are worth a button: usable ones, and the next one to learn. */
function serverKinds(g: Game, holder: Entity): ServerKind[] {
  return SERVER_KINDS.filter((k) => {
    if (!fitsIn(holder, k)) return false;
    const a = availability(g.world, k);
    return a.ok || a.reason === 'tech';
  });
}

function addButton(g: Game, rack: Entity, slot: number, kind: ServerKind): ButtonVM {
  const m = derive(g).mods;
  const st = placedStats(kind, rack, m);
  const a = availability(g.world, kind);
  return buttonFor(
    g,
    { t: 'server.add', rack: rack.id, kind, slot },
    a.ok ? `+ ${SERVER_SHORT[kind]} ${formatMoney(serverPriceIn(kind, rack, m))}` : `+ ${SERVER_SHORT[kind]}`,
    `${SERVER_LABEL[kind]} with this rack's parts: ${trim(st.compute)} compute, ${st.watts} W, ${trim(st.heat)} heat`,
    undefined,
    a.ok ? undefined : 'idea',
  );
}

/** Health bar for one server: 100% − wear, amber from the worn line (DESIGN §18.3). */
function healthOf(server: Server): NonNullable<SlotVM['health']> {
  const pct = Math.round(PERCENT * (1 - server.wear));
  const worn = server.wear >= BALANCE.wear.failFrom;
  return { pct, worn, title: worn ? `Health ${pct}%: worn, may fail. Service the rack.` : `Health ${pct}%. Servers wear faster when hot.` };
}

function serversCard(g: Game, rack: Entity): ServersCardVM {
  const m = derive(g).mods;
  const kinds = serverKinds(g, rack);
  const slots = (rack.slots ?? []).map((server, i): SlotVM => {
    if (!server) return { index: i, pip: 'empty', name: null, status: 'Empty', health: null, add: kinds.map((k) => addButton(g, rack, i, k)), repair: null, sell: null };
    const cost = repairCostOf(server.kind, m);
    return {
      index: i,
      pip: server.status,
      name: SERVER_SHORT[server.kind],
      status: `${STATUS_TEXT[server.status]}${server.timer > 0 ? ` (${server.timer}h)` : ''}`,
      health: healthOf(server),
      add: [],
      repair: server.status === 'failed' ? buttonFor(g, { t: 'server.repair', rack: rack.id, slot: i }, `Repair ${formatMoney(cost)}`, `Repair: ${formatMoney(cost)}, ${m.repairTicks} hours`, undefined, 'wrench') : null,
      sell: buttonFor(g, { t: 'server.sell', rack: rack.id, slot: i }, '✕', `Sell it: +${formatMoney(serverRefund(server.kind, rack, m))} (half price)`, 'ghost'),
    };
  });
  const serviceCost = serviceRackCost(g, rack.id);
  // M95: the service button is a Quick tune: the service, plus a tune-up's base bonus (Tune-up earns more).
  const service = serviceCost > 0 ? buttonFor(g, { t: 'rack.tune', rack: rack.id, score: 0 }, `Quick tune ${formatMoney(serviceCost)}`, `Service every working server (wear back to 0, no downtime) and tune it: +${Math.round(BALANCE.tune.base * PERCENT)}% compute for ${BALANCE.tune.ticks}h. The Tune-up program earns up to +${Math.round((BALANCE.tune.base + BALANCE.tune.extra) * PERCENT)}%`, undefined, 'drive') : null;
  return { slots, service, controls: rackControls(g, rack, kinds) };
}

/** Rack size and filling (DESIGN §14.1, §16.1). */
function rackControls(g: Game, rack: Entity, kinds: ServerKind[]): ButtonVM[] {
  const out: ButtonVM[] = [];
  const empty = (rack.slots ?? []).filter((x) => x === null).length;
  if (empty >= 2) {
    for (const k of kinds.filter((x) => availability(g.world, x).ok)) {
      const cmd = { t: 'rack.fill', rack: rack.id, kind: k } as const;
      const plan = fillRackPlan(g, rack.id, k);
      const failed = check(g, cmd) !== null;
      out.push(buttonFor(g, cmd, failed ? `Fill with ${SERVER_SHORT[k]}` : `Fill ${plan.count}× ${SERVER_SHORT[k]} · ${formatMoney(plan.cost)}`, `Adds ${plan.count} ${SERVER_LABEL[k]}${plan.count > 1 ? 's' : ''} to the empty slots${plan.count < empty ? ' (as many as your cash allows)' : ''}`));
    }
  }
  const step = nextRackSize(g.world, rack.id);
  if (step) out.push(buttonFor(g, { t: 'rack.expand', rack: rack.id }, `Grow to ${step.slots} slots · ${formatMoney(expandRackPrice(g, rack.id) ?? 0)}`, 'More servers on one tile: more heat there too'));
  return out;
}

const partIds = (slot: PartSlot): string[] => Object.keys(BALANCE.parts[slot]);

/** Product of every part's multiplier in a build, for a role (the summary line). */
function buildMults(build: ServerBuild, role: Role): { compute: number; watts: number; heat: number } {
  let compute = 1;
  let watts = 1;
  let heat = 1;
  for (const slot of PART_SLOTS) {
    const def = partDef(slot, build[slot]);
    compute *= def.compute[role] ?? 1;
    watts *= def.watts;
    heat *= def.heat;
  }
  return { compute, watts, heat };
}

/** The rack's parts (DESIGN §17.1): none until a part beyond Standard is open. */
function partsCard(g: Game, rack: Entity): PartsVM | null {
  const w = g.world;
  const m = derive(g).mods;
  const build = rackBuild(rack);
  const role = rackRole(rack);
  if (!PART_SLOTS.some((slot) => partIds(slot).some((id) => partDef(slot, id).tier > 1 && partOpen(w, slot, id)))) return null;
  const servers = (rack.slots ?? []).filter((x) => x !== null).length;
  const rows = PART_SLOTS.map((slot) => ({
    label: PART_SLOT_LABEL[slot],
    slot,
    chips: partIds(slot).map((id): PartChipVM => {
      const current = build[slot] === id;
      const next = { ...build, [slot]: id } as ServerBuild;
      const def = partDef(slot, id);
      const open = partOpen(w, slot, id);
      const cmd = { t: 'rack.build', rack: rack.id, build: next } as const;
      const cost = current ? 0 : refitCost(g, rack.id, next);
      const effect = `Here (${ROLE_LABEL[role]}): ${mult(def.compute[role] ?? 1)} compute, ${mult(def.watts)} power, ${mult(def.heat)} heat per server`;
      const blurb = PART_BLURB[id as keyof typeof PART_BLURB];
      const label = PART_LABEL[id as keyof typeof PART_LABEL];
      const refit = servers ? `Refit ${servers} server${servers > 1 ? 's' : ''}: ${cost >= 0 ? formatMoney(cost) : `+${formatMoney(-cost)} back`}. ` : '';
      const title = `${blurb}. ${effect}. ${refit}New servers cost more with it (${formatMoney(partPrice('basic', slot, id, m))} on a rack server). Refitting reboots the rack.`;
      const shown = !open || current || !servers || cost === 0 ? label : `${label} ${cost > 0 ? formatMoney(cost) : `+${formatMoney(-cost)}`}`;
      if (current) return { label: shown, title: `Fitted. ${blurb}. ${effect}`, off: false, cmd, active: true, part: id };
      return { ...buttonFor(g, cmd, shown, title, undefined, open ? undefined : 'lock'), active: false, part: id };
    }),
  }));
  const x = buildMults(build, role);
  return { summary: `${mult(x.compute)} compute · ${mult(x.watts)} W · ${mult(x.heat)} heat`, rows };
}

/** The inspector for the selected entity, or null when nothing (or nothing that still exists) is selected. `confirm` is the view's armed button. */
export function inspectorVM(g: Game, id: number | null, confirm: string | null): InspectorVM | null {
  const e = id === null ? undefined : g.world.entities[id];
  if (!e) return null;
  const { lead, tiles } = headerOf(g, e);
  const key = `sell:${e.id}`;
  return {
    id: e.id,
    kind: e.kind,
    icon: ENTITY_ICON[e.kind],
    title: BUILD_DEFS[e.kind].label,
    lead,
    tiles,
    cluster: isNode(e.kind) ? clusterCardVM(g, e.id) : null,
    servers: e.slots ? serversCard(g, e) : null,
    parts: e.kind === 'rack' ? partsCard(g, e) : null,
    sell: { key, armed: confirm === key, twoStep: e.slots?.some((x) => x !== null) ?? false, value: formatMoney(sellValue(g, e.id)), cmd: { t: 'sell', id: e.id } },
  };
}
