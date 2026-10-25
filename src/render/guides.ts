// Feature guides (DESIGN §21.2, decision GD1): what each guide says and points at. When a guide
// shows is decided by the pure triggers in src/tutorial.ts; the overlay is render/tutorial.ts.
// Every number comes from BALANCE; each guide's Handbook chapter is GUIDE_CHAPTER in tutorial.ts.
import { BALANCE } from '../balance';
import { BUILD_DEFS } from '../entities';
import { formatMoney } from '../format';
import { tierDef } from '../sim/modifiers';
import type { EventKind, Tier } from '../state';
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

export const GUIDES: Record<GuideId, GuideDef> = {
  ddos: {
    steps: [
      {
        title: 'DDoS attack incoming!',
        body: () => `Attackers will flood your public services (contract racks and your live games) in a few hours. The 🛡 chip shows the attack's size against your defence.`,
        target: () => el('#topbar .ddos-chip'),
        hand: true,
      },
      {
        title: 'Build defences',
        body: () => `A <b>Firewall</b> (${kbd('X')}) blocks ${B.ddos.firewallAbsorb} units; buy its licence in the Progress tab first. Traffic Filtering weakens attacks. Whatever gets through makes your games lag.`,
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
  release: {
    steps: [
      {
        title: 'Your game is ready',
        body: () => `Press <b>🚀 Release</b> and it goes live on the servers that built it. Or keep it in development to polish it: up to +${(B.studio.quality.polishMax - 1) * B.studio.quality.polishPerWork} quality.`,
        target: () => first(() => el('#panel [data-act="release-project"]:not(.disabled)'), tab('studio')),
        scrollTo: '#panel [data-act="release-project"]:not(.disabled)',
        hand: true,
        enter: (game) => {
          game.ui.tab = 'studio';
        },
      },
    ],
  },
  lag: {
    steps: [
      {
        title: 'Your players are lagging',
        body: () => 'A game needs more compute than its cluster gives it: players leave and its rating drops. Add servers to its racks, or cable more racks into its cluster (' + kbd('K') + '). A Network Switch keeps a big cluster tight.',
        target: () => first(() => el('#panel .live-game .neg'), tab('studio')),
        scrollTo: '#panel .live-game .neg',
        enter: (game) => {
          game.ui.tab = 'studio';
        },
      },
    ],
  },
  fading: {
    steps: [
      {
        title: 'Keep the fans coming back',
        body: () => `Games fade as they age, and their players drift away. A <b>🎁 DLC</b> brings them back and sells to ${pct(B.studio.dlc.attach)} of them; a free <b>🛠 Update</b> lifts the rating. A studio that keeps releasing keeps its fans.`,
        target: () => first(() => el('#panel [data-act="start-content"]'), tab('studio')),
        scrollTo: '#panel [data-act="start-content"]',
        hand: true,
        enter: (game) => {
          game.ui.tab = 'studio';
        },
      },
    ],
  },
  hype: {
    steps: [
      {
        title: 'Build some hype',
        body: () => `Your game is getting close. A <b>📣 campaign</b> builds hype: a bigger launch crowd (have the servers for it), and fans if the game lives up to it. Hype fades while you wait, so market close to release, and don't promise more than the game delivers: players expect ${B.studio.marketing.expectBase} + ${B.studio.marketing.expectPerHype} per hype point of quality.`,
        target: () => first(() => el('#panel [data-act="market"]:not(.disabled)'), tab('studio')),
        scrollTo: '#panel [data-act="market"]',
        hand: true,
        enter: (game) => {
          game.ui.tab = 'studio';
        },
      },
    ],
  },
  holiday: {
    steps: [
      {
        title: 'Holiday crowds are coming',
        body: () => `Twice a year a holiday brings ×${B.studio.holiday.mult} players to every live game for ${B.calendar.holidays.summerSale.days} days. Add servers to your games' clusters now, or they'll lag right when the crowds arrive. The Studio tab shows the next holiday.`,
        target: () => first(() => el('#panel .studio-head'), tab('studio')),
        scrollTo: '#panel .studio-head',
        enter: (game) => {
          game.ui.tab = 'studio';
        },
      },
    ],
  },
  liveEvent: {
    steps: [
      {
        title: 'Run a live event',
        body: () => `A <b>🎉 live event</b> costs ${pct(B.studio.event.costFrac)} of a game's budget and needs no development. For ${B.studio.event.days} days: ×${B.studio.event.mult} players, ×${B.studio.event.payMult} spend, and its freshness holds. During a holiday the crowds stack.`,
        target: () => first(() => el('#panel [data-act="start-event"]'), tab('studio')),
        scrollTo: '#panel [data-act="start-event"]',
        hand: true,
        enter: (game) => {
          game.ui.tab = 'studio';
        },
      },
    ],
  },
  rival: {
    steps: [
      {
        title: 'A rival studio',
        body: () => `Rival studios release games too. The <b>📰 Market</b> card lists what's coming: while a rival game is hot (${B.studio.rivals.hotDays} days), your games in its genre get fewer players. Time your launches, or pick another genre.`,
        target: () => first(() => el('#panel .market'), tab('studio')),
        scrollTo: '#panel .market',
        enter: (game) => {
          game.ui.tab = 'studio';
        },
      },
    ],
  },
  awards: {
    steps: [
      {
        title: 'The Game Awards',
        body: () => `Every year ends with <b>Game of the Year</b>: your best new game of the year against the rivals' best. A win brings fans, reputation and a prize of ${$(B.studio.awards.prizePerTier)} × your tier. Polish, trends, experience and sequels win awards.`,
        target: () => first(() => el('#panel .market'), tab('studio')),
        scrollTo: '#panel .market',
        enter: (game) => {
          game.ui.tab = 'studio';
        },
      },
    ],
  },
  builds: {
    steps: [
      {
        title: 'Server builds',
        body: () => 'Pick parts for every server in a rack: <b>Many-Core</b> CPUs host more players, <b>GPUs</b> build games much faster, <b>Titanium</b> PSUs save power and heat. Parts add to each server\'s price; refitting reboots the rack.',
        target: (game) => first(() => el('#panel [data-act="set-part"]'), () => rackRect(game)),
        scrollTo: '#panel [data-act="set-part"]',
        enter: (game) => selectRack(game),
      },
    ],
  },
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
