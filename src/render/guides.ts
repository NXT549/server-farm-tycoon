// Feature guides (DESIGN §21.2, decision GD1): what each guide says and points at. When a guide
// shows is decided by the pure triggers in src/tutorial.ts; the overlay is render/tutorial.ts.
// Every number comes from BALANCE; each guide's Handbook chapter is GUIDE_CHAPTER in tutorial.ts.
import { BALANCE } from '../balance';
import { BUILD_DEFS, JOB_LABEL } from '../entities';
import { formatMoney } from '../format';
import { tierDef } from '../sim/modifiers';
import type { EventKind, Job, Tier } from '../state';
import type { GuideId } from '../tutorial';
import { el, first, rackRect, selectRack, tileRect, type CoachStep } from './coach';

export interface GuideDef {
  steps: CoachStep[];
}

const B = BALANCE;
const $ = (x: number) => formatMoney(x, Number.isInteger(x) || x >= 10 ? 0 : 2);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const build = (kind: keyof typeof BUILD_DEFS) => () => el(`[data-act="build"][data-kind="${kind}"]`);
const tab = (t: string) => () => el(`[data-act="tab"][data-tab="${t}"]`);
const kbd = (k: string) => `<kbd>${k}</kbd>`;

const EVENT_TEXT: Record<EventKind, string> = {
  heatwave: `<b>Heatwave:</b> server heat ×${B.events.heatwave.mult} for ${B.events.heatwave.ticks} hours. Watch your hottest racks.`,
  flicker: '<b>Power flicker:</b> every server tripped and is restarting. A <b>UPS</b> stops this from happening.',
  spike: `<b>Traffic spike:</b> a contract needs ×${B.events.spike.mult} compute for ${B.events.spike.ticks} hours. Spare compute covers it.`,
};

/** A one-step guide for a rack job, pointing at the first rack doing it. */
function jobGuide(job: Job, body: string): GuideDef {
  return {
    steps: [{ title: JOB_LABEL[job], body: () => body, target: (game) => rackRect(game, (e) => e.job === job), hand: true }],
  };
}

export const GUIDES: Record<GuideId, GuideDef> = {
  ddos: {
    steps: [
      {
        title: 'DDoS attack incoming!',
        body: () => `Attackers will flood your public services (contracts, Own Hosting, HFT Trading) in a few hours. The 🛡 chip shows the attack's size against your defence.`,
        target: () => el('#topbar .ddos-chip'),
        hand: true,
      },
      {
        title: 'Build defences',
        body: () => `A <b>Firewall</b> (${kbd('X')}) blocks ${B.ddos.firewallAbsorb} units; buy its licence in the Progress tab first. <b>DDoS Shield</b> racks block ${B.ddos.shieldPerCompute} per compute, and Traffic Filtering weakens attacks. Whatever gets through slows your public compute.`,
        target: build('firewall'),
        hand: true,
      },
    ],
  },
  failure: {
    steps: [
      {
        title: 'A server failed',
        body: () => `Servers fail above ${B.heat.crit}°C, or when they're worn out. A failed server earns nothing until it's repaired.`,
        target: (game) => rackRect(game, (e) => (e.slots ?? []).some((x) => x?.status === 'failed')),
        hand: true,
      },
      {
        title: 'Repair it',
        body: () => `A repair costs ${pct(B.repair.costFrac)} of the server's price and takes ${B.repair.ticks} hours. <b>🔧</b> in the top bar repairs every failed server; or select the rack and press Repair.`,
        target: () => el('[data-act="repair-all"]'),
        hand: true,
      },
    ],
  },
  heat: {
    steps: [
      {
        title: 'This rack is running hot',
        body: () => `It's over ${B.heat.warn}°C: servers here wear out ${B.wear.hotMult}× faster, and above ${B.heat.crit}°C they start to fail. Press ${kbd('H')} for the heat map.`,
        target: (game) => rackRect(game, () => true, true),
        hand: true,
      },
      {
        title: 'Cool it down',
        body: () => `Place a <b>Fan Wall</b> (${kbd('F')}) right next to it: it cools every tile within ${B.entities.fanWall.radius}. CRACs and Chillers cool wider areas later on.`,
        target: build('fanWall'),
        hand: true,
      },
    ],
  },
  power: {
    steps: [
      {
        title: 'Power is running out',
        body: () => `You're using most of your power capacity. Go over it and the newest servers trip offline until there's room again.`,
        target: () => el('#topbar .power-stat'),
        hand: true,
      },
      {
        title: 'Add capacity',
        body: () => `A <b>PDU</b> (${kbd('E')}) adds ${B.entities.pdu.capacityW.toLocaleString('en-US')}W for ${$(B.entities.pdu.cost)}. Later, a Substation adds ${B.entities.substation.capacityW.toLocaleString('en-US')}W.`,
        target: build('pdu'),
        hand: true,
      },
    ],
  },
  wear: {
    steps: [
      {
        title: 'Servers are wearing out',
        body: () => `Amber LEDs and the wrench tag mean worn servers that may fail. <b>🧰 Service</b> restores them instantly, with no downtime, and costs less than a repair. Running cool slows wear.`,
        target: () => first(() => el('[data-act="service-all"]'), () => null),
        hand: true,
      },
    ],
  },
  events: {
    steps: [
      {
        title: 'Something happened',
        body: (s) => `${s.events.active.map((e) => EVENT_TEXT[e.kind]).join('<br>') || 'Random events start after a few days: heatwaves, power flickers and traffic spikes.'} The event log in the Stats tab lists them all.`,
        target: () => el('#topbar .event-chip'),
      },
    ],
  },
  tierUp: {
    steps: [
      {
        title: 'Your company moved up a tier!',
        body: (s) => `Welcome to <b>Tier ${s.tier}: ${tierDef(s.tier as Tier).name}</b>. Each tier brings more contract slots, a bigger room limit and new things to unlock.`,
        target: () => el('#topbar .tier-chip'),
        hand: true,
      },
      {
        title: 'Licences and goals',
        body: () => `New kit (UPS, Firewall, Pro Server…) is unlocked by buying its <b>licence</b> once, here in the Progress tab, which also shows the next tier's goals.`,
        target: () => first(() => el('#panel [data-act="buy-licence"]'), tab('progress')),
        scrollTo: '#panel [data-act="buy-licence"]',
        enter: (game) => {
          game.ui.tab = 'progress';
        },
      },
    ],
  },
  studio: {
    steps: [
      {
        title: 'Make your first game',
        body: () => `Your servers can do more than rent out compute. In the <b>🎮 Studio</b> tab, start a small game, then put a cluster on it: its servers build it. Released, it runs on those same servers and players pay you every hour.`,
        target: tab('studio'),
        hand: true,
      },
      {
        title: 'Link your racks',
        body: () => `Press ${kbd('K')} (🔌 Cable), click a rack, then another: linked racks become one <b>cluster</b> that pools its compute. Bigger clusters build games faster and host more players.`,
        target: () => el('[data-act="cable-tool"]'),
        hand: true,
      },
    ],
  },
  energy: {
    steps: [
      {
        title: 'Power now costs more at peak',
        body: () => `From now on your electricity price follows the clock: <b>×${B.energy.nightMult}</b> at night (until ${B.energy.nightUntil}:00), <b>×${B.energy.peakMult}</b> at the evening peak (${B.energy.peakFrom}:00–${B.energy.peakUntil}:00), ×1 the rest of the day. Over a day it evens out.`,
        target: () => el('#topbar .price-chip'),
        hand: true,
      },
      {
        title: 'Save with a Battery Bank',
        body: () => `A <b>${BUILD_DEFS.battery.label}</b> (${kbd(BUILD_DEFS.battery.hotkey)}) buys cheap power at night and runs your room from it at peak. Buy its licence in the Progress tab first. It only changes your bill: it never adds capacity.`,
        target: build('battery'),
        hand: true,
      },
    ],
  },
  battery: {
    steps: [
      {
        title: 'Your first Battery Bank',
        body: () => `It charges by itself at night, up to ${B.energy.battery.rateW.toLocaleString('en-US')}W from spare capacity, and powers the room at peak. Its bar glows green while charging and amber while it powers the room. Select it to see what it has saved.`,
        target: (game) => {
          const e = game.state.entities.find((x) => x.kind === 'battery');
          return e ? tileRect(game, e.x, e.y) : null;
        },
        hand: true,
      },
    ],
  },
  solar: {
    steps: [
      {
        title: 'Free power from the sun',
        body: () => `<b>Rooftop Solar</b> adds ${B.upgrades.solar.perLevel.toLocaleString('en-US')}W at noon per level, from ${B.energy.sunrise}:00 to ${B.energy.sunset}:00. It powers your room first and charges your batteries with what's left. Sunny places get more: the Desert ×${B.locations.desert.solarMult}, Nordic ×${B.locations.nordic.solarMult}.`,
        target: () => first(() => el('#panel [data-act="buy-upgrade"][data-id="solar"]'), tab('upgrades')),
        scrollTo: '#panel [data-act="buy-upgrade"][data-id="solar"]',
        hand: true,
        enter: (game) => {
          game.ui.tab = 'upgrades';
        },
      },
    ],
  },
  upgrades: {
    steps: [
      {
        title: 'You can afford an upgrade',
        body: () => 'Upgrades make everything you already own better: less power, more cooling, more compute, cheaper electricity. Each level costs more than the last.',
        target: () => first(() => el('#panel [data-act="buy-upgrade"]:not(.disabled)'), tab('upgrades')),
        scrollTo: '#panel [data-act="buy-upgrade"]:not(.disabled)',
        hand: true,
        enter: (game) => {
          game.ui.tab = 'upgrades';
        },
      },
    ],
  },
  bank: {
    steps: [
      {
        title: 'Need cash faster?',
        body: () => `The <b>🏦 Bank</b> lends ${$(B.bank.loans[0]?.amount ?? 0)} now (more at higher tiers). You pay back ${pct(B.bank.fee)} more, taken as ${pct(B.bank.repayShare)} of your earnings, so a loan can't bankrupt you on its own. Entirely optional.`,
        target: () => first(() => el('#panel [data-act="take-loan"]'), tab('upgrades')),
        scrollTo: '#panel [data-act="take-loan"]',
        hand: true,
        enter: (game) => {
          game.ui.tab = 'upgrades';
        },
      },
    ],
  },
  clients: {
    steps: [
      {
        title: 'New kinds of clients',
        body: () => '<b>Streaming</b> wants more in the evenings, <b>Research Batch</b> is flexible and never gets upset, <b>Fintech</b> pays best but is strict and needs a UPS. Check the badge before you accept.',
        target: () => first(() => el('#panel .client-badge:not(.client-web)'), tab('contracts')),
        scrollTo: '#panel .client-badge:not(.client-web)',
        enter: (game) => {
          game.ui.tab = 'contracts';
        },
      },
    ],
  },
  jobs: {
    steps: [
      {
        title: 'Racks can do other jobs',
        body: () => 'Instead of serving contracts, a rack can mine crypto or shield you from DDoS attacks; more jobs open at Tier 3 and up. Each earns in its own way. Switching reboots the rack.',
        target: (game) => first(() => el('#panel [data-act="set-job"]'), () => rackRect(game)),
        scrollTo: '#panel [data-act="set-job"]',
        enter: (game) => selectRack(game),
      },
      {
        title: 'Bigger racks',
        body: () => `Short on floor? Grow a rack to ${B.racks.sizes[0]?.slots ?? 8} slots (${B.racks.sizes[1]?.slots ?? 12} from Tier ${B.racks.sizes[1]?.tier ?? 4}). More servers on one tile means more heat there.`,
        target: () => el('#panel [data-act="expand-rack"]'),
        scrollTo: '#panel [data-act="expand-rack"]',
      },
    ],
  },
  builds: {
    steps: [
      {
        title: 'Server builds',
        body: () => 'Pick parts for every server in a rack: <b>High-Clock</b> CPUs for contracts, <b>ASIC</b> chips for mining, <b>Titanium</b> PSUs to save power and heat. Parts add to each server\'s price; refitting reboots the rack.',
        target: (game) => first(() => el('#panel [data-act="set-part"]'), () => rackRect(game)),
        scrollTo: '#panel [data-act="set-part"]',
        enter: (game) => selectRack(game),
      },
    ],
  },
  job_mining: jobGuide('mining', `This rack earns the coin price (about ${$(B.mining.base)} per compute per hour), which drifts, booms and crashes. Extra compute pays less and less; <b>ASIC</b> chips multiply it. Mining racks run hot.`),
  job_shield: jobGuide('shield', `A DDoS Shield rack earns nothing, but every compute soaks up ${B.ddos.shieldPerCompute} units of attack traffic.`),
  job_hosting: jobGuide('hosting', `Users join while you have ${B.hosting.computePerUser} compute for each of them, and pay ${$(B.hosting.payPerUser * 100)} per 100 users an hour. Run short and they leave. Reputation raises how many can join.`),
  job_botfarm: jobGuide('botfarm', `Top pay (${$(B.botfarm.payPerCompute)} per compute), but police suspicion builds. Each day there's a raid chance: a fine and −${B.botfarm.repLoss} reputation. Keep it small, or take the Insurance skill.`),
  job_science: jobGuide('science', 'A small grant plus reputation, with diminishing returns: handy when reputation is what holds your next tier back.'),
  job_training: jobGuide('training', `One big training run at a time, paid at the end. An outage rolls it back to the last checkpoint; <b>GPUs</b> speed it up a lot. It runs ${pct(B.jobs.training.heatMult - 1)} hotter.`),
  job_trading: jobGuide('trading', `Pay climbs to ×${B.trading.maxMult} after ${B.trading.streakFull} hours without an outage; any trip or DDoS leak resets it. Needs a UPS in the room.`),
  achievements: {
    steps: [
      {
        title: 'Achievement unlocked!',
        body: () => 'Achievements are kept across every company you run. See them all, and what\'s left, in the Progress tab.',
        target: () => first(() => el('#panel .achievements-card'), tab('progress')),
        scrollTo: '#panel .achievements-card',
        enter: (game) => {
          game.ui.tab = 'progress';
        },
      },
    ],
  },
  stats: {
    steps: [
      {
        title: 'Watch your numbers',
        body: () => 'The <b>Stats</b> tab charts income, power and heat over the last few days, plus <b>PUE</b>: how much extra power your cooling costs.',
        target: tab('stats'),
        hand: true,
      },
    ],
  },
  sell: {
    steps: [
      {
        title: 'You can sell the company',
        body: () => `From Tier ${B.rebirth.minTier}, selling earns <b>Founder Points ◆</b> for permanent skills, and you start again faster. No rush: more earnings mean more ◆.`,
        target: () => first(() => el('#panel [data-act="open-rebirth"]'), tab('progress')),
        scrollTo: '#panel [data-act="open-rebirth"]',
        hand: true,
        enter: (game) => {
          game.ui.tab = 'progress';
        },
      },
    ],
  },
  skillTree: {
    steps: [
      {
        title: 'The Founder Skill Tree',
        body: () => 'Spend ◆ on skills that last for every company you found. A skill needs the one above it. Unspent ◆ carry over.',
        target: () => el('#screen svg.tree'),
      },
      {
        title: 'Choose a location',
        body: () => 'Each place changes the air temperature, electricity price, contract pay and DDoS strength. Hometown is the safe choice.',
        target: () => el('#screen .location-picker'),
      },
      {
        title: 'Start again',
        body: () => 'Found your next company when you\'re ready.',
        target: () => el('#screen [data-act="found-company"]'),
        hand: true,
      },
    ],
  },
};
