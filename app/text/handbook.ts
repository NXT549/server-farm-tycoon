// The in-game Handbook (rebuild step 7.2, DESIGN §21, decision HB1): every system explained, one chapter each.
// Pure data built from BALANCE and the label tables, so the numbers can't drift from the game. The screen that
// shows it is Phase 8.10. Inline marks: **bold** and `key` (a key cap). The controls page is built from the
// keymap (app/input/keys.ts), so the list and the handler cannot disagree. Moved from src/handbook.ts.
import { BALANCE, COURSE_IDS, FINANCE_IDS, HOLIDAY_IDS, INFRA_IDS, LOCATION_IDS, PART_SLOTS, PERK_IDS, QUEUE_IDS, SCRIPT_IDS, TECH_IDS, TREE, UPGRADE_IDS, type ClientType, type PartSlot, type Season, type TechId } from '../../content/index';
import { CALLS as CORE_CALLS } from '../../core/systems/story';
import { sitePue } from '../../core/queries/sites';
import { HIRE_ERA as HIRE_ERA_HB, QUEUE_ITEMS as QUEUE_ITEMS_HB, hoursOf } from '../../core/queries/research';
import { MAX_AUTOMATION } from '../../core/queries/automation';
import { BUILD_HOTKEYS, BUILD_ORDER } from '../input/tools';
import { KEYMAP } from '../input/keys';
import { GOAL_KINDS, GOAL_LABEL, scriptHint, techHint, type GoalKind } from './era';
import { formatMoney } from './format';
import {
  BUILD_DEFS,
  COURSE_TEXT,
  HOLIDAY_LABEL,
  SEASON_LABEL,
  CLIENT_LABEL,
  CLIENT_RULE,
  LOCATION_BLURB,
  LOCATION_LABEL,
  locationEffects,
  PART_BLURB,
  PART_LABEL,
  PART_SLOT_LABEL,
  PERK_LABEL,
  perkEffect,
  SERVER_LABEL,
  UPGRADE_LABEL,
  TECH_LABEL,
  FINANCE_TEXT,
  INFRA_TEXT,
  QUEUE_BLURB,
  QUEUE_LABEL,
  SCRIPT_TEXT,
  scriptRule,
  studyLabel,
} from './labels';
import { CALL_TEXT } from './story';
import type { IconId } from '../icons/index';

export type FigureId = 'rack' | 'power' | 'heat' | 'contract' | 'wear' | 'ddos' | 'tiers' | 'tree' | 'energy';

export type HandbookBlock =
  | { p: string }
  | { h: string }
  | { list: string[] }
  | { table: { head: string[]; rows: string[][] } }
  | { figure: FigureId }
  | { tip: string };

export type ChapterId =
  | 'welcome'
  | 'time'
  | 'building'
  | 'servers'
  | 'network'
  | 'hosting'
  | 'anchor'
  | 'holidays'
  | 'power'
  | 'energy'
  | 'heat'
  | 'failures'
  | 'wear'
  | 'contracts'
  | 'clients'
  | 'reputation'
  | 'money'
  | 'tiers'
  | 'research'
  | 'upgrades'
  | 'builds'
  | 'events'
  | 'ddos'
  | 'selling'
  | 'skills'
  | 'locations'
  | 'bank'
  | 'controls'
  | 'stats'
  | 'sites'
  | 'story'
  | 'automation';

export interface Chapter {
  id: ChapterId;
  group: string;
  title: string;
  /** The chapter's pixel icon (app/icons). */
  icon: IconId;
  /** The tier the chapter's feature opens at, if any (shown as a badge). */
  tier?: number;
  blocks: HandbookBlock[];
}

const B = BALANCE;
const E = B.entities;
const S = B.servers;
const C = B.contracts;
/** Whole dollars for prices; cents for per-hour rates under $10 (so $0.38 never shows as $0). */
const $ = (x: number) => formatMoney(x, Number.isInteger(x) || x >= 10 ? 0 : 2);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const n = (x: number) => x.toLocaleString('en-US');
const T = B.progression.eras;
const RS = BALANCE.research;
const MS_PER_SECOND = 1000; // unit conversion
const tierName = (tier: number) => `Era ${tier} ${T[tier - 1]?.name ?? ''}`.trim();
const EN = B.energy;
const NW = B.network;
const A = C.anchor;
const R = C.renew;
const CT = B.clientTypes;
const D = B.demand;
const AU = B.automation;
const SCR = B.scripts;
const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/** "learned, usable from Era 3 Data Hall" / "from the start": when an item becomes usable (DESIGN §25.2). */
function techWhen(id: TechId): string {
  const def = BALANCE.tech[id];
  if (def.exp === 'kit') return def.era === 1 ? 'from the start' : `comes with ${tierName(def.era)}`;
  return `learned, usable from ${tierName(def.era)}`;
}

/** "Peak load served 150 · Clients completed or renewed 10" for an era's goals (DESIGN §25.1, §28.4). */
function eraGoalText(goals: Partial<Record<GoalKind, number>>): string {
  const parts = GOAL_KINDS.filter((k) => (goals[k] ?? 0) > 0).map((k) => `${GOAL_LABEL[k]} ${n(goals[k] ?? 0)}`);
  return parts.length ? parts.join(' · ') : '—';
}

const U = B.upgrades;
const UPGRADE_DESC: Record<keyof typeof U, string> = {
  psu: `server power −${pct(U.psu.perLevel)}`,
  aisles: `all cooling +${pct(U.aisles.perLevel)}`,
  overclock: `compute +${pct(U.overclock.perLevel)}, server heat +${pct(U.overclock.heatPerLevel)}`,
  energy: `electricity price −${pct(U.energy.perLevel)}`,
  bulk: `building and server prices −${pct(U.bulk.perLevel)}`,
  oncall: `repairs −${pct(U.oncall.perLevel)} cost and −${U.oncall.ticksPerLevel}h time`,
  sales: `contract pay +${pct(U.sales.perLevel)}`,
  accounts: `unserved clients lose ${U.accounts.perLevel} less satisfaction per hour`,
  filtering: `DDoS attack strength −${pct(U.filtering.perLevel)}`,
  solar: `+${n(U.solar.perLevel)}W of free power at noon`,
};

const BRANCH_LABEL = { capital: 'Capital', infra: 'Infrastructure', reputation: 'Reputation', ops: 'Operations' } as const;

const PART_TIER = (slot: PartSlot, id: string): number => (B.parts[slot] as Record<string, { tier: number }>)[id]?.tier ?? 1;
const PART_COST = (slot: PartSlot, id: string): number => (B.parts[slot] as Record<string, { costFrac: number }>)[id]?.costFrac ?? 0;

/** The controls table: the mouse, then every key in the keymap, so the page can't disagree with the handler. */
function controlRows(): string[][] {
  const keys = KEYMAP.filter((b) => !b.does.startsWith('Pick up') && !b.does.startsWith('Debug')).map((b) => ['`' + b.label + '`', b.does]);
  const pick = '`' + BUILD_ORDER.map((k) => BUILD_HOTKEYS[k]).join('` `') + '`';
  return [['Left-click', 'Place / select'], ['Shift + click', 'Place several'], ['Right-click', 'Cancel'], ['Right-drag, wheel', 'Move and zoom the camera'], ...keys, [pick, 'Pick a building']];
}

function build(): Chapter[] {
  return [
    // ---- Basics ----
    {
      id: 'welcome',
      group: 'Basics',
      title: 'Your data centre',
      icon: 'building',
      blocks: [
        { figure: 'rack' },
        { p: `You run a hosting company, starting in your parents' basement. Your servers run other people's software: your friend's MMO first, then websites, game servers, streaming, research, banks and AI labs. Every client pays by the hour for the compute it gets. Link racks into clusters, keep them powered and cool, put each client where there is room, and keep them happy.` },
        { p: `The long goal is **${$(B.economy.winLifetime)} in lifetime earnings**. Along the way your company moves through six eras, from a basement to a data centre that runs itself, each with its own problem and its own new tools. From ${tierName(B.rebirth.minTier)} you can sell the company and start again stronger.` },
        { h: 'The core loop' },
        { list: ['Build racks and servers, and link racks into clusters with cables (`K`).', "Host your friend's MMO on a cluster: it pays every hour, and grows while it runs smoothly.", 'Take offers in **Clients**: each new client runs on the cluster with the most room.', 'Keep enough compute where each client runs, keep the power under capacity and the racks cool.', 'When a cluster is short, add servers or **Move…** a client to one with room.', 'Clients who end happy offer to **renew**, bigger.', 'Every chore you do by hand (repairs, tune-ups, taking on clients) teaches you to **script** it. Switch scripts on and level them in **Automation**, until the place runs itself.'] },
        { tip: `Lost? Press \`F1\` or \`B\` any time to open Help. **Replay tutorial** in the menu (the gear at the top right) runs the first-run tutorial again.` },
      ],
    },
    {
      id: 'time',
      group: 'Basics',
      title: 'Time and speed',
      icon: 'stopwatch',
      blocks: [
        { p: `The game runs in **hours** (ticks). A day is ${B.time.ticksPerDay} hours. At 1× an hour lasts one second; 2× and 4× run faster.` },
        { list: ['`Space` pauses or resumes.', '`1` `2` `3` set 1×, 2× and 4×.', 'You can build, buy and plan while paused.', 'Help and the dialogs over the game (Settings, Saves, a new company) pause it.'] },
      ],
    },
    {
      id: 'building',
      group: 'Basics',
      title: 'Building and the room',
      icon: 'brick',
      blocks: [
        { p: `Pick something in the Server Room's **toolbar** (or press its hotkey), then click a floor tile. **Shift**+click places several; right-click or \`Esc\` puts the tool away. Click anything in the room to see it in the **Selected** column beside the room.` },
        { table: { head: ['Build', 'Key', 'First one', 'Each next', 'What it does'], rows: (Object.keys(BUILD_DEFS) as (keyof typeof BUILD_DEFS)[]).map((k) => [BUILD_DEFS[k].label, BUILD_HOTKEYS[k], $(E[k].cost), `×${E[k].growth}`, BUILD_DEFS[k].blurb]) } },
        { p: `Each machine of a kind costs more than the last: the price grows by its kind's step for every one you own. Selling refunds ${pct(B.sellRefund)} of the last one's price, what buying it back would cost, so buying and selling never makes money. A rack with servers asks twice before selling.` },
        { h: 'A bigger room' },
        { p: `**Expand room** adds ${B.room.expandCols} columns. The first costs ${$(B.room.expandBaseCost)}; each one after costs ×${B.room.expandMult} more. Your era caps the room's width, and moving into a new era brings a bigger room.` },
      ],
    },
    {
      id: 'servers',
      group: 'Basics',
      title: 'Racks and servers',
      icon: 'rack',
      blocks: [
        { p: `In the Basement, servers are second-hand **${SERVER_LABEL.tower}s** standing on a **${BUILD_DEFS.shelf.label}** (${E.shelf.slots} each). From the Garage, **${SERVER_LABEL.basic}s** go in racks (${E.rack.slots} slots to start). Towers fit only shelves; rack servers fit only racks. Select a shelf or rack and use **+ Tower**, **+ Rack server**, **+ Pro** or **+ Blade** on an empty slot.` },
        { p: 'To buy in bulk, pick **×1**, **×10** or **Max** under the slots: **Fill rack** fills this rack, and **Fill cluster** the empty slots of every rack cabled to it, as far as your cash goes. **Upgrade** sells the older servers of a kind in the cluster, oldest first, and puts the newest kind in their slots.' },
        { p: `Towers are cheap, run hot for the work they do, and wear out ${B.wear.serverMult.tower ?? 1}× faster than rack servers. Moving to racks is the Garage's big upgrade.` },
        {
          table: {
            head: ['Server', 'Price', 'Compute', 'Power', 'Heat', 'Opens'],
            rows: (['tower', 'basic', 'pro', 'blade'] as const).map((k) => [SERVER_LABEL[k], $(S[k].cost), String(S[k].compute), `${n(S[k].watts)}W`, String(S[k].heat), techWhen(k)]),
          },
        },
        { p: `Like machines, each server of a kind costs more than the last (×${S.tower.growth} for a Tower PC, ×${S.blade.growth} for a Blade), plus the rack's parts.` },
        { h: 'Milestones' },
        { p: `Own enough servers of a kind and every one of them runs at twice the compute, and twice again at the next milestone. Power and heat stay the same. Selling below a milestone loses it. The **Servers** tab shows how far each kind is from its next one.` },
        { table: { head: ['Server', 'Milestones'], rows: (['tower', 'basic', 'pro', 'blade'] as const).map((k) => [SERVER_LABEL[k], `${B.milestones.kinds[k].at.join(', ')}${B.milestones.kinds[k].every > 0 ? `, then every ${B.milestones.kinds[k].every}` : ''}`]) } },
        { h: 'Bigger racks' },
        { p: `Racks grow to ${B.racks.sizes.map((s) => `${s.slots} slots (${tierName(s.tier)}, ${$(s.cost)})`).join(' and ')}. More servers on one tile means more heat on that tile, and growing costs more per slot than a new rack, so it's best when floor space runs out.` },
        { p: `Every server in a rack shares the rack's **build** (Server builds), and every rack in a cluster serves the clients the cluster hosts (Hosting clients).` },
      ],
    },

    {
      id: 'network',
      group: 'Basics',
      title: 'Clusters and cables',
      icon: 'plug',
      blocks: [
        { p: `Racks work alone until you **link** them. Press \`K\` (**Cable** in the toolbar), click a rack or a **${BUILD_DEFS.netSwitch.label}**, then another: a cable runs under the floor between them. Keep clicking to lay a chain. Linked racks form a **cluster** that pools its compute, so one big client can run on many racks.` },
        { list: [`A cable costs ${$(NW.cable.base)} + ${$(NW.cable.perTile)} per tile and reaches ${NW.cable.maxTiles} tiles.`, `A rack has ${NW.ports.rack} ports, so racks alone make chains. A **${BUILD_DEFS.netSwitch.label}** (\`${BUILD_HOTKEYS.netSwitch}\`) has ${NW.ports.netSwitch}: link racks to it in a star.`, `Every hop past ${NW.freeHops} across the cluster costs ${pct(NW.perHop)} of its compute (up to ${pct(NW.maxOverhead)}). A long chain loses compute; a switch in the middle keeps it tight. Game servers feel hops ×${CT.game.latency}.`, 'Select a rack or switch to see its cluster in the Selected column, and cut a cable with its **Cut** button.'] },
        { tip: 'Each cluster gets its own colour, shown on its cables. Data pulses run along cables while its servers are online.' },
      ],
    },

// ---- Clients ----
    {
      id: 'hosting',
      group: 'Clients',
      title: 'Hosting clients',
      icon: 'computer',
      blocks: [
        { p: 'Every client runs somewhere: on one of your **clusters** at HQ or, later, at a remote site. A cluster shares its compute among the clients it hosts, oldest client first; Research Batch clients take what is left. Each client gets what it needs, plus the cluster\'s hop overhead (Clusters and cables), or whatever its cluster has left.' },
        { p: `When you take an offer, the new client goes to the place with the most spare compute that can run it. ${CLIENT_LABEL.ai} needs a GPU rack in its cluster. If nothing can run a client it waits with nowhere to run: an alert says so, and **Host all** finds every waiting client a place.` },
        { h: 'Moving clients' },
        { p: 'Clients grow, evenings get busy and traffic spikes. When a cluster is short, its clients are under-served: they pay for the share they get and lose happiness. Add servers to the cluster, link another rack to it, or **Move…** a client (in **Clients**) to a cluster or site with room. A move is free and takes effect at once.' },
        { list: ['Select a rack: the **Selected** column lists the clients its cluster hosts, and **Host here** moves a client onto it.', 'Cut a cable and a cluster splits: each client stays with the half that holds its rack.', 'Sell a rack and its clients move to another rack of its cluster; sell the last one and they wait with nowhere to run.'] },
        { tip: 'Keep some spare compute on every cluster: evening peaks, traffic spikes and DDoS attacks eat into it.' },
      ],
    },
    {
      id: 'anchor',
      group: 'Clients',
      title: "Your friend's MMO",
      icon: 'gamepad',
      blocks: [
        { p: "Every company starts with one client already signed: **your friend's MMO**, a game they have been coding for years. Host it on your first shelf of towers and its players arrive. It takes no contract slot, has no end date and can't be cancelled." },
        {
          list: [
            `Its players are its load: each needs ${A.computePerPlayer} compute. It pays ${$(A.payPerCompute)} an hour for every compute of its size.`,
            `Each hour it is fully served, it closes ${pct(A.growth)} of the gap to its cap: ${T.map((t) => `${t.name} ${n(t.anchorCap)}`).join(', ')} compute, × your site reach.`,
            `Each hour it lags, players leave: it shrinks by up to ${pct(A.churn)} (never below ${A.min} compute).`,
            `Game servers are busy in the evening (×${CT.game.evening} from ${hh(D.eveningFrom)}), quiet at night (×${CT.game.night} until ${hh(D.nightUntil)}), and feel network hops ×${CT.game.latency}: keep its cluster tight.`,
            `It never leaves you, but every hour it is unhappy (under ${C.unhappyAt}) costs ${A.repLossPerHour} reputation.`,
          ],
        },
        { tip: 'It is why you outgrow each room. Once it is big, give it a cluster of its own and move other clients off it.' },
      ],
    },
    {
      id: 'contracts',
      group: 'Clients',
      title: 'Offers and contracts',
      icon: 'page',
      blocks: [
        { figure: 'contract' },
        { p: `The **Clients** program lists offers. Each client needs some compute for a number of hours and pays by the hour, plus a **completion bonus** of ${C.completeBonusTicks} hours' pay. New offers arrive every ${C.refreshEvery} hours. You can host as many clients as your era's **slots** allow; your friend's MMO takes none.` },
        { p: 'Every hour, each client is served where it runs and pays for the share it gets.' },
        { list: [`Fully served: happiness +${C.satServed} an hour.`, `Short: it loses up to ${C.satUnserved} happiness an hour (in proportion to the shortfall, faster for strict clients). At ${C.unhappyAt} you get a warning.`, `At 0 the client cancels: a fine of ${C.cancelPenaltyTicks} hours' pay and −${C.repCancelled} reputation. Cancelling yourself costs the same fine but only −${C.repManualCancel} reputation.`] },
        { h: 'Renewals' },
        { p: `A client that ends with ${R.at} happiness or more offers to **renew**: ×${R.growth} the compute at ×${R.pay} the rate, for a fresh term, on the same host. The offer waits ${R.keepHours} hours, marked as a renewal. Taking it counts toward the clients goal like a completion.` },
        { h: 'Bigger offers' },
        { p: `Each era sets how big offers get: up to ${T.map((t) => `${n(t.offerMax)} (${t.name})`).join(', ')} compute. Reputation makes them bigger (×${Number((1 + C.repMax * C.offerPerRep).toFixed(2))} at ${C.repMax}), and so does reach: remote sites and projects on the globe.` },
        { h: 'Cheaper compute' },
        { p: `Compute gets cheaper as the business grows. For each compute, a new offer pays ${T.filter((t) => t.pay < 1).map((t) => `×${t.pay} (${t.name})`).join(', ')} of what it would in the first eras, and a renewal is priced at today's rate. Your friend's MMO pays the going rate too. Clients ask for far more compute, so a full room still earns more than ever.` },
        { tip: 'Keep some spare compute: traffic spikes and DDoS attacks eat into it.' },
      ],
    },
    {
      id: 'clients',
      group: 'Clients',
      title: 'Client types',
      icon: 'briefcase',
      blocks: [
        { p: 'Each offer names its kind of client. Each kind opens in its era and has its own rules:' },
        { table: { head: ['Client', 'Opens', 'Pay', 'Rule'], rows: (Object.keys(B.clientTypes) as ClientType[]).map((k) => [CLIENT_LABEL[k], tierName(B.clientTypes[k].tier), `×${B.clientTypes[k].rate}`, CLIENT_RULE[k]]) } },
        { p: 'Research Batch clients are served after everyone else and never lose patience, so they soak up spare compute.' },
      ],
    },
    {
      id: 'holidays',
      group: 'Clients',
      title: 'Holidays and traffic',
      icon: 'party',
      blocks: [
        { p: `A year has four seasons of ${B.calendar.seasonDays} days. Twice a year a holiday brings crowds online: ${HOLIDAY_IDS.map((h) => `**${HOLIDAY_LABEL[h]}** (${SEASON_LABEL[B.calendar.holidays[h].season as Season]}, ${B.calendar.holidays[h].days} days)`).join(' and ')}. While one runs, web and streaming clients need ×${B.calendar.holidayMult} compute; a warning comes ${B.calendar.warnDays} days ahead, so you can add servers or move clients.` },
        { p: `Every day has its rhythm too: game servers and streaming are busiest from ${hh(D.eveningFrom)} and quiet before ${hh(D.nightUntil)}. A cluster that copes at noon can be short at nine in the evening.` },
        { p: `A **traffic spike** (Random events) makes one client need ×${B.events.spike.mult} compute for ${B.events.spike.ticks} hours.` },
      ],
    },

    // ---- Power and heat ----
    {
      id: 'power',
      group: 'Power and heat',
      title: 'Power',
      icon: 'bolt',
      blocks: [
        { figure: 'power' },
        { p: `Every server and most machines draw watts. **Power** on the top bar shows draw / capacity. Each era's building has its own feed: ${B.progression.eras.map((e) => `${e.name} ${n(e.mainsW)}W`).join(', ')}.` },
        { h: 'The fuse (the Basement)' },
        { p: `The Basement runs on one house circuit. Go over it and **the fuse blows**: every server goes off at once, and nothing restarts for ${B.power.fuseTicks} hours. From the Garage on, a real power feed trips the newest servers instead.` },
        { p: `PDUs are learned, not bought off a list: running at ${pct(B.power.strainShare)} of your capacity or more teaches you about circuits, and you can fit them from the Garage.` },
        { list: [`**PDU** (\`E\`): +${n(E.pdu.capacityW)}W for ${$(E.pdu.cost)}.`, `**Substation** (\`G\`, ${techWhen('substation')}): +${n(E.substation.capacityW)}W.`, `**UPS** (\`U\`, ${techWhen('ups')}): rides out power flickers, and Fintech clients need one.`] },
        { p: `From the Garage, over capacity, the **newest servers trip** offline until there's room again. They restart oldest first and take ${B.power.restartDelay} hours to come back.` },
        { p: `Electricity costs ${$(B.power.electricityPerW * 1000)} an hour for every 1,000W you draw. Efficient PSUs, the Energy Deal upgrade, Titanium PSUs, Solar Subsidies and cheaper locations all cut it. From ${tierName(EN.tariffFromTier)} the price changes with the hour (Energy chapter).` },
      ],
    },
    {
      id: 'energy',
      group: 'Power and heat',
      title: 'Energy: prices, batteries, solar',
      icon: 'battery',
      tier: EN.tariffFromTier,
      blocks: [
        { figure: 'energy' },
        { p: `From ${tierName(EN.tariffFromTier)} your power company bills by the hour. Point at **Power** on the top bar to see the price right now.` },
        {
          table: {
            head: ['Hours', 'Price'],
            rows: [
              [`00:00–${hh(EN.nightUntil)} night`, `×${EN.nightMult}`],
              [`${hh(EN.nightUntil)}–${hh(EN.peakFrom)} day`, '×1'],
              [`${hh(EN.peakFrom)}–${hh(EN.peakUntil)} peak`, `×${EN.peakMult}`],
              [`${hh(EN.peakUntil)}–24:00 day`, '×1'],
            ],
          },
        },
        { p: "Over a whole day that averages out to about the old price, so you don't have to do anything. But cheap nights and pricey evenings are a chance to save." },
        { h: BUILD_DEFS.battery.label },
        { p: `A **${BUILD_DEFS.battery.label}** (\`${BUILD_HOTKEYS.battery}\`, ${techWhen('battery')}) stores ${n(EN.battery.storeWh / 1000)} kWh. At night it charges at up to ${n(EN.battery.rateW)}W from spare grid capacity: it never takes power your servers need, and ${pct(1 - EN.battery.efficiency)} is lost charging. At peak it powers your room at up to ${n(EN.battery.rateW)}W, so you buy less at the peak price. Batteries share one pool: more batteries store more and move power faster.` },
        { p: "Batteries only change your bill. They never add capacity, so they can't stop servers tripping when you draw too much." },
        { tip: `A battery saves the most when your room draws at least ${n(EN.battery.rateW)}W during the evening peak.` },
        { h: UPGRADE_LABEL.solar },
        { p: `The **${UPGRADE_LABEL.solar}** upgrade (${tierName(U.solar.tier)}, in **Upgrades**) adds ${n(U.solar.perLevel)}W of free power at noon per level, up to ${U.solar.max} levels. Panels produce from ${hh(EN.sunrise)} to ${hh(EN.sunset)}, most at midday. Solar powers your room first; anything left over charges your batteries, and the rest is wasted.` },
        { table: { head: ['Location', 'Solar'], rows: LOCATION_IDS.map((id) => [LOCATION_LABEL[id], `×${B.locations[id].solarMult}`]) } },
        { p: 'Like batteries, solar only lowers your bill: it never adds capacity. **Reports** charts your draw, what you bought from the grid and what the sun gave.' },
      ],
    },
    {
      id: 'heat',
      group: 'Power and heat',
      title: 'Heat and cooling',
      icon: 'thermo',
      blocks: [
        { figure: 'heat' },
        { p: `Online servers heat their tile; heat spreads to neighbours and walls hold it in. Press \`H\` for the heat map and hover a tile for its temperature. The room's air starts at ${B.heat.ambient}°C (other locations differ).` },
        { list: [`Above **${B.heat.warn}°C**: servers wear out ${B.wear.hotMult}× faster.`, `Above **${B.heat.crit}°C**: each server has a ${pct(B.heat.failChance)} chance per hour to fail.`] },
        { p: 'Cooling machines cool every tile within their radius (a square around them):' },
        { table: { head: ['Cooler', 'Cooling', 'Radius', 'Power', 'Opens'], rows: (['fanWall', 'crac', 'chiller'] as const).map((k) => [BUILD_DEFS[k].label, String(E[k].cooling), String(E[k].radius), `${n(E[k].watts)}W`, techWhen(k)]) } },
        { tip: 'Put coolers between racks so one machine covers several. Hot/Cold Aisles and Cooling Research make every cooler stronger.' },
      ],
    },
    {
      id: 'failures',
      group: 'Power and heat',
      title: 'Failures and repairs',
      icon: 'wrench',
      blocks: [
        { p: `Servers fail when their tile runs above ${B.heat.crit}°C, or when they're worn out (Wear chapter). A failed server gives no compute and needs a repair.` },
        { p: `A repair costs ${pct(B.repair.costFrac)} of the server's price and takes ${B.repair.ticks} hours. Select the rack and press **Repair**, or press the **Repair** fix beside its alert to repair them all. On-call Techs make repairs cheaper and faster. Repair often enough and you learn **${SCRIPT_TEXT.autoRepair.name}**, a script that repairs for you (Automation chapter); the ${PERK_LABEL.autoMaint} skill starts every company with it.` },
      ],
    },
    {
      id: 'wear',
      group: 'Power and heat',
      title: 'Wear and servicing',
      icon: 'toolbox',
      tier: 1,
      blocks: [
        { figure: 'wear' },
        { p: `Running servers slowly wear out (the health of each server, in the Selected column). On a cool rack a server is worn after about ${n(Math.round(B.wear.failFrom / B.wear.perTick))} hours; above ${B.heat.warn}°C it's ${B.wear.hotMult}× faster, and above ${B.heat.crit}°C ${B.wear.critMult}×.` },
        { p: `From ${pct(1 - B.wear.failFrom)} health (amber LEDs, a wrench tag on the rack) a worn server may fail, more often the more worn it is.` },
        { p: `Servicing a rack restores every working server to full health at once, with no downtime. It costs ${pct(B.wear.serviceFrac)} of a server's price × its wear: servicing at the worn line costs less than a repair. A repair also restores full health.` },
        { h: 'Tune-ups' },
        { p: `Do the servicing yourself and it is a **tune-up**: the same price, and the rack gets more compute for ${B.tune.ticks} hours. **Quick tune** in the Selected column (and the fix beside the worn alert, for every worn rack) gives +${pct(B.tune.base)}. The **Tune-up** program does better: pick a rack, press Start, and its block map is swept for ${Math.round(B.tune.sweepMs / MS_PER_SECOND)} seconds of real time, whatever the game speed. Bad sectors turn up red ahead of the head: click one before the head reaches it to save it. Every one saved adds to the bonus, up to +${pct(B.tune.base + B.tune.extra)} when you save them all.` },
        { p: `Service often enough and you learn **${SCRIPT_TEXT.autoService.name}**, a script that gives worn racks a Quick tune for you (Automation chapter). Only the Tune-up program earns more than the Quick tune's bonus.` },
      ],
    },

    // ---- Business ----
    {
      id: 'reputation',
      group: 'Business',
      title: 'Reputation',
      icon: 'star',
      blocks: [
        { p: `Reputation (0–${C.repMax}) makes offers bigger and is a goal for later eras. You start at ${B.start.reputation}.` },
        { list: [`+${C.repCompleted} for each finished contract.`, `+${C.repDailyUptime} for each day every contract was fully served.`, `+${B.ddos.repRepelled} for each DDoS attack fully blocked.`, `−${C.repCancelled} when a client cancels.`, `−${A.repLossPerHour} an hour while your friend's MMO is unhappy (under ${C.unhappyAt}).`] },
      ],
    },
    {
      id: 'money',
      group: 'Business',
      title: 'Money and bankruptcy',
      icon: 'cash',
      blocks: [
        { p: `**Cash** (top left) is what you can spend; **Income** under it is your net income per hour. **Lifetime earnings** count everything your servers earned (not loans or sales) and drive tiers, Founder Points and the ${$(B.economy.winLifetime)} goal.` },
        { p: `Buying never takes you below $0, but power bills, fines and penalties can. **${B.economy.bankruptTicks} hours in a row below $0 is bankruptcy**: the company ends, but your skills and unspent ◆ are kept.` },
        { tip: 'A red alert counts down while you are below $0. Sell spare machines or cancel a client you can\'t serve.' },
      ],
    },

    // ---- Growing ----
    {
      id: 'tiers',
      group: 'Growing',
      title: 'Eras and tech',
      icon: 'trendUp',
      blocks: [
        { figure: 'tiers' },
        { p: "Your company grows through six **eras**, from a basement to a company that runs itself. Each era has its own problem and its own new tools. To move on, meet the next era's goals (they come from what you do: the load you serve, the clients you keep, the attacks you weather), then press the button under the next era's goals and pay for the move. Everything you built comes with you." },
        { table: { head: ['Era', 'Goals', 'The move', 'Contract slots', 'Power feed', 'Room up to'], rows: T.map((t, i) => [tierName(i + 1), eraGoalText(t.goals as Partial<Record<GoalKind, number>>), i === 0 ? '—' : `${t.act}: ${$(t.moveCost)}`, String(t.slots), `${n(t.mainsW)}W`, `${t.roomMaxCols} cols`]) } },
        { p: `**${GOAL_LABEL.peakLoad}** is the most compute your clients used at once. **${GOAL_LABEL.clients}** counts every contract that runs to its end, and every renewal you take.` },
        { h: 'Tech from doing' },
        { p: "Nothing is bought off a list. Each new building block is a **breakthrough** you learn by living through its problem: the fuse teaches you about circuits, your first DDoS teaches you Firewalls. Some tech comes with an era's building (its kit). Experience counts even before the era: learn it early and it's ready the day you move in. Research is the second road to the same tech (see Research), and the **Research** program shows how close you are." },
        { table: { head: ['Tech', 'Usable from', 'How you learn it'], rows: TECH_IDS.map((id) => [TECH_LABEL[id], tierName(B.tech[id].era), techHint(id)]) } },
      ],
    },
    {
      id: 'research',
      group: 'Growing',
      title: 'Research',
      icon: 'flask',
      blocks: [
        { p: "Doing teaches, and so does **research**: a second road to every tech you learn from doing, plus studies only research teaches. In the **Research** program you and your staff put research-hours into three queues. A tech is learned when experience and research together are enough (half the experience and half the research will do) and its era is reached. Study before the era counts, as experience does." },
        { h: 'The team' },
        { p: `You research from the Basement, ${RS.youSkill} research-hour an hour, for nothing. From ${tierName(HIRE_ERA_HB)} you can hire: ${RS.candidates} candidates are on the board, new ones every day, each with a skill (research-hours an hour, ${RS.skillMin} to ${RS.skillMax}) and a salary. Hiring costs a signing fee of half a day's pay; then the salary is paid every hour with the bills. Letting someone go refunds nothing.` },
        { table: { head: ['Era', 'Staff you can have'], rows: RS.staffCap.map((cap, i) => [tierName(i + 1), cap ? String(cap) : 'Only you']) } },
        { table: { head: ['Skill', 'Salary about'], rows: RS.salary.map((s, i) => [String(i + 1), `${$(s)}/h`]) } },
        { h: 'Queues' },
        { list: QUEUE_IDS.map((q) => `**${QUEUE_LABEL[q]}**: ${QUEUE_BLURB[q]}.`) },
        { p: 'Each person works on one queue, on the first unfinished item in its list. Make the list in the order you want with Add, Move up, Move down and Remove. An empty list works on whatever of its kind is closest to done, this era or the next. A queue with nothing left hands its people to the next queue, so no hour is wasted while anything is left.' },
        { table: { head: ['Study', 'Queue', 'Research-hours alone'], rows: (['hardware', 'operations'] as const).flatMap((q) => QUEUE_ITEMS_HB[q].map((id) => [studyLabel(id), QUEUE_LABEL[q], n(hoursOf(id))])) } },
        { h: 'Finance studies' },
        { p: 'Only research teaches these, each once per company, and they last for it.' },
        { table: { head: ['Study', 'Does', 'Research-hours'], rows: FINANCE_IDS.map((id) => [FINANCE_TEXT[id].label, FINANCE_TEXT[id].effect, n(hoursOf(id))]) } },
        { h: 'All-nighters' },
        { p: `**Pull an all-nighter** and everyone's research runs at ×${RS.boost.mult} for ${RS.boost.ticks} hours. Then the team needs ${RS.boost.rest} hours of sleep before the next one.` },
        { tip: `Finance studies pay back more the bigger the company gets: Bookkeeping trims every power bill, Negotiation every contract. The Operations queue teaches scripts: research gets you one sooner than doing its chore by hand.` },
      ],
    },
    {
      id: 'sites',
      group: 'Growing',
      title: 'Remote sites and the Network',
      icon: 'network',
      tier: B.tech.sites.era,
      blocks: [
        { p: `From the ${T[B.tech.sites.era - 1]?.name ?? ''}, your company is more than one building. The era's act is opening your **second site**: pick a location in the **Network** program. More sites follow, at ${$(B.sites.openCost)} × ${B.sites.openGrowth} for each one you already run.` },
        { list: [
          `A site **copies your HQ**: it runs at the watts per compute your HQ's servers had when it opened. Careful engineering at home makes every site cheaper to run.`,
          `Each **module** adds ${n(B.sites.computePerModule)} compute (${$(B.sites.moduleCost)}, then ×${B.sites.moduleGrowth} each). **Move…** a client there (in Clients) and the site's compute serves it with no network hops, untouched by a DDoS on HQ. ${CLIENT_LABEL.ai} needs a GPU rack, so it stays at HQ.`,
          `Every remote site makes **offers bigger** by ${pct(B.sites.reachPerSite)}, and lets your friend's MMO grow further: people far away finally get a good ping.`,
          `The **climate** sets the cooling overhead and the wear: ${LOCATION_IDS.map((l) => `${LOCATION_LABEL[l]} ×${sitePue(l).toFixed(2)}`).join(', ')}. A site's health falls over time and its capacity with it (down to ${pct(B.sites.healthFloor)}); **Service** sends a crew.`,
        ] },
        { p: 'The **Network** program opens on a **map** of the world: your HQ, each site outlined in the colour of its health, the locations still open as hollow markers, a line from HQ to each site, and every project you have built, drawn as far as it is built. Click a place for its card.' },
        { h: 'Projects on the map' },
        { p: "From the Network era the late game's big purchases are **projects** (Network › Projects): one at a time, each once per company, paid when work starts and built over days. Each multiplies **site reach**, what every remote site adds to offers and to your friend's MMO; Edge Caches cut what web and streaming clients need instead. Each card shows what it changes, without it and with it. In Autonomy, the company that runs itself, the last project is its legacy: **Company** › Overview lists them." },
        { table: { head: ['Project', 'From', 'Price', 'Builds in', 'Does'], rows: INFRA_IDS.map((id) => [INFRA_TEXT[id].label, tierName(B.infra[id].era), $(B.infra[id].price), `${B.infra[id].days} days`, INFRA_TEXT[id].effect]) } },
      ],
    },
    {
      id: 'story',
      group: 'Growing',
      title: 'Moments and Founder\'s Calls',
      icon: 'scroll',
      blocks: [
        { p: 'Each era opens with a **briefing**: where you are, the problem, what\'s new. Along the way, **moments** mark the beats of your story in the Log: your first player logging in, the fuse blowing, your first site coming online.' },
        { p: `From the ${T[B.story.callFromEra - 1]?.name ?? ''}, **Founder's Calls** ask you to decide something only you can: every ${B.story.callGapMin}–${B.story.callGapMax} days a call appears in **Company** › Overview with two answers, each saying plainly what it does. If you don't answer within ${B.story.callDays} days, the default stands.` },
        { list: CORE_CALLS.map((c) => `**${CALL_TEXT[c.id]?.title ?? c.id}** (${T[c.era - 1]?.name ?? ''})`) },
      ],
    },
    {
      id: 'automation',
      group: 'Growing',
      title: 'Automation and the Course',
      icon: 'robot',
      blocks: [
        { p: `Every chore you do by hand teaches a **script** that does it for you: repair failed servers often enough and you learn ${SCRIPT_TEXT.autoRepair.name}, take on clients and you learn the ${SCRIPT_TEXT.salesDesk.name}, and so on. Research teaches them too: the Operations queue holds every script. Once you have learned one, switch it on in the **Automation** program (its button shows a dot while one waits), or press **Automate it** beside the alert for its chore.` },
        { table: { head: ['Script', 'Does', 'Usable from', 'How you learn it'], rows: SCRIPT_IDS.map((id) => [SCRIPT_TEXT[id].name, SCRIPT_TEXT[id].does, tierName(SCR[id].era), scriptHint(id)]) } },
        { p: `A running script charges a fee every hour and does its chore every few hours, a few jobs at a time, through the same buttons you press: it follows every rule you do. It keeps ${AU.reserveHours} hours of running costs in reserve (at least ${$(AU.reserveFloor)}), so it never spends the money that keeps the lights on.` },
        { h: 'Levels' },
        { p: `Each script has ${AU.maxLevel} levels, bought in the Automation program's **Level** tab; each costs ${AU.priceGrowth}× the one before. A level runs the script more often and lets it do more each run, for a higher fee, and some levels bring a rule of their own:` },
        { list: SCRIPT_IDS.flatMap((id) => Array.from({ length: AU.maxLevel }, (_, i) => i + 1).flatMap((lv) => { const rule = scriptRule(id, lv); return rule ? [`**${SCRIPT_TEXT[id].name}** level ${lv}: ${rule}.`] : []; })) },
        { p: `Your **automation level** is the sum of your scripts' levels, out of ${MAX_AUTOMATION}; from the Garage every era asks for some. **Hands-off** is the share of yesterday's chores your scripts did.` },
        { h: 'The Automation program' },
        { p: 'Like the Scheduled Tasks of old, the **Automation** program lists every script: its status (the era it opens in, how far along learning it you are, Off, Running, or Always on), its level as a row of boxes, its fee an hour and the chores it did today. Above the list are your automation level, Hands-off, the fees and what the next era asks for. Select a script for its property sheet:' },
        { list: ['**General**: what it does, its switch, and how to learn it, with a bar for how far along you are.', '**Level**: this level against the next (how often it runs, how many jobs a run, its fee), the rule the next level brings, and the button that buys it.', "**History**: its latest lines from the Log."] },
        { p: 'A run that does something writes one line in the Log, in teal; press **Scripts** above the Log to hide them. In the Server Room, the script\'s icon pops up in a bubble over each rack it worked on (unless **Reduced motion** is on in Settings). The top bar shows your automation level; **Company** › Overview adds Hands-off and the fees.' },
        { h: 'Autonomy' },
        { p: `In Autonomy every script you have learned runs for good, and the company needs you for one thing, to decide what it is for. Pick its **Course** in **Company** › Overview (you can change it every ${B.course.cooldownDays} days):` },
        { list: COURSE_IDS.map((id) => `**${COURSE_TEXT[id].name}**: ${COURSE_TEXT[id].effect}.`) },
        { p: `When every script reaches level ${AU.maxLevel}, the data centre goes **lights out**: nobody needs to go in. Founder's Calls keep coming; in Autonomy, they are most of what you do.` },
      ],
    },
    {
      id: 'upgrades',
      group: 'Growing',
      title: 'Upgrades',
      icon: 'upgrade',
      tier: 2,
      blocks: [
        { p: 'Upgrades (the **Upgrades** program) improve everything you already own, level by level. Each level costs more than the last. They last for the current company.' },
        { table: { head: ['Upgrade', 'Opens', 'Levels', 'Per level', 'First level'], rows: UPGRADE_IDS.map((id) => [UPGRADE_LABEL[id], `Era ${U[id].tier}`, String(U[id].max), UPGRADE_DESC[id], $(U[id].base)]) } },
        { tip: 'Upgrades are the biggest money sink in the game. Buy the ones that fix your current bottleneck first.' },
      ],
    },
    {
      id: 'builds',
      group: 'Growing',
      title: 'Server builds',
      icon: 'puzzle',
      tier: 2,
      blocks: [
        { p: "Each rack has a **build**: the CPU, memory, accelerator and power supply every server in it uses (the **Parts** tab of the Selected column when you select a rack). Parts cost a share of each server's price, and change compute, power and heat. Refitting a rack pays for the new parts, refunds half the old ones, and reboots it." },
        { table: { head: ['Part', 'Slot', 'Opens', 'Extra cost', 'Good for'], rows: PART_SLOTS.flatMap((slot) => Object.keys(B.parts[slot]).filter((id) => id !== 'standard' && id !== 'none').map((id) => [PART_LABEL[id as keyof typeof PART_LABEL], PART_SLOT_LABEL[slot], tierName(PART_TIER(slot, id)), `+${pct(PART_COST(slot, id))}`, PART_BLURB[id as keyof typeof PART_BLURB]])) } },
      ],
    },

    // ---- Threats ----
    {
      id: 'events',
      group: 'Threats',
      title: 'Random events',
      icon: 'dice',
      blocks: [
        { p: `From Day ${Math.round(B.events.timerStartsAt / B.time.ticksPerDay) + 1}, something happens every ${B.events.gapMin / B.time.ticksPerDay}–${B.events.gapMax / B.time.ticksPerDay} days:` },
        { list: [`**Heatwave**: server heat ×${B.events.heatwave.mult} for ${B.events.heatwave.ticks} hours.`, '**Power flicker**: every server trips at once, unless you have a UPS.', `**Traffic spike**: a contract needs ×${B.events.spike.mult} compute for ${B.events.spike.ticks} hours.`] },
      ],
    },
    {
      id: 'ddos',
      group: 'Threats',
      title: 'DDoS attacks',
      icon: 'shield',
      tier: B.ddos.fromTier,
      blocks: [
        { figure: 'ddos' },
        { p: `From ${tierName(B.ddos.fromTier)}, attackers flood the clusters that host your clients. Threat intel warns you ${B.ddos.warnTicks} hours ahead: an alert shows its size. An attack lasts ${B.ddos.durationMin}–${B.ddos.durationMax} hours. The first one is a half-strength probe.` },
        { list: [`**Firewall** (\`X\`): blocks ${B.ddos.firewallAbsorb} attack units.`, `**Traffic Filtering** upgrade: −${pct(U.filtering.perLevel)} attack strength per level.`, '**Hardened Network** skill: weaker attacks for every company.'] },
        { p: `Whatever gets through takes its share of every HQ cluster's compute: clients go short and lose happiness. Remote sites are untouched. Block a whole attack for +${B.ddos.repRepelled} reputation.` },
      ],
    },

    // ---- Endgame ----
    {
      id: 'selling',
      group: 'Rebirth',
      title: 'Selling the company',
      icon: 'gem',
      tier: B.rebirth.minTier,
      blocks: [
        { p: `From ${tierName(B.rebirth.minTier)} you can **sell the company** (**Step away** in **Company** › Overview). You earn **Founder Points ◆** = the square root of (lifetime earnings ÷ ${n(B.rebirth.pointsDivisor)}), rounded down: ${[100_000, 250_000, 1_000_000].map((x) => `${$(x)} → ◆ ${Math.floor(Math.sqrt(x / B.rebirth.pointsDivisor))}`).join(', ')}.` },
        { p: 'Selling resets the company (cash, buildings, era, tech, improvements; Patents keeps learned buildings and servers, each ready once you reach its era) but keeps your ◆, skills, achievements and profile stats. Spend ◆ in the Founder Skill Tree, choose a location, then found your next company.' },
        { tip: 'Each extra ◆ needs more earnings than the last. Selling earlier and more often is a valid strategy.' },
      ],
    },
    {
      id: 'skills',
      group: 'Rebirth',
      title: 'Founder Skill Tree',
      icon: 'oak',
      blocks: [
        { figure: 'tree' },
        { p: 'Between companies you spend ◆ on permanent skills in four branches. A skill needs the one above it to have at least one level. Each level costs more ◆.' },
        { table: { head: ['Skill', 'Branch', 'Levels', 'Per level'], rows: PERK_IDS.map((id) => [PERK_LABEL[id], BRANCH_LABEL[TREE[id].branch], String(B.perks[id].max), perkEffect(id, 1)]) } },
      ],
    },
    {
      id: 'locations',
      group: 'Rebirth',
      title: 'Locations',
      icon: 'map',
      blocks: [
        { p: 'A new game starts in Hometown. Each company you found after a sale or bankruptcy picks a location, which changes the air temperature, the electricity price, contract pay, DDoS strength and how much sun your Rooftop Solar gets.' },
        { table: { head: ['Location', 'Changes', ''], rows: LOCATION_IDS.map((id) => [LOCATION_LABEL[id], locationEffects(id).join(', '), LOCATION_BLURB[id]]) } },
      ],
    },
    {
      id: 'bank',
      group: 'Rebirth',
      title: 'The bank',
      icon: 'bank',
      blocks: [
        { p: `The **Bank** (in **Company**) lends one loan at a time, the largest your tier allows: ${B.bank.loans.map((l) => `${$(l.amount)} from ${tierName(l.tier)}`).join(', ')}.` },
        { p: `You owe ${pct(B.bank.fee)} more than you borrowed. The bank takes ${pct(B.bank.repayShare)} of everything you earn until it's paid, so a loan alone can't bankrupt you. **Repay now** pays off the rest at any time.` },
        { tip: 'A loan early on gets your first racks running sooner. It is optional: the fee is the price.' },
      ],
    },

    // ---- Interface ----
    {
      id: 'controls',
      group: 'Interface',
      title: 'The console and controls',
      icon: 'keyboard',
      blocks: [
        { h: 'The console' },
        {
          list: [
            '**The top bar**: the era, your **cash** with your income an hour (click it for the Bank), the load your clients use of what you have, **power** and the hottest tile, your automation level, Founder Points ◆, the day, the speed buttons, sound and the **menu** (the gear: a new company, save, load, Help, Settings, the tutorial again).',
            '**The programs**, down the left: the Server Room, Clients, Automation, Upgrades, Research, later the Network, and **Company** (its Overview, the Bank and Reports). A dot on one means something there waits for you. **Tune-up** opens from a rack: **Tune-up…** on its Servers tab.',
            '**The right-hand side**: the next era\'s goals with the button that moves you on, then what needs you, each problem with its fix, then the **Log** of what happened (it keeps it). People talk in the Log too: your friend\'s players, clients, researchers and sites (its **People** button hides them).',
            '**The Server Room**: its toolbar holds everything you can build, the cable tool and room expansion; the last tool is your next breakthrough (point at it to see how to learn it), and a wheel scrolls the toolbar when it holds more than fits. Under the room are the **Heat** and **Power** maps and the zoom. Click anything in the room to see it under **Selected** on the right; ✕ or `Esc` lets go.',
            '**On a phone**: the bar at the top opens what needs you, and the tabs at the bottom switch programs; **More** holds the rest and the menu.',
          ],
        },
        { h: 'Controls' },
        {
          table: {
            head: ['Key / mouse', 'Does'],
            rows: controlRows(),
          },
        },
      ],
    },
    {
      id: 'stats',
      group: 'Interface',
      title: 'Stats, achievements and sound',
      icon: 'chart',
      blocks: [
        { p: '**Reports** (in **Company**): income, power draw and capacity, the hottest tile over the last days, and **PUE** (total power ÷ server power; closer to 1 means less spent on cooling).' },
        { p: '**Records** (in Reports): the fastest $1M, peak load, clients completed, renewals, the most players your friend\'s MMO had, companies founded and more. The **Timeline** notes firsts and era moves as they happen; like the charts it starts fresh when a save is opened.' },
        { p: '**Achievements** (in Reports) are kept across every company on your profile.' },
        { p: '**Sound**: a room hum that follows your power load, fans, and effects for payouts, alarms and attacks. `M` or the speaker on the top bar mutes.' },
        { p: '**Saving** is automatic. The menu (the gear at the top right) saves a copy, loads, starts a new company (skills kept) and replays the tutorial; the main menu can delete the save.' },
      ],
    },
  ];
}

export const HANDBOOK: readonly Chapter[] = build();

export const HANDBOOK_GROUPS: readonly string[] = [...new Set(HANDBOOK.map((c) => c.group))];

export function chapterById(id: string): Chapter | undefined {
  return HANDBOOK.find((c) => c.id === id);
}
