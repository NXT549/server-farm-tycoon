// The in-game Handbook (rebuild step 7.2, DESIGN §21, decision HB1): every system explained, one chapter each.
// Pure data built from BALANCE and the label tables, so the numbers can't drift from the game. The screen that
// shows it is Phase 8.10. Inline marks: **bold** and `key` (a key cap). The controls page is built from the
// keymap (app/input/keys.ts), so the list and the handler cannot disagree. Moved from src/handbook.ts.
import { BALANCE, CAMPAIGN_IDS, FINANCE_IDS, GENRE_IDS, HOLIDAY_IDS, INFRA_IDS, LOCATION_IDS, MODEL_IDS, NAMES, PART_SLOTS, PERK_IDS, QUEUE_IDS, SIZE_IDS, TECH_IDS, TREE, UPGRADE_IDS, type ClientType, type PartSlot, type Season, type TechId } from '../../content/index';
import { CALLS as CORE_CALLS } from '../../core/systems/story';
import { hypeBoost } from '../../core/queries/studio';
import { sitePue } from '../../core/queries/sites';
import { HIRE_ERA as HIRE_ERA_HB, QUEUE_ITEMS as QUEUE_ITEMS_HB, hoursOf } from '../../core/queries/research';
import { BUILD_HOTKEYS, BUILD_ORDER } from '../input/tools';
import { KEYMAP } from '../input/keys';
import { GOAL_KINDS, GOAL_LABEL, techHint, type GoalKind } from './era';
import { formatMoney } from './format';
import {
  BUILD_DEFS,
  CAMPAIGN_LABEL,
  EVENT_NAME,
  HOLIDAY_LABEL,
  SEASON_LABEL,
  GENRE_BLURB,
  GENRE_LABEL,
  MODEL_BLURB,
  MODEL_LABEL,
  SIZE_LABEL,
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
  | 'studio'
  | 'liveGames'
  | 'liveOps'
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
const SG = B.studio;
const MK = SG.marketing;
const hh = (hour: number) => `${String(hour).padStart(2, '0')}:00`;

/** "learned, usable from Era 3 Data Hall" / "from the start": when an item becomes usable (DESIGN §25.2). */
function techWhen(id: TechId): string {
  const def = BALANCE.tech[id];
  if (def.exp === 'kit') return def.era === 1 ? 'from the start' : `comes with ${tierName(def.era)}`;
  return `learned, usable from ${tierName(def.era)}`;
}

/** "Peak players 1,500 · releases 3" for an era's goals (DESIGN §25.1). */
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
        { p: `You run a game studio that hosts its own games, starting in a garage. Your servers do everything: they **build** your games, then **run** them for your players. Link racks into clusters, keep them powered and cool, ship games, and keep your fans happy with DLC and updates.` },
        { p: `The long goal is **${$(B.economy.winLifetime)} in lifetime earnings**. Along the way your company moves through six eras, from a basement to a company that runs itself, each with its own problem and its own new tools. From ${tierName(B.rebirth.minTier)} you can sell the company and start again stronger.` },
        { h: 'The core loop' },
        { list: ['Build racks and servers, and link racks into clusters with cables (`K`).', 'Start a game in the **Studio** and put a cluster on it: its compute builds the game.', 'Release it: it goes live on the servers that built it, and players pay you every hour.', 'Keep enough compute for your players, keep the power under capacity and the racks cool.', 'Ship DLC, updates and sequels to keep players and fans coming back.', 'While your first game is in the works, **side gigs** pay the bills.'] },
        { tip: `Lost? Press \`F1\` or \`B\` any time to open Help. **Replay tutorial** in the Start menu runs the first-run tutorial again.` },
      ],
    },
    {
      id: 'time',
      group: 'Basics',
      title: 'Time and speed',
      icon: 'stopwatch',
      blocks: [
        { p: `The game runs in **hours** (ticks). A day is ${B.time.ticksPerDay} hours. At 1× an hour lasts one second; 2× and 4× run faster.` },
        { list: ['`Space` pauses or resumes.', '`1` `2` `3` set 1×, 2× and 4×.', 'You can build, buy and plan while paused.', 'Menus, Help and the dialogs over the desktop pause the game.'] },
      ],
    },
    {
      id: 'building',
      group: 'Basics',
      title: 'Building and the room',
      icon: 'brick',
      blocks: [
        { p: `Pick something in the Server Room's **toolbar** (or press its hotkey), then click a floor tile. **Shift**+click places several; right-click or \`Esc\` puts the tool away. Click anything in the room to see it in the **Selected** column beside the room.` },
        { table: { head: ['Build', 'Key', 'Price', 'What it does'], rows: (Object.keys(BUILD_DEFS) as (keyof typeof BUILD_DEFS)[]).map((k) => [BUILD_DEFS[k].label, BUILD_HOTKEYS[k], $(E[k].cost), BUILD_DEFS[k].blurb]) } },
        { p: `Selling refunds ${pct(B.sellRefund)} of the current price. A rack with servers asks twice before selling.` },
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
        { p: `In the Basement, servers are second-hand **${SERVER_LABEL.tower}s** standing on a **${BUILD_DEFS.shelf.label}** (${E.shelf.slots} each). From the Garage, **${SERVER_LABEL.basic}s** go in racks (${E.rack.slots} slots to start). Towers fit only shelves; rack servers fit only racks. Select a shelf or rack and use **+ Tower**, **+ Rack server**, **+ Pro** or **+ Blade**, or **Fill** to fill every empty slot at once.` },
        { p: `Towers are cheap, run hot for the work they do, and wear out ${B.wear.serverMult.tower ?? 1}× faster than rack servers. Moving to racks is the Garage's big upgrade.` },
        {
          table: {
            head: ['Server', 'Price', 'Compute', 'Power', 'Heat', 'Opens'],
            rows: (['tower', 'basic', 'pro', 'blade'] as const).map((k) => [SERVER_LABEL[k], $(S[k].cost), String(S[k].compute), `${n(S[k].watts)}W`, String(S[k].heat), techWhen(k)]),
          },
        },
        { h: 'Bigger racks' },
        { p: `Racks grow to ${B.racks.sizes.map((s) => `${s.slots} slots (${tierName(s.tier)}, ${$(s.cost)})`).join(' and ')}. More servers on one tile means more heat on that tile, and growing costs more per slot than a new rack, so it's best when floor space runs out.` },
        { p: `Every server in a rack shares the rack's **build** (Server builds) and its cluster's **role**: contracts, building a game, or hosting one (Clusters and cables).` },
      ],
    },

    {
      id: 'network',
      group: 'Basics',
      title: 'Clusters and cables',
      icon: 'plug',
      blocks: [
        { p: `Racks work alone until you **link** them. Press \`K\` (**Cable** in the toolbar), click a rack or a **${BUILD_DEFS.netSwitch.label}**, then another: a cable runs under the floor between them. Keep clicking to lay a chain. Linked racks form a **cluster** that pools its compute, so one big game can run on many racks.` },
        { list: [`A cable costs ${$(NW.cable.base)} + ${$(NW.cable.perTile)} per tile and reaches ${NW.cable.maxTiles} tiles.`, `A rack has ${NW.ports.rack} ports, so racks alone make chains. A **${BUILD_DEFS.netSwitch.label}** (\`${BUILD_HOTKEYS.netSwitch}\`) has ${NW.ports.netSwitch}: link racks to it in a star.`, `Every hop past ${NW.freeHops} across the cluster costs ${pct(NW.perHop)} of its compute (up to ${pct(NW.maxOverhead)}). A long chain loses compute; a switch in the middle keeps it tight.`, 'Select a rack or switch to see its cluster in the Selected column, and cut a cable with its **Cut** button.'] },
        { tip: 'Each cluster gets its own colour, shown on its cables. Data pulses run along cables while its servers are online.' },
      ],
    },

// ---- Studio ----
    {
      id: 'studio',
      group: 'Studio',
      title: 'Making games',
      icon: 'gamepad',
      blocks: [
        { h: 'Your first game' },
        { p: `Every company starts with **an MMO** you have been coding for years, already ${pct(SG.firstGame.startWork)} done. Put a shelf of towers on it to finish it, then release it. Its players are the load on your servers: every player needs a little compute every hour, so a bigger crowd needs more machines.` },
        { p: `Until the ${T[SG.secondGameEra - 1]?.name ?? ''} your studio makes **one game at a time**. Keep the MMO alive: **updates** win back reviews, and MMO **expansions** open new lands, each adding ${pct(SG.genres.mmo.dlcAudience)} to its audience for good. MMO players are loyal: an MMO fades ${Math.round(1 / SG.genres.mmo.fade)}× slower than other games. Early on, players also forgive lag: in the Basement a laggy hour costs only ${pct(T[0]?.lagHit ?? 1)} of the usual rating.` },
        { h: 'More games' },
        { p: 'Your studio makes games and runs them on your own servers. Open the **Studio**, press **New game**, pick a genre, a size, a business model and the cluster to build it on, and press **Start**: you pay the budget up front.' },
        { table: { head: ['Genre', 'Opens', 'Compute per player', 'Note'], rows: GENRE_IDS.map((g) => [GENRE_LABEL[g], tierName(SG.genres[g].tier), String(SG.genres[g].computePerPlayer), GENRE_BLURB[g]]) } },
        { table: { head: ['Size', 'Opens', 'Work', 'Budget', 'Players (about)'], rows: SIZE_IDS.map((z) => [SIZE_LABEL[z], tierName(SG.sizes[z].tier), `${n(SG.sizes[z].work)} compute-hours`, $(SG.sizes[z].cost), n(SG.sizes[z].audience)]) } },
        { list: MODEL_IDS.map((mo) => `**${MODEL_LABEL[mo]}**: ${MODEL_BLURB[mo]}.`) },
        { h: 'Building it' },
        { p: `Put a cluster on the project: the project in the Studio lists free clusters, or select a rack and pick **Develop** in its cluster, in the Selected column. Every compute-hour its servers run is a compute-hour of work, so a bigger cluster builds faster: link more racks with cables (\`K\`). At 100% it's ready; keep going to polish it (up to ${pct(SG.quality.polishMax)}), or release early from ${pct(SG.quality.rushFrom)} at a quality cost.` },
        { p: `Quality (0–100) is decided at release: a base of ${SG.quality.base}, +${SG.quality.xpPerRelease} for each earlier game in the genre (up to +${SG.quality.xpMax}), +${SG.quality.trendBonus} if the genre is **trending** (it changes every ${SG.trendDays} days), up to +${(SG.quality.polishMax - 1) * SG.quality.polishPerWork} for polish, minus a rush penalty, plus or minus a review roll of ${SG.quality.roll}.` },
        { tip: 'The servers that built a game become its game servers when you release it.' },
        { h: 'Marketing and hype' },
        { p: `While a new game is in development you can market it from the Studio. Each campaign runs once per game and costs a share of its budget: ${CAMPAIGN_IDS.map((c) => `**${CAMPAIGN_LABEL[c]}** (${tierName(MK.campaigns[c].tier)}, ${pct(MK.campaigns[c].costFrac)}, +${MK.campaigns[c].hype} hype)`).join(', ')}. Gains shrink as hype nears 100.` },
        { list: [`**Hype fades** while the game is in development (about ${pct(MK.decay * B.time.ticksPerDay)} a day), so market close to release.`, `Hype makes the **launch crowd** bigger: ×${hypeBoost(100).toFixed(1)} at 100 hype. Have the servers for it.`, `Hype raises what players **expect**: ${MK.expectBase} quality + ${MK.expectPerHype} per hype point. Fall short and reviews call the game **overhyped**: its launch rating drops, more the louder the hype was.`, `Deliver with at least ${MK.fansFrom} hype and the game **lives up to the hype**: +${MK.fansPerHype} fans per hype point.`, `A sequel starts with ${MK.sequelHype} hype: the original's fans are waiting.`] },
      ],
    },
    {
      id: 'liveGames',
      group: 'Studio',
      title: 'Running live games',
      icon: 'people',
      blocks: [
        { p: `A released game is **live**. Day one brings a launch rush (each genre's spike, bigger with fans and for sequels), then players settle toward the game's audience: its size and genre, its rating, how fresh it is, your fans, and any trend or viral moment.` },
        { list: [`Every player needs compute, and evenings are busier (×${SG.live.eveningMult} from ${SG.live.eveningFrom}:00) than nights (×${SG.live.nightMult}). Its host cluster has to keep up.`, `Short of compute, players **lag**: they leave and the rating falls. With no host cluster the game is **offline**.`, 'Shooters and Battle Royale feel network hops twice as much: keep their clusters tight with a Network Switch.', 'DDoS attacks hit live games too.', `Revenue: Premium sells a copy to each new player, then a little per hour; Free-to-play earns more per hour.`] },
        { h: 'Keeping the fan base alive' },
        { p: `Games fade: freshness drops every hour toward ${pct(SG.live.freshFloor)}, and players drift away with it. Ship content to bring them back:` },
        { list: [`**DLC** (${pct(SG.dlc.workFrac)} of the game's work and budget): freshness back to ${pct(SG.dlc.freshness)}, +${SG.dlc.sentiment} rating, and ${pct(SG.dlc.attach)} of players buy it. Each further DLC for the same game sells ${pct(1 - SG.dlc.fatigue)} less and refreshes less: in time, a sequel is the better bet.`, `**Update** (free, ${pct(SG.update.workFrac)} of the work): +${SG.update.sentiment} rating now, +${SG.update.quality} quality for good, and a little freshness. Patching a rushed game is worth it.`, `**Sequel**: a new game in the same genre with +${SG.quality.sequelBonus} quality and a ×${SG.sequel.launchMult} launch.`, '**Retire** a game to free its servers; it stays in your history.'] },
        { p: `**Fans** (in Statistics and the Studio) grow while people play your well-rated games and shrink when they play bad ones; they also fade slowly. Fans raise every game's audience (up to ×${1 + SG.fans.boostMax}) and every launch. A studio that stops releasing loses them.` },
        { p: `A well-liked game (${SG.viral.minSentiment}+ rating) can **go viral**: ×${SG.viral.mult} players for a while. Have spare servers ready. Each day a game rated ${SG.rep.goodAt}+ earns reputation; one at ${SG.rep.badAt} or less costs some.` },
        { tip: 'Holidays, live events and rival studios have their own chapter: Holidays, events and rivals.' },
      ],
    },
    {
      id: 'liveOps',
      group: 'Studio',
      title: 'Holidays, events and rivals',
      icon: 'party',
      blocks: [
        { h: 'Holidays and live events' },
        { p: `A year has four seasons of ${B.calendar.seasonDays} days. Twice a year a holiday brings crowds: ${HOLIDAY_IDS.map((h) => `**${HOLIDAY_LABEL[h]}** (${SEASON_LABEL[B.calendar.holidays[h].season as Season]}, ${B.calendar.holidays[h].days} days)`).join(' and ')}. During a holiday every live game draws ×${SG.holiday.mult} players; a warning comes ${B.calendar.warnDays} days ahead so you can add servers.` },
        { p: `From ${tierName(SG.event.tier)} you can run a **live event** on a game (from the Studio's **Live** tab). It costs ${pct(SG.event.costFrac)} of the game's budget and needs no development. For ${SG.event.days} days:` },
        { list: [`×${SG.event.mult} players (have the servers for them);`, `players spend ×${SG.event.payMult};`, 'freshness holds;', `fans grow ×${SG.event.fanMult} on a well-rated game.`, `The next event can start ${SG.event.cooldownDays} days after the last one started. An event during a holiday stacks with it. Each genre has its own: ${GENRE_IDS.map((g) => EVENT_NAME[g]).join(', ')}.`] },
        { h: 'Rivals and the Game Awards' },
        { p: `From ${tierName(SG.rivals.fromTier)}, rival studios (${NAMES.RIVAL_STUDIOS.join(', ')}) release games too. The Studio's **Market** tab lists them: each is announced ${SG.rivals.announceDays} days ahead, then is **hot** for ${SG.rivals.hotDays} days. While it's hot, your games in its genre, and your launches in it, get fewer players: up to −${pct(SG.rivals.steal)} for a perfect game. Time your releases around them, or pick another genre.` },
        { p: `From then on, at the end of each year (${4 * B.calendar.seasonDays} days) the **Game Awards** compare your best new game of the year with the rivals' best, by quality.` },
        { list: [`**Game of the Year**: +${pct(SG.awards.fansShare)} fans and ${n(SG.awards.fansFlat)} more, +${SG.awards.rep} reputation and a prize of ${$(SG.awards.prizePerTier)} × your tier.`, `Within ${SG.awards.nomineeGap} points of the winner: **nominated**, +${pct(SG.awards.nomineeFansShare)} fans and ${n(SG.awards.nomineeFansFlat)} more.`, 'No new game that year: no entry. Polish, trends, experience and sequels are how you win.'] },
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
        { p: `Every server and most machines draw watts. The **Power** bar in Statistics shows draw / capacity. Each era's building has its own feed: ${B.progression.eras.map((e) => `${e.name} ${n(e.mainsW)}W`).join(', ')}.` },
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
        { p: `From ${tierName(EN.tariffFromTier)} your power company bills by the hour. Hover the **Power** bar in Statistics to see the price right now.` },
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
        { p: `A repair costs ${pct(B.repair.costFrac)} of the server's price and takes ${B.repair.ticks} hours. Select the rack and press **Repair**, or press the **Repair** fix beside the alert in Statistics to repair them all. On-call Techs make repairs cheaper and faster; the Maintenance Crew skill repairs for you.` },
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
        { p: `Running servers slowly wear out (the health of each server, in the Selected column). On a cool rack a server is worn after about ${n(Math.round(B.wear.failFrom / B.wear.perTick))} hours; above ${B.heat.warn}°C it's ${B.wear.hotMult}× faster, above ${B.heat.crit}°C ${B.wear.critMult}×, and racks building a game wear ×${B.wear.roleMult.dev ?? 1}.` },
        { p: `From ${pct(1 - B.wear.failFrom)} health (amber LEDs, a wrench tag on the rack) a worn server may fail, more often the more worn it is.` },
        { p: `Servicing a rack restores every working server to full health at once, with no downtime. It costs ${pct(B.wear.serviceFrac)} of a server's price × its wear: servicing at the worn line costs less than a repair. A repair also restores full health.` },
        { h: 'Tune-ups' },
        { p: `Do the servicing yourself and it is a **tune-up**: the same price, and the rack gets more compute for ${B.tune.ticks} hours. **Quick tune** in the Selected column (and the fix beside the worn alert in Statistics, for every worn rack) gives +${pct(B.tune.base)}. The **Tune-up** program does better: pick a rack, press Start, and its block map is swept for ${Math.round(B.tune.sweepMs / MS_PER_SECOND)} seconds of real time, whatever the game speed. Bad sectors turn up red ahead of the head: click one before the head reaches it to save it. Every one saved adds to the bonus, up to +${pct(B.tune.base + B.tune.extra)} when you save them all.` },
        { p: "The Maintenance Crew and the Self-healing autopilot service with no bonus: doing it yourself is a little better than automation." },
      ],
    },

    // ---- Business ----
    {
      id: 'contracts',
      group: 'Business',
      title: 'Contracts',
      icon: 'page',
      blocks: [
        { figure: 'contract' },
        { p: "Contracts are side income: other companies rent compute from any rack that isn't building or hosting one of your games. They pay the bills while your first game is in development." },
        { p: `The **Side gigs** program (**Clients** from the Data Hall) lists offers. Each needs some compute for a number of hours and pays by the hour, plus a **completion bonus** of ${C.completeBonusTicks} hours' pay. New offers arrive every ${C.refreshEvery} hours. You can run as many contracts as your tier's **slots** allow.` },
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
      icon: 'briefcase',
      tier: 2,
      blocks: [
        { p: `From ${tierName(2)}, offers come from different kinds of clients (each offer names its client):` },
        { table: { head: ['Client', 'Opens', 'Pay', 'Rule'], rows: (Object.keys(B.clientTypes) as ClientType[]).map((k) => [CLIENT_LABEL[k], tierName(B.clientTypes[k].tier), `×${B.clientTypes[k].rate}`, CLIENT_RULE[k]]) } },
        { p: 'Research Batch clients are served after everyone else and never lose patience, so they soak up spare compute.' },
      ],
    },
    {
      id: 'reputation',
      group: 'Business',
      title: 'Reputation',
      icon: 'star',
      blocks: [
        { p: `Reputation (0–${C.repMax}) makes offers bigger and is a goal for later eras. You start at ${B.start.reputation}.` },
        { list: [`+${C.repCompleted} for each finished contract.`, `+${C.repDailyUptime} for each day every contract was fully served.`, `+${B.ddos.repRepelled} for each DDoS attack fully blocked.`, `+${SG.rep.good} a day for each live game rated ${SG.rep.goodAt} or more; −${SG.rep.bad} for each rated ${SG.rep.badAt} or less.`, `−${C.repCancelled} when a client cancels.`] },
      ],
    },
    {
      id: 'money',
      group: 'Business',
      title: 'Money and bankruptcy',
      icon: 'cash',
      blocks: [
        { p: `**Cash** (in Statistics) is what you can spend; **Income** under it is your net income per hour. **Lifetime earnings** count everything your servers earned (not loans or sales) and drive tiers, Founder Points and the ${$(B.economy.winLifetime)} goal.` },
        { p: `Buying never takes you below $0, but power bills, fines and penalties can. **${B.economy.bankruptTicks} hours in a row below $0 is bankruptcy**: the company ends, but your skills and unspent ◆ are kept.` },
        { tip: 'A red alert in Statistics counts down while you are below $0. Sell spare machines or cancel a contract you can\'t serve.' },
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
        { p: "Your company grows through six **eras**, from a basement to a company that runs itself. Each era has its own problem and its own new tools. To move on, meet the next era's goals (they come from what you do: players, releases, attacks weathered), then press its button under the next era's goals in Statistics (or on the Dashboard) and pay for the move. Everything you built comes with you." },
        { table: { head: ['Era', 'Goals', 'The move', 'Contract slots', 'Power feed', 'Room up to'], rows: T.map((t, i) => [tierName(i + 1), eraGoalText(t.goals as Partial<Record<GoalKind, number>>), i === 0 ? '—' : `${t.act}: ${$(t.moveCost)}`, String(t.slots), `${n(t.mainsW)}W`, `${t.roomMaxCols} cols`]) } },
        { p: '**Releases** count every game, expansion and update you ship. **Peak players** is the most players your games have had online at once.' },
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
        { table: { head: ['Tech', 'Queue', 'Research-hours alone'], rows: (['hardware', 'operations'] as const).flatMap((q) => QUEUE_ITEMS_HB[q].map((id) => [TECH_LABEL[id as TechId], QUEUE_LABEL[q], n(hoursOf(id))])) } },
        { h: 'Finance studies' },
        { p: 'Only research teaches these, each once per company, and they last for it.' },
        { table: { head: ['Study', 'Does', 'Research-hours'], rows: FINANCE_IDS.map((id) => [FINANCE_TEXT[id].label, FINANCE_TEXT[id].effect, n(hoursOf(id))]) } },
        { h: 'All-nighters' },
        { p: `**Pull an all-nighter** and everyone's research runs at ×${RS.boost.mult} for ${RS.boost.ticks} hours. Then the team needs ${RS.boost.rest} hours of sleep before the next one.` },
        { tip: 'Finance studies pay back more the bigger the company gets: Bookkeeping trims every power bill, Negotiation every contract. Later the autopilots are the big prize, and research is the only way to have them before the Global era has taught you them by hand.' },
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
          `Each **module** adds ${n(B.sites.computePerModule)} compute (${$(B.sites.moduleCost)}, then ×${B.sites.moduleGrowth} each). Point a site at a live game and its compute serves that game's players, untouched by a DDoS on HQ.`,
          `Every remote site widens **every game's audience** by ${pct(B.sites.reachPerSite)}: players far away finally get a good ping.`,
          `The **climate** sets the cooling overhead and the wear: ${LOCATION_IDS.map((l) => `${LOCATION_LABEL[l]} ×${sitePue(l).toFixed(2)}`).join(', ')}. A site's health falls over time and its capacity with it (down to ${pct(B.sites.healthFloor)}); **Service** sends a crew.`,
        ] },
        { p: 'The **Network** program shows every site at once.' },
        { h: 'Projects on the globe' },
        { p: "From the Network era the late game's big purchases are **projects** (Network › Projects): one at a time, each once per company, paid when work starts and built over days. Each multiplies **site reach**, what every remote site adds to every game's audience; Edge Caches widen every game's audience instead. Each card shows the reach and the players online without it and with it. In Autonomy, the company that runs itself, the last project is its legacy: the Dashboard lists them." },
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
        { p: `From the ${T[B.story.callFromEra - 1]?.name ?? ''}, **Founder's Calls** ask you to decide something only you can: every ${B.story.callGapMin}–${B.story.callGapMax} days a call appears on the **Dashboard** with two answers, each saying plainly what it does. If you don't answer within ${B.story.callDays} days, the default stands.` },
        { list: CORE_CALLS.map((c) => `**${CALL_TEXT[c.id]?.title ?? c.id}** (${T[c.era - 1]?.name ?? ''})`) },
      ],
    },
    {
      id: 'automation',
      group: 'Growing',
      title: 'Autopilots and the Course',
      icon: 'robot',
      tier: B.tech.autoOps.era,
      blocks: [
        { p: `In the Global era there is too much for one person to watch. The jobs you have done by hand many times become **autopilots**: learn one by doing its job, switch it on in the **Dashboard**, and the company does that job every hour, for ${$(B.automation.feePerTick)} an hour each. They keep a day of running costs in reserve and follow every rule you do.` },
        {
          table: {
            head: ['Autopilot', 'Learned from', 'What it does'],
            rows: [
              [TECH_LABEL.autoOps, techHint('autoOps'), 'Repairs failed servers, services worn racks and worn sites'],
              [TECH_LABEL.autoScale, techHint('autoScale'), 'Points every site at the game most short of servers'],
              [TECH_LABEL.autoStudio, techHint('autoStudio'), 'Ships expansions and updates for fading games, on a free cluster'],
              [TECH_LABEL.autoLiveOps, techHint('autoLiveOps'), 'Runs live events on healthy games and teases launches'],
            ],
          },
        },
        { h: 'Autonomy' },
        { p: `With three autopilots on, **hand over the keys**: every learned autopilot runs for good, and the company needs you for one thing, to decide what it is for. Pick its **Course** on the **Dashboard** (you can change it every ${B.course.cooldownDays} days):` },
        {
          list: [
            `**Grow**: audiences ×${B.course.grow.audience}, power ×${B.course.grow.electricity}; sites add modules by themselves.`,
            `**Craft**: quality +${B.course.craft.quality} at release, development ×${B.course.craft.dev}.`,
            `**Community**: fans grow ×${B.course.community.fans}, ratings recover ×${B.course.community.recover}, players spend ×${B.course.community.pay}.`,
            `**Harvest**: players spend ×${B.course.harvest.pay}, games fade ×${B.course.harvest.fade}, fans drift away ×${B.course.harvest.fanDecay}.`,
          ],
        },
        { p: "Founder's Calls keep coming. In Autonomy, they are most of what you do." },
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
        { p: "Each rack has a **build**: the CPU, memory, accelerator and power supply every server in it uses (the **Parts** tab of the Selected column when you select a rack). Parts cost a share of each server's price, and change compute (per role: contracts, building a game, or hosting one), power and heat. Refitting a rack pays for the new parts, refunds half the old ones, and reboots it." },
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
        { p: `From ${tierName(B.ddos.fromTier)}, attackers flood your public services: contract racks and the clusters running your games. Threat intel warns you ${B.ddos.warnTicks} hours ahead: an alert in Statistics shows its size. An attack lasts ${B.ddos.durationMin}–${B.ddos.durationMax} hours. The first one is a half-strength probe.` },
        { list: [`**Firewall** (\`X\`): blocks ${B.ddos.firewallAbsorb} attack units.`, `**Traffic Filtering** upgrade: −${pct(U.filtering.perLevel)} attack strength per level.`, '**Hardened Network** skill: weaker attacks for every company.'] },
        { p: `Whatever gets through slows your public compute in proportion: games lag and lose players. Block a whole attack for +${B.ddos.repRepelled} reputation.` },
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
        { p: `From ${tierName(B.rebirth.minTier)} you can **sell the company** (**Step away** on the Dashboard). You earn **Founder Points ◆** = the square root of (lifetime earnings ÷ ${n(B.rebirth.pointsDivisor)}), rounded down: ${[100_000, 250_000, 1_000_000].map((x) => `${$(x)} → ◆ ${Math.floor(Math.sqrt(x / B.rebirth.pointsDivisor))}`).join(', ')}.` },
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
        { p: `The **Bank** program lends one loan at a time, the largest your tier allows: ${B.bank.loans.map((l) => `${$(l.amount)} from ${tierName(l.tier)}`).join(', ')}.` },
        { p: `You owe ${pct(B.bank.fee)} more than you borrowed. The bank takes ${pct(B.bank.repayShare)} of everything you earn until it's paid, so a loan alone can't bankrupt you. **Repay now** pays off the rest at any time.` },
        { tip: 'A loan early on gets your first racks running sooner. It is optional: the fee is the price.' },
      ],
    },

    // ---- Interface ----
    {
      id: 'controls',
      group: 'Interface',
      title: 'The desktop and controls',
      icon: 'keyboard',
      blocks: [
        { h: 'The desktop' },
        {
          list: [
            '**The taskbar** (bottom): the **Start** menu (save, load, Help, Settings, a new company, the tutorial again), one button per program, and the tray with the speed and the clock.',
            '**The programs**: the Dashboard, the Server Room, the Studio, Side gigs (Clients), Research, Upgrades, the Bank, Reports and, later, the Network. One fills the main window; its taskbar button switches to it, and the caption buttons minimise and maximise it.',
            '**Statistics** (top right): your money, the company, the machines, the studio, and the next era\'s goals with the button that moves you on. Problems that need you show at its top, each with its fix.',
            '**The HQ window** (bottom right): the **Log** of what happened (it keeps it), and a small view of the room. People talk in the Log too: your players, clients, researchers and sites (the **People** box hides them).',
            '**The Server Room**: its toolbar holds everything you can build, the cable tool, room expansion and the heat and power views; the last button is your next breakthrough (point at it to see how to learn it). Click anything in the room to see it in the **Selected** column; ✕ or `Esc` lets go.',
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
        { p: '**Reports**: income by source, power draw and capacity, the hottest tile over the last days, and **PUE** (total power ÷ server power; closer to 1 means less spent on cooling).' },
        { p: '**Records** (in Reports): the fastest $1M, the best game, peak players, fans, releases, companies founded and more. The **Timeline** notes firsts and era moves as they happen; like the charts it starts fresh when a save is opened.' },
        { p: '**Achievements** (in Reports) are kept across every company on your profile.' },
        { p: '**Sound**: a room hum that follows your power load, fans, and effects for payouts, alarms and attacks. `M` or the speaker in the tray mutes.' },
        { p: '**Saving** is automatic. The Start menu saves a copy, loads, starts a new company (skills kept) and replays the tutorial; the main menu can delete the save.' },
      ],
    },
  ];
}

export const HANDBOOK: readonly Chapter[] = build();

export const HANDBOOK_GROUPS: readonly string[] = [...new Set(HANDBOOK.map((c) => c.group))];

export function chapterById(id: string): Chapter | undefined {
  return HANDBOOK.find((c) => c.id === id);
}
