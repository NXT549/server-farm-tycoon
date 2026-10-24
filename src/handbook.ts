// The in-game Handbook (DESIGN §21, decision HB1): every system explained, one chapter each. Pure
// data built from BALANCE and the label tables, so the numbers can't drift from the game. The
// screen that shows it is render/handbook.ts. Inline marks: **bold** and `key` (a key cap).
import { BALANCE } from './balance';
import {
  BUILD_DEFS,
  GENRE_BLURB,
  GENRE_ICON,
  GENRE_LABEL,
  MODEL_BLURB,
  MODEL_LABEL,
  SIZE_LABEL,
  CLIENT_LABEL,
  CLIENT_RULE,
  JOB_LABEL,
  LOCATION_BLURB,
  LOCATION_ICON,
  LOCATION_LABEL,
  locationEffects,
  PART_BLURB,
  PART_LABEL,
  PART_SLOT_LABEL,
  PERK_LABEL,
  perkEffect,
  SERVER_LABEL,
  UPGRADE_LABEL,
} from './entities';
import { formatMoney } from './format';
import { TREE } from './sim/skilltree';
import { GENRE_IDS, JOB_IDS, LOCATION_IDS, MODEL_IDS, PART_SLOTS, PERK_IDS, SIZE_IDS, UPGRADE_IDS, type ClientType, type LicenceId, type PartSlot } from './state';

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
  | 'studio'
  | 'liveGames'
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
  | 'upgrades'
  | 'jobs'
  | 'builds'
  | 'events'
  | 'ddos'
  | 'selling'
  | 'skills'
  | 'locations'
  | 'bank'
  | 'controls'
  | 'stats';

export interface Chapter {
  id: ChapterId;
  group: string;
  title: string;
  icon: string;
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
const T = B.progression.tiers;
const tierName = (tier: number) => `Tier ${tier} ${T[tier - 1]?.name ?? ''}`.trim();
const lic = (id: LicenceId) => B.progression.licences[id];
const EN = B.energy;
const NW = B.network;
const SG = B.studio;
const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

const LICENCE_LABEL: Record<LicenceId, string> = {
  ups: BUILD_DEFS.ups.label,
  firewall: BUILD_DEFS.firewall.label,
  battery: BUILD_DEFS.battery.label,
  crac: BUILD_DEFS.crac.label,
  pro: SERVER_LABEL.pro,
  substation: BUILD_DEFS.substation.label,
  chiller: BUILD_DEFS.chiller.label,
  blade: SERVER_LABEL.blade,
};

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

const JOB_DETAIL: Record<(typeof JOB_IDS)[number], string> = {
  contracts: 'The default. Its compute serves your contracts (Contracts chapter).',
  mining: `Pays the coin price (around ${$(B.mining.base)} per compute per hour, drifting up and down, with booms ×${B.mining.boomMult} and crashes ×${B.mining.crashMult}) for each compute. Extra compute pays less and less: half the value at ${B.mining.softCap} compute. Pair it with **ASIC** chips.`,
  shield: `Earns nothing, but every compute soaks up ${B.ddos.shieldPerCompute} units of DDoS traffic (a Firewall soaks ${B.ddos.firewallAbsorb}).`,
  hosting: `Your own service. Users arrive (about ${B.hosting.inflow} an hour) while every user has ${B.hosting.computePerUser} compute, and grow toward a market cap of ${n(B.hosting.marketCap)} + ${B.hosting.capPerRep} per reputation point. Each served user pays ${$(B.hosting.payPerUser * 100)} per 100 an hour. Fall short and users leave.`,
  botfarm: `Pays the most (${$(B.botfarm.payPerCompute)} per compute per hour), but builds police suspicion. Each day there's a chance of a raid (up to ${pct(B.botfarm.raidChanceMax)} at full suspicion): a fine of ${B.botfarm.fineTicks} hours of the farm's pay and −${B.botfarm.repLoss} reputation.`,
  science: `Donates compute to research: a small grant (${$(B.science.payPerCompute)} per compute) and reputation, with diminishing returns. The only job besides contracts that raises reputation.`,
  training: `Runs one AI training job at a time: ${n(B.training.runBase)} compute-hours, paying ${$(B.training.payPerCompute)} per compute-hour at the end. Each finished run is bigger. An outage rolls back to the last checkpoint (every ${pct(B.training.checkpointFrac)}). Pair it with **GPUs**.`,
  trading: `Pays ${$(B.trading.basePerCompute)} per compute per hour, climbing to ×${B.trading.maxMult} after ${B.trading.streakFull} hours without an outage. Any outage, power trip or DDoS leak resets the streak. Needs a **UPS** in the room.`,
};

const PART_TIER = (slot: PartSlot, id: string): number => (B.parts[slot] as Record<string, { tier: number }>)[id]?.tier ?? 1;
const PART_COST = (slot: PartSlot, id: string): number => (B.parts[slot] as Record<string, { costFrac: number }>)[id]?.costFrac ?? 0;

function build(): Chapter[] {
  return [
    // ---- Basics ----
    {
      id: 'welcome',
      group: 'Basics',
      title: 'Your data centre',
      icon: '🏢',
      blocks: [
        { figure: 'rack' },
        { p: `You run a data centre that starts in a garage. Clients rent your **compute** (computing power); you earn money for every hour you serve them. Build racks, fill them with servers, keep them powered and cool, and grow.` },
        { p: `The long goal is **${$(B.economy.winLifetime)} in lifetime earnings**. Along the way your company climbs six tiers, each opening new kit. From Tier ${B.rebirth.minTier} you can sell the company and start again stronger.` },
        { h: 'The core loop' },
        { list: ['Accept a contract (Contracts tab).', 'Have enough online compute to serve it: racks + servers.', 'Keep the power under capacity and the racks cool.', 'Get paid every hour, and reinvest.'] },
        { tip: `Lost? Press \`B\` any time to open this Handbook. ☰ Menu can replay the first-run tutorial.` },
      ],
    },
    {
      id: 'time',
      group: 'Basics',
      title: 'Time and speed',
      icon: '⏱️',
      blocks: [
        { p: `The game runs in **hours** (ticks). A day is ${B.time.ticksPerDay} hours. At 1× an hour lasts one second; 2× and 4× run faster.` },
        { list: ['`Space` pauses or resumes.', '`1` `2` `3` set 1×, 2× and 4×.', 'You can build, buy and plan while paused.', 'Menus, the Handbook and full-screen screens pause the game.'] },
      ],
    },
    {
      id: 'building',
      group: 'Basics',
      title: 'Building and the room',
      icon: '🧱',
      blocks: [
        { p: `Pick something in the **Build** list (or press its hotkey), then click a floor tile. **Shift**+click places several; right-click or \`Esc\` cancels. Select anything to see it in the **Info** tab.` },
        { table: { head: ['Build', 'Key', 'Price', 'What it does'], rows: (Object.keys(BUILD_DEFS) as (keyof typeof BUILD_DEFS)[]).map((k) => [BUILD_DEFS[k].label, BUILD_DEFS[k].hotkey, $(E[k].cost), BUILD_DEFS[k].blurb]) } },
        { p: `Selling refunds ${pct(B.sellRefund)} of the current price. A rack with servers asks twice before selling.` },
        { h: 'A bigger room' },
        { p: `**Expand room** adds ${B.room.expandCols} columns. The first costs ${$(B.room.expandBaseCost)}; each one after costs ×${B.room.expandMult} more. Your tier caps the room's width.` },
      ],
    },
    {
      id: 'servers',
      group: 'Basics',
      title: 'Racks and servers',
      icon: '🗄️',
      blocks: [
        { p: `Servers live in racks. A rack starts with ${E.rack.slots} slots; select it and use **+ Basic**, **+ Pro** or **+ Blade**, or **Fill** to fill every empty slot at once.` },
        {
          table: {
            head: ['Server', 'Price', 'Compute', 'Power', 'Heat', 'Opens'],
            rows: (['basic', 'pro', 'blade'] as const).map((k) => [SERVER_LABEL[k], $(S[k].cost), String(S[k].compute), `${n(S[k].watts)}W`, String(S[k].heat), k === 'basic' ? 'start' : `licence, ${tierName(lic(k).tier)}`]),
          },
        },
        { h: 'Bigger racks' },
        { p: `Racks grow to ${B.racks.sizes.map((s) => `${s.slots} slots (${tierName(s.tier)}, ${$(s.cost)})`).join(' and ')}. More servers on one tile means more heat on that tile, and growing costs more per slot than a new rack, so it's best when floor space runs out.` },
        { p: `Every server in a rack shares the rack's **job** and **build** (see Rack jobs and Server builds).` },
      ],
    },

    {
      id: 'network',
      group: 'Basics',
      title: 'Clusters and cables',
      icon: '🔌',
      blocks: [
        { p: `Racks work alone until you **link** them. Press \`K\` (🔌 Cable), click a rack or a **${BUILD_DEFS.netSwitch.label}**, then another: a cable runs under the floor between them. Keep clicking to lay a chain. Linked racks form a **cluster** that pools its compute, so one big game can run on many racks.` },
        { list: [`A cable costs ${$(NW.cable.base)} + ${$(NW.cable.perTile)} per tile and reaches ${NW.cable.maxTiles} tiles.`, `A rack has ${NW.ports.rack} ports, so racks alone make chains. A **${BUILD_DEFS.netSwitch.label}** (\`${BUILD_DEFS.netSwitch.hotkey}\`) has ${NW.ports.netSwitch}: link racks to it in a star.`, `Every hop past ${NW.freeHops} across the cluster costs ${pct(NW.perHop)} of its compute (up to ${pct(NW.maxOverhead)}). A long chain loses compute; a switch in the middle keeps it tight.`, 'Select a rack or switch to see its cluster in the Info tab, and cut cables with ✂.'] },
        { tip: 'Each cluster gets its own colour, shown on its cables. Data pulses run along cables while its servers are online.' },
      ],
    },

// ---- Studio ----
    {
      id: 'studio',
      group: 'Studio',
      title: 'Making games',
      icon: '🎮',
      blocks: [
        { p: 'Your studio makes games and runs them on your own servers. Open the **🎮 Studio** tab, pick a genre, a size and a business model, and press **Start**: you pay the budget up front.' },
        { table: { head: ['Genre', 'Opens', 'Compute per player', 'Note'], rows: GENRE_IDS.map((g) => [`${GENRE_ICON[g]} ${GENRE_LABEL[g]}`, `Tier ${SG.genres[g].tier}`, String(SG.genres[g].computePerPlayer), GENRE_BLURB[g]]) } },
        { table: { head: ['Size', 'Opens', 'Work', 'Budget', 'Players (about)'], rows: SIZE_IDS.map((z) => [SIZE_LABEL[z], `Tier ${SG.sizes[z].tier}`, `${n(SG.sizes[z].work)} compute-hours`, $(SG.sizes[z].cost), n(SG.sizes[z].audience)]) } },
        { list: MODEL_IDS.map((mo) => `**${MODEL_LABEL[mo]}**: ${MODEL_BLURB[mo]}.`) },
        { h: 'Building it' },
        { p: `Put a cluster on the project: the project card lists free clusters, or select a rack and pick **Develop** in its Cluster card. Every compute-hour its servers run is a compute-hour of work, so a bigger cluster builds faster: link more racks with cables (\`K\`). At 100% it's ready; keep going to polish it (up to ${pct(SG.quality.polishMax)}), or release early from ${pct(SG.quality.rushFrom)} at a quality cost.` },
        { p: `Quality (0–100) is decided at release: a base of ${SG.quality.base}, +${SG.quality.xpPerRelease} for each earlier game in the genre (up to +${SG.quality.xpMax}), +${SG.quality.trendBonus} if the genre is **trending** (it changes every ${SG.trendDays} days), up to +${(SG.quality.polishMax - 1) * SG.quality.polishPerWork} for polish, minus a rush penalty, plus or minus a review roll of ${SG.quality.roll}.` },
        { tip: 'The servers that built a game become its game servers when you release it.' },
      ],
    },
    {
      id: 'liveGames',
      group: 'Studio',
      title: 'Running live games',
      icon: '🕹️',
      blocks: [
        { p: `A released game is **live**. Day one brings a launch rush (each genre's spike, bigger with fans and for sequels), then players settle toward the game's audience: its size and genre, its rating, how fresh it is, your fans, and any trend or viral moment.` },
        { list: [`Every player needs compute, and evenings are busier (×${SG.live.eveningMult} from ${SG.live.eveningFrom}:00) than nights (×${SG.live.nightMult}). Its host cluster has to keep up.`, `Short of compute, players **lag**: they leave and the rating falls. With no host cluster the game is **offline**.`, 'Shooters and Battle Royale feel network hops twice as much: keep their clusters tight with a Network Switch.', 'DDoS attacks hit live games too.', `Revenue: Premium sells a copy to each new player, then a little per hour; Free-to-play earns more per hour.`] },
        { h: 'Keeping the fan base alive' },
        { p: `Games fade: freshness drops every hour toward ${pct(SG.live.freshFloor)}, and players drift away with it. Ship content to bring them back:` },
        { list: [`**🎁 DLC** (${pct(SG.dlc.workFrac)} of the game's work and budget): freshness back to ${pct(SG.dlc.freshness)}, +${SG.dlc.sentiment} rating, and ${pct(SG.dlc.attach)} of players buy it.`, `**🛠 Update** (free, ${pct(SG.update.workFrac)} of the work): +${SG.update.sentiment} rating and a little freshness.`, `**2️⃣ Sequel**: a new game in the same genre with +${SG.quality.sequelBonus} quality and a ×${SG.sequel.launchMult} launch.`, '**Retire** a game to free its servers; it stays in your history.'] },
        { p: `**Fans** (❤ in the Studio tab) grow while people play your well-rated games and shrink when they play bad ones; they also fade slowly. Fans raise every game's audience (up to ×${1 + SG.fans.boostMax}) and every launch. A studio that stops releasing loses them.` },
        { p: `A well-liked game (${SG.viral.minSentiment}+ rating) can **go viral**: ×${SG.viral.mult} players for a while. Have spare servers ready. Each day a game rated ${SG.rep.goodAt}+ earns reputation; one at ${SG.rep.badAt} or less costs some.` },
      ],
    },

    // ---- Power and heat ----
    {
      id: 'power',
      group: 'Power and heat',
      title: 'Power',
      icon: '⚡',
      blocks: [
        { figure: 'power' },
        { p: `Every server and most machines draw watts. The **⚡** readout shows draw / capacity. You start with ${n(B.start.mainsW)}W from the mains.` },
        { list: [`**PDU** (\`E\`): +${n(E.pdu.capacityW)}W for ${$(E.pdu.cost)}.`, `**Substation** (\`G\`, ${tierName(lic('substation').tier)}): +${n(E.substation.capacityW)}W.`, `**UPS** (\`U\`, ${tierName(lic('ups').tier)}): rides out power flickers, and HFT Trading and Fintech clients need one.`] },
        { p: `Over capacity, the **newest servers trip** offline until there's room again. They restart oldest first and take ${B.power.restartDelay} hours to come back.` },
        { p: `Electricity costs ${$(B.power.electricityPerW * 1000)} an hour for every 1,000W you draw. Efficient PSUs, the Energy Deal upgrade, Titanium PSUs, Solar Subsidies and cheaper locations all cut it. From ${tierName(EN.tariffFromTier)} the price changes with the hour (Energy chapter).` },
      ],
    },
    {
      id: 'energy',
      group: 'Power and heat',
      title: 'Energy: prices, batteries, solar',
      icon: '🔋',
      tier: EN.tariffFromTier,
      blocks: [
        { figure: 'energy' },
        { p: `From ${tierName(EN.tariffFromTier)} your power company bills by the hour. The chip next to the clock shows the price right now.` },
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
        { p: `A **${BUILD_DEFS.battery.label}** (\`${BUILD_DEFS.battery.hotkey}\`, licence at ${tierName(lic('battery').tier)}) stores ${n(EN.battery.storeWh / 1000)} kWh. At night it charges at up to ${n(EN.battery.rateW)}W from spare grid capacity: it never takes power your servers need, and ${pct(1 - EN.battery.efficiency)} is lost charging. At peak it powers your room at up to ${n(EN.battery.rateW)}W, so you buy less at the peak price. Batteries share one pool: more batteries store more and move power faster.` },
        { p: "Batteries only change your bill. They never add capacity, so they can't stop servers tripping when you draw too much." },
        { tip: `A battery saves the most when your room draws at least ${n(EN.battery.rateW)}W during the evening peak.` },
        { h: UPGRADE_LABEL.solar },
        { p: `The **${UPGRADE_LABEL.solar}** upgrade (${tierName(U.solar.tier)}, Upgrades tab) adds ${n(U.solar.perLevel)}W of free power at noon per level, up to ${U.solar.max} levels. Panels produce from ${hh(EN.sunrise)} to ${hh(EN.sunset)}, most at midday. Solar powers your room first; anything left over charges your batteries, and the rest is wasted.` },
        { table: { head: ['Location', 'Solar'], rows: LOCATION_IDS.map((id) => [`${LOCATION_ICON[id]} ${LOCATION_LABEL[id]}`, `×${B.locations[id].solarMult}`]) } },
        { p: 'Like batteries, solar only lowers your bill: it never adds capacity. The **Stats** tab charts your draw, what you bought from the grid and what the sun gave.' },
      ],
    },
    {
      id: 'heat',
      group: 'Power and heat',
      title: 'Heat and cooling',
      icon: '🌡️',
      blocks: [
        { figure: 'heat' },
        { p: `Online servers heat their tile; heat spreads to neighbours and walls hold it in. Press \`H\` for the heat map and hover a tile for its temperature. The room's air starts at ${B.heat.ambient}°C (other locations differ).` },
        { list: [`Above **${B.heat.warn}°C**: servers wear out ${B.wear.hotMult}× faster.`, `Above **${B.heat.crit}°C**: each server has a ${pct(B.heat.failChance)} chance per hour to fail.`] },
        { p: 'Cooling machines cool every tile within their radius (a square around them):' },
        { table: { head: ['Cooler', 'Cooling', 'Radius', 'Power', 'Opens'], rows: (['fanWall', 'crac', 'chiller'] as const).map((k) => [BUILD_DEFS[k].label, String(E[k].cooling), String(E[k].radius), `${n(E[k].watts)}W`, k === 'fanWall' ? 'start' : `licence, ${tierName(lic(k).tier)}`]) } },
        { tip: 'Put coolers between racks so one machine covers several. Hot/Cold Aisles and Cooling Research make every cooler stronger.' },
      ],
    },
    {
      id: 'failures',
      group: 'Power and heat',
      title: 'Failures and repairs',
      icon: '🔧',
      blocks: [
        { p: `Servers fail when their tile runs above ${B.heat.crit}°C, or when they're worn out (Wear chapter). A failed server gives no compute and needs a repair.` },
        { p: `A repair costs ${pct(B.repair.costFrac)} of the server's price and takes ${B.repair.ticks} hours. Select the rack and press **Repair**, or use **🔧 Repair all** in the top bar. On-call Techs make repairs cheaper and faster; the Maintenance Crew skill repairs for you.` },
      ],
    },
    {
      id: 'wear',
      group: 'Power and heat',
      title: 'Wear and servicing',
      icon: '🧰',
      tier: 1,
      blocks: [
        { figure: 'wear' },
        { p: `Running servers slowly wear out (the health bar in the rack panel). On a cool rack a server is worn after about ${n(Math.round(B.wear.failFrom / B.wear.perTick))} hours; above ${B.heat.warn}°C it's ${B.wear.hotMult}× faster, above ${B.heat.crit}°C ${B.wear.critMult}×, and Crypto Mining and AI Training racks wear ×${B.wear.jobMult.mining ?? 1}.` },
        { p: `From ${pct(1 - B.wear.failFrom)} health (amber LEDs, a wrench tag on the rack) a worn server may fail, more often the more worn it is.` },
        { p: `**🧰 Service** on a rack restores every working server to full health at once, with no downtime. It costs ${pct(B.wear.serviceFrac)} of a server's price × its wear: servicing at the worn line costs less than a repair. **🧰** in the top bar services every worn rack. A repair also restores full health.` },
      ],
    },

    // ---- Business ----
    {
      id: 'contracts',
      group: 'Business',
      title: 'Contracts',
      icon: '📄',
      blocks: [
        { figure: 'contract' },
        { p: `The **Contracts** tab shows offers. Each needs some compute for a number of hours and pays by the hour, plus a **completion bonus** of ${C.completeBonusTicks} hours' pay. New offers arrive every ${C.refreshEvery} hours. You can run as many contracts as your tier's **slots** allow.` },
        { p: `Every hour, your online compute is shared out, oldest contract first. A contract pays for the share it gets.` },
        { list: [`Fully served: satisfaction +${C.satServed} an hour.`, `Short: it loses up to ${C.satUnserved} satisfaction an hour (in proportion to the shortfall). At ${C.unhappyAt} you get a warning.`, `At 0 the client cancels: a fine of ${C.cancelPenaltyTicks} hours' pay and −${C.repCancelled} reputation. Cancelling yourself costs the same fine but only −${C.repManualCancel} reputation.`] },
        { p: `Offers grow with your reputation: up to ${C.maxComputeBase} + ${C.maxComputePerRep} compute per reputation point.` },
        { tip: 'Keep some spare compute: traffic spikes and DDoS attacks eat into it.' },
      ],
    },
    {
      id: 'clients',
      group: 'Business',
      title: 'Client types',
      icon: '👥',
      tier: 2,
      blocks: [
        { p: 'From Tier 2, offers come from different kinds of clients (the badge on each card):' },
        { table: { head: ['Client', 'Opens', 'Pay', 'Rule'], rows: (Object.keys(B.clientTypes) as ClientType[]).map((k) => [CLIENT_LABEL[k], `Tier ${B.clientTypes[k].tier}`, `×${B.clientTypes[k].rate}`, CLIENT_RULE[k]]) } },
        { p: 'Research Batch clients are served after everyone else and never lose patience, so they soak up spare compute.' },
      ],
    },
    {
      id: 'reputation',
      group: 'Business',
      title: 'Reputation',
      icon: '⭐',
      blocks: [
        { p: `Reputation (0–${C.repMax}) makes offers bigger and is a goal for higher tiers. You start at ${B.start.reputation}.` },
        { list: [`+${C.repCompleted} for each finished contract.`, `+${C.repDailyUptime} for each day every contract was fully served.`, `+${B.ddos.repRepelled} for each DDoS attack fully blocked.`, 'Science Grid racks earn a little.', `−${C.repCancelled} when a client cancels; −${B.botfarm.repLoss} for a police raid.`] },
      ],
    },
    {
      id: 'money',
      group: 'Business',
      title: 'Money and bankruptcy',
      icon: '💵',
      blocks: [
        { p: `**Cash** (top left) is what you can spend; the number next to it is your net income per hour. **Lifetime earnings** count everything your servers earned (not loans or sales) and drive tiers, Founder Points and the ${$(B.economy.winLifetime)} goal.` },
        { p: `Buying never takes you below $0, but power bills, fines and penalties can. **${B.economy.bankruptTicks} hours in a row below $0 is bankruptcy**: the company ends, but your skills and unspent ◆ are kept.` },
        { tip: 'A red banner counts down while you are below $0. Sell spare machines or cancel a contract you can\'t serve.' },
      ],
    },

    // ---- Growing ----
    {
      id: 'tiers',
      group: 'Growing',
      title: 'Company tiers and licences',
      icon: '📈',
      blocks: [
        { figure: 'tiers' },
        { p: 'Meet every goal of the next tier and you move up automatically. Each tier gives more contract slots, a bigger room limit, and opens new **licences**, rack jobs, parts and upgrades. The **Progress** tab shows your goals.' },
        { table: { head: ['Tier', 'Lifetime', 'Reputation', 'Contracts done', 'Slots', 'Room up to'], rows: T.map((t, i) => [tierName(i + 1), t.lifetime ? $(t.lifetime) : '—', t.rep ? String(t.rep) : '—', t.completed ? String(t.completed) : '—', String(t.slots), `${t.roomMaxCols} cols`]) } },
        { h: 'Licences' },
        { p: 'A licence is a one-off purchase that lets you build an item for the rest of the company. Buy them in the Progress tab once your tier opens them.' },
        { table: { head: ['Licence', 'Opens at', 'Price'], rows: (Object.keys(B.progression.licences) as LicenceId[]).map((k) => [LICENCE_LABEL[k], tierName(lic(k).tier), $(lic(k).cost)]) } },
      ],
    },
    {
      id: 'upgrades',
      group: 'Growing',
      title: 'Upgrades',
      icon: '⬆️',
      tier: 2,
      blocks: [
        { p: 'Upgrades (Upgrades tab) improve everything you already own, level by level. Each level costs more than the last. They last for the current company.' },
        { table: { head: ['Upgrade', 'Opens', 'Levels', 'Per level', 'First level'], rows: UPGRADE_IDS.map((id) => [UPGRADE_LABEL[id], `Tier ${U[id].tier}`, String(U[id].max), UPGRADE_DESC[id], $(U[id].base)]) } },
        { tip: 'Upgrades are the biggest money sink in the game. Buy the ones that fix your current bottleneck first.' },
      ],
    },
    {
      id: 'jobs',
      group: 'Growing',
      title: 'Rack jobs',
      icon: '🛠️',
      tier: 2,
      blocks: [
        { p: 'Every rack has one job (select it, then pick a job in the Info tab). Switching reboots the rack. Contracts is the default; the others earn in their own ways:' },
        ...JOB_IDS.flatMap((j): HandbookBlock[] => [{ h: `${JOB_LABEL[j]} · Tier ${B.jobs[j].tier}` }, { p: JOB_DETAIL[j] }]),
        { tip: 'Rack-job income counts toward lifetime earnings, so jobs help you climb tiers too.' },
      ],
    },
    {
      id: 'builds',
      group: 'Growing',
      title: 'Server builds',
      icon: '🧩',
      tier: 2,
      blocks: [
        { p: "Each rack has a **build**: the CPU, memory, accelerator and power supply every server in it uses (Build card in the Info tab). Parts cost a share of each server's price, and change compute (per job), power and heat. Refitting a rack pays for the new parts, refunds half the old ones, and reboots it." },
        { table: { head: ['Part', 'Slot', 'Opens', 'Extra cost', 'Good for'], rows: PART_SLOTS.flatMap((slot) => Object.keys(B.parts[slot]).filter((id) => id !== 'standard' && id !== 'none').map((id) => [PART_LABEL[id as keyof typeof PART_LABEL], PART_SLOT_LABEL[slot], `Tier ${PART_TIER(slot, id)}`, `+${pct(PART_COST(slot, id))}`, PART_BLURB[id as keyof typeof PART_BLURB]])) } },
      ],
    },

    // ---- Threats ----
    {
      id: 'events',
      group: 'Threats',
      title: 'Random events',
      icon: '🎲',
      blocks: [
        { p: `From Day ${Math.round(B.events.timerStartsAt / B.time.ticksPerDay) + 1}, something happens every ${B.events.gapMin / B.time.ticksPerDay}–${B.events.gapMax / B.time.ticksPerDay} days:` },
        { list: [`**Heatwave**: server heat ×${B.events.heatwave.mult} for ${B.events.heatwave.ticks} hours.`, '**Power flicker**: every server trips at once, unless you have a UPS.', `**Traffic spike**: a contract needs ×${B.events.spike.mult} compute for ${B.events.spike.ticks} hours.`] },
      ],
    },
    {
      id: 'ddos',
      group: 'Threats',
      title: 'DDoS attacks',
      icon: '🛡️',
      tier: B.ddos.fromTier,
      blocks: [
        { figure: 'ddos' },
        { p: `From Tier ${B.ddos.fromTier}, attackers flood your public services (Contracts, Own Hosting and HFT Trading racks). Threat intel warns you ${B.ddos.warnTicks} hours ahead: **🛡** in the top bar shows the size. An attack lasts ${B.ddos.durationMin}–${B.ddos.durationMax} hours. The first one is a half-strength probe.` },
        { list: [`**Firewall** (\`X\`): blocks ${B.ddos.firewallAbsorb} attack units.`, `**DDoS Shield** racks: each compute blocks ${B.ddos.shieldPerCompute}.`, `**Traffic Filtering** upgrade: −${pct(U.filtering.perLevel)} attack strength per level.`] },
        { p: `Whatever gets through slows your public compute in proportion. Block a whole attack for +${B.ddos.repRepelled} reputation.` },
      ],
    },

    // ---- Endgame ----
    {
      id: 'selling',
      group: 'Rebirth',
      title: 'Selling the company',
      icon: '◆',
      tier: B.rebirth.minTier,
      blocks: [
        { p: `From Tier ${B.rebirth.minTier} you can **sell the company** (Progress tab). You earn **Founder Points ◆** = the square root of (lifetime earnings ÷ ${n(B.rebirth.pointsDivisor)}), rounded down: ${[100_000, 250_000, 1_000_000].map((x) => `${$(x)} → ◆ ${Math.floor(Math.sqrt(x / B.rebirth.pointsDivisor))}`).join(', ')}.` },
        { p: 'Selling resets the company (cash, buildings, tier, licences unless you have Patents, upgrades) but keeps your ◆, skills, achievements and profile stats. Spend ◆ in the Founder Skill Tree, choose a location, then found your next company.' },
        { tip: 'Each extra ◆ needs more earnings than the last. Selling earlier and more often is a valid strategy.' },
      ],
    },
    {
      id: 'skills',
      group: 'Rebirth',
      title: 'Founder Skill Tree',
      icon: '🌳',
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
      icon: '🗺️',
      blocks: [
        { p: 'A new game starts in Hometown. Each company you found after a sale or bankruptcy picks a location, which changes the air temperature, the electricity price, contract pay, DDoS strength and how much sun your Rooftop Solar gets.' },
        { table: { head: ['Location', 'Changes', ''], rows: LOCATION_IDS.map((id) => [`${LOCATION_ICON[id]} ${LOCATION_LABEL[id]}`, locationEffects(id).join(', '), LOCATION_BLURB[id]]) } },
      ],
    },
    {
      id: 'bank',
      group: 'Rebirth',
      title: 'The bank',
      icon: '🏦',
      blocks: [
        { p: `The **🏦 Bank** card (Upgrades tab) lends one loan at a time, the largest your tier allows: ${B.bank.loans.map((l) => `${$(l.amount)} from Tier ${l.tier}`).join(', ')}.` },
        { p: `You owe ${pct(B.bank.fee)} more than you borrowed. The bank takes ${pct(B.bank.repayShare)} of everything you earn until it's paid, so a loan alone can't bankrupt you. **Repay now** pays off the rest at any time.` },
        { tip: 'A loan early on gets your first racks running sooner. It is optional: the fee is the price.' },
      ],
    },

    // ---- Interface ----
    {
      id: 'controls',
      group: 'Interface',
      title: 'Controls',
      icon: '⌨️',
      blocks: [
        {
          table: {
            head: ['Key / mouse', 'Does'],
            rows: [
              ['Left-click', 'Place / select'],
              ['Shift + click', 'Place several'],
              ['`K`', 'Cable tool: link racks and switches'],
              ['Right-click, `Esc`', 'Cancel'],
              [`\`${(Object.keys(BUILD_DEFS) as (keyof typeof BUILD_DEFS)[]).map((k) => BUILD_DEFS[k].hotkey).join('` `')}\``, 'Pick a building'],
              ['`Space`, `1` `2` `3`', 'Pause, speed 1× / 2× / 4×'],
              ['`WASD`, arrows, wheel', 'Move and zoom the camera'],
              ['`P` / `H`', 'Power / heat overlay'],
              ['`M`', 'Sound on or off'],
              ['`B`', 'Open this Handbook'],
            ],
          },
        },
      ],
    },
    {
      id: 'stats',
      group: 'Interface',
      title: 'Stats, achievements and sound',
      icon: '📊',
      blocks: [
        { p: '**Stats** tab: income by source, power draw and capacity, the hottest tile over the last days, and **PUE** (total power ÷ server power; closer to 1 means less spent on cooling).' },
        { p: '**Achievements** (Progress tab) are kept across every company on your profile.' },
        { p: '**Sound**: a room hum that follows your power load, fans, and effects for payouts, alarms and attacks. `M` or 🔊 mutes; volumes are in ☰ Menu.' },
        { p: '**Saving** is automatic. ☰ Menu can start a new company (skills kept), replay the tutorial, or delete the save.' },
      ],
    },
  ];
}

export const HANDBOOK: readonly Chapter[] = build();

export const HANDBOOK_GROUPS: readonly string[] = [...new Set(HANDBOOK.map((c) => c.group))];

export function chapterById(id: string): Chapter | undefined {
  return HANDBOOK.find((c) => c.id === id);
}
