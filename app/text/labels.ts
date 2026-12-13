// Names, blurbs and icons for everything the player can see (rebuild step 7.2, docs/ARCHITECTURE.md §2.4).
// Moved from src/entities.ts; the wording is the legacy wording. Numbers in a blurb come from BALANCE so the
// text cannot drift from the rules. Word lists for generated names stay in content/names.ts (they are sim data).
import {
  BALANCE, CLIENT_TYPES,
  type AccelId, type ClientType, type CpuId, type EntityKind,
  type HolidayId, type LocationId, type MemId, type PartSlot, type PerkId, type PsuId, type Season, type ServerKind,
  type Course, type FinanceId, type InfraId, type QueueId, type ScriptId, type StudyId, type TechId, type UpgradeId,
} from '../../content/index';
import { formatMoney, formatNumber } from './format';

const E = BALANCE.entities;
const WATTS_PER_KW = 1000; // unit conversion, not a tunable
const PERCENT = 100;

export interface BuildDef {
  kind: EntityKind;
  label: string;
  blurb: string;
}

export const BUILD_DEFS: Record<EntityKind, BuildDef> = {
  shelf: { kind: 'shelf', label: 'Wire Shelf', blurb: `Holds ${E.shelf.slots} tower PCs` },
  rack: { kind: 'rack', label: 'Server Rack', blurb: `Holds ${E.rack.slots} rack servers` },
  boxFan: { kind: 'boxFan', label: 'Box Fan', blurb: `${E.boxFan.cooling} cooling to tiles within ${E.boxFan.radius} · ${E.boxFan.watts}W` },
  netSwitch: { kind: 'netSwitch', label: 'Network Switch', blurb: `Cable up to ${BALANCE.network.ports.netSwitch} racks into one tight cluster · ${E.netSwitch.watts}W` },
  fanWall: { kind: 'fanWall', label: 'Fan Wall', blurb: `${E.fanWall.cooling} cooling to tiles within ${E.fanWall.radius} · ${E.fanWall.watts}W` },
  crac: { kind: 'crac', label: 'CRAC Unit', blurb: `${E.crac.cooling} cooling to tiles within ${E.crac.radius} · ${formatNumber(E.crac.watts)}W` },
  pdu: { kind: 'pdu', label: 'PDU', blurb: `+${formatNumber(E.pdu.capacityW)}W capacity` },
  ups: { kind: 'ups', label: 'UPS', blurb: `Absorbs Power Flicker events · ${E.ups.watts}W` },
  substation: { kind: 'substation', label: 'Substation', blurb: `+${formatNumber(E.substation.capacityW)}W capacity` },
  chiller: { kind: 'chiller', label: 'Chiller', blurb: `${E.chiller.cooling} cooling to tiles within ${E.chiller.radius} · ${formatNumber(E.chiller.watts)}W` },
  battery: { kind: 'battery', label: 'Battery Bank', blurb: `Stores ${(BALANCE.energy.battery.storeWh / WATTS_PER_KW).toLocaleString('en-US')} kWh of cheap night power for the evening peak` },
  firewall: { kind: 'firewall', label: 'Firewall', blurb: `Absorbs ${BALANCE.ddos.firewallAbsorb} DDoS attack units · ${E.firewall.watts}W` },
};

/** How a tech is named (DESIGN §25.2): items use their build or server label. */
export const TECH_LABEL: Record<TechId, string> = {
  shelf: 'Wire Shelf',
  tower: 'Tower PC',
  boxFan: 'Box Fan',
  rack: 'Server Rack',
  basic: 'Rack Server',
  netSwitch: 'Network Switch',
  cables: 'Network cables',
  fanWall: 'Fan Wall',
  pdu: 'PDU',
  ups: 'UPS',
  firewall: 'Firewall',
  battery: 'Battery Bank',
  solar: 'Rooftop Solar',
  crac: 'CRAC Unit',
  pro: 'Pro Server',
  substation: 'Substation',
  blade: 'Blade Server',
  chiller: 'Chiller',
  sites: 'Remote sites',
  directives: 'The Course',
};

/** How you learned each tech, in the voice of its era (DESIGN §25.8). */
export const TECH_LESSON: Record<TechId, string> = {
  shelf: 'A wire shelf from the garden centre. It holds three PCs if nobody breathes on it.',
  tower: 'Second-hand towers off the internet. Loud, hot, and yours.',
  boxFan: "Your dad's old box fan, pointed at the shelf.",
  rack: 'A real rack, bolted to the floor. It hums like it means it.',
  basic: 'Rack servers: flat, loud, and far more work per watt than a tower.',
  netSwitch: 'One switch, a handful of ports, and suddenly your machines can talk.',
  cables: 'Cable two racks together and they think as one.',
  fanWall: "Box fans weren't cutting it. You built a wall of them.",
  pdu: 'The fuse blew one time too many. You read up on circuits.',
  ups: 'The lights flickered and every client went down with them. Never again.',
  firewall: "Somebody really hates your friend's game. Now you know how to keep them out.",
  battery: 'You watched the evening peak price eat your margin. Store power at night instead.',
  solar: 'Batteries love a sunny roof.',
  crac: 'Fans move hot air around. A CRAC unit takes the heat out of the room.',
  pro: "You've run enough iron to know exactly what you need from a server.",
  substation: 'You kept outgrowing your power. The utility sent an engineer.',
  blade: 'A crowd this big needs serious density.',
  chiller: 'Blades need real cooling: chilled water, not air.',
  sites: 'One building is one outage from disaster. Time to be in two places at once.',
  directives: 'It runs. It needs you for one thing: to decide what it is for.',
};

export const SERVER_LABEL: Record<ServerKind, string> = { tower: 'Tower PC', basic: 'Rack Server', pro: 'Pro Server', blade: 'Blade Server' };
/** Short names for rack slot rows and buttons. */
export const SERVER_SHORT: Record<ServerKind, string> = { tower: 'Tower', basic: 'Rack server', pro: 'Pro', blade: 'Blade' };

export const UPGRADE_LABEL: Record<UpgradeId, string> = {
  psu: 'Efficient PSUs',
  aisles: 'Hot/Cold Aisles',
  overclock: 'Overclocking',
  energy: 'Energy Deal',
  bulk: 'Bulk Purchasing',
  oncall: 'On-call Techs',
  sales: 'Sales Team',
  accounts: 'Account Managers',
  filtering: 'Traffic Filtering',
  solar: 'Rooftop Solar',
};

export const LOCATION_LABEL: Record<LocationId, string> = { hometown: 'Hometown', nordic: 'Nordic Fjord', desert: 'Desert Solar Park', metro: 'Metro Hub' };
export const LOCATION_BLURB: Record<LocationId, string> = {
  hometown: 'Where it all started. No surprises.',
  nordic: 'Cold air keeps racks cool and hydro power is cheap, but clients are far away.',
  desert: 'Solar power is dirt cheap, but the air is hot: plan cooling from the first rack.',
  metro: 'Big-city clients pay more, the grid costs more, and attackers notice you.',
};

/** "12°C air · power −20% · pay −10%": what a location changes, from BALANCE. */
export function locationEffects(id: LocationId): string[] {
  const L = BALANCE.locations[id];
  const pct = (m: number): string => `${m > 1 ? '+' : '−'}${Math.round(Math.abs(m - 1) * PERCENT)}%`;
  const out = [`${BALANCE.heat.ambient + L.ambientDelta}°C air`];
  if (L.electricityMult !== 1) out.push(`power ${pct(L.electricityMult)}`);
  if (L.payMult !== 1) out.push(`contract pay ${pct(L.payMult)}`);
  if (L.ddosMult !== 1) out.push(`DDoS ${pct(L.ddosMult)}`);
  if (L.solarMult !== 1) out.push(`solar ${pct(L.solarMult)}`);
  return out;
}

export const PERK_LABEL: Record<PerkId, string> = {
  seed: 'Seed Funding',
  grid: 'Grid Connection',
  brand: 'Brand Recognition',
  investors: 'Investor Network',
  fastTrack: 'Fast Track',
  bulkDeals: 'Bulk Deals',
  patents: 'Patents',
  office: 'Corporate Office',
  ventureFund: 'Automation Fund',
  goldenParachute: 'Golden Parachute',
  greenEnergy: 'Solar Subsidies',
  prefab: 'Prefab Datacenter',
  siliconPartners: 'Silicon Partners',
  coolingResearch: 'Cooling Research',
  slaGrace: 'Client Relations',
  autoMaint: 'Runbook',
  hardened: 'Hardened Network',
  insurance: 'Change Control',
  headStart: 'Head Start',
};

export function pctText(x: number): string {
  return `${Math.round(x * PERCENT)}%`;
}

/** What a perk gives at `level` (0 = nothing yet). */
export function perkEffect(id: PerkId, level: number): string {
  const per = BALANCE.perks[id].perLevel;
  switch (id) {
    case 'seed':
      return `+${formatMoney(per * level)} starting cash`;
    case 'grid':
      return `+${(per * level).toLocaleString('en-US')}W mains`;
    case 'brand':
      return `+${per * level} starting reputation`;
    case 'investors':
      return `contract pay +${pctText(per * level)}`;
    case 'fastTrack':
      return `tier goals −${pctText(per * level)}`;
    case 'bulkDeals':
      return `upgrade prices −${pctText(per * level)}`;
    case 'patents':
      return level > 0 ? 'learned buildings and servers carry over, each from its era' : 'learned tech resets with each company';
    case 'office':
      return `+${per * level} contract slot${per * level === 1 ? '' : 's'}`;
    case 'ventureFund':
      return `script levels −${pctText(per * level)}`;
    case 'goldenParachute':
      return `◆ from a sale +${pctText(per * level)}`;
    case 'greenEnergy':
      return `electricity −${pctText(per * level)}`;
    case 'prefab':
      return `start with +${per * level} room columns`;
    case 'siliconPartners':
      return `server parts −${pctText(per * level)}`;
    case 'coolingResearch':
      return `cooling +${pctText(per * level)}`;
    case 'slaGrace':
      return `under-served clients lose satisfaction ${pctText(per * level)} slower`;
    case 'autoMaint':
      return level === 0 ? 'failed servers wait for you' : `a new company has ${SCRIPT_TEXT.autoRepair.name}, switched on${level > 1 ? `; repairs −${pctText(per * (level - 1))}` : ''}`;
    case 'hardened':
      return `DDoS attacks −${pctText(per * level)}`;
    case 'insurance':
      return `automation fees −${pctText(per * level)}`;
    case 'headStart':
      return level > 0 ? 'each company starts at Tier 2' : 'each company starts at Tier 1';
  }
}

export const PART_SLOT_LABEL: Record<PartSlot, string> = { cpu: 'CPU', mem: 'Memory', accel: 'Accelerator', psu: 'PSU' };
export const PART_LABEL: Record<CpuId | MemId | AccelId | PsuId, string> = {
  standard: 'Standard',
  highClock: 'High-Clock',
  manyCore: 'Many-Core',
  highMem: 'High-Memory',
  none: 'None',
  gpu: 'GPU',
  titanium: 'Titanium',
};
const P = BALANCE.parts;
export const PART_BLURB: Record<CpuId | MemId | AccelId | PsuId, string> = {
  standard: 'Stock part',
  none: 'No accelerator',
  highClock: `Fast cores: ×${P.cpu.highClock.compute} compute`,
  manyCore: `Dense cores: ×${P.cpu.manyCore.compute} compute, the most per server`,
  highMem: `More RAM: ×${P.mem.highMem.compute} compute`,
  gpu: `Graphics cards: ×${P.accel.gpu.compute} compute, and AI training clients run only on a cluster with one`,
  titanium: '80 Plus Titanium supply: less power and less heat',
};

export const CLIENT_LABEL: Record<ClientType, string> = { web: 'Web Host', game: 'Game Servers', streaming: 'Streaming', research: 'Research Batch', fintech: 'Fintech', ai: 'AI Training' };

const HOURS_PAD = 2; // "06:00"
/** A client type's rule in a line, from its numbers (DESIGN §28.2.4). */
function clientRule(type: ClientType): string {
  const d = BALANCE.clientTypes[type];
  const D = BALANCE.demand;
  const out: string[] = [];
  if (d.strictness === 0) out.push('Flexible: served last, never loses happiness');
  if (d.evening !== 1 || d.night !== 1) out.push(`Busy evenings (×${d.evening} from ${D.eveningFrom}:00), quiet nights (×${d.night} until ${String(D.nightUntil).padStart(HOURS_PAD, '0')}:00)`);
  if (d.holiday) out.push(`×${BALANCE.calendar.holidayMult} on holidays`);
  if (d.latency > 1) out.push(`Network hops hurt it ×${d.latency}`);
  if (d.strictness > 1) out.push(`Loses patience ${d.strictness}× as fast`);
  if (d.rate > 1) out.push(`Pays ×${d.rate}`);
  if (d.needsUps) out.push('Needs a UPS in your room');
  if (d.needsGpu) out.push('Needs a GPU rack in its cluster');
  return out.length ? out.join('; ') : 'Steady demand';
}
export const CLIENT_RULE = Object.fromEntries(CLIENT_TYPES.map((t) => [t, clientRule(t)])) as Record<ClientType, string>;

export const SEASON_LABEL: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
export const HOLIDAY_LABEL: Record<HolidayId, string> = { summerSale: 'Summer Sale', winterHolidays: 'Winter Holidays' };
/** Each era's place, problem, new verb and a line in its voice (DESIGN §25.1, §25.8), index 0 = Era 1. */
export const ERA_COPY: readonly { place: string; problem: string; verb: string; line: string }[] = [
  {
    place: "Your parents' basement",
    problem: "One house circuit, a hot little room, and your friend's game that has to stay up.",
    verb: "Host your friend's MMO and keep it running. Every chore you do by hand teaches you to script it.",
    line: "Mum says the basement smells like hot dust. She's not wrong.",
  },
  {
    place: 'A rented lock-up with a roller door',
    problem: 'Your clients expect to be up. One machine is not enough any more, and the trolls have found you.',
    verb: 'Rack servers and cable them into clusters, and let your first scripts take the night shift.',
    line: 'Rain on the roller door. Three hundred people killing a dragon.',
  },
  {
    place: 'A data hall on an industrial estate',
    problem: 'Density: heat, power and bills at scale, and clients who want all of it.',
    verb: 'Engineer the floor, take on bigger clients, and script the chores that come with them.',
    line: 'The hall hums like it means it.',
  },
  {
    place: 'Headquarters, and sites in other climates',
    problem: 'Clients far away lag, and one building is one outage away from disaster.',
    verb: 'Open sites around the world. They copy what you built at home, and a script can look after them.',
    line: "Somewhere in the Nordic dark, a building you've never set foot in is running your clients.",
  },
  {
    place: 'Sites on several continents',
    problem: 'Too much to watch. There is only one of you.',
    verb: 'Teach the company the jobs you have been doing by hand.',
    line: 'Four sites. Three time zones. One of you.',
  },
  {
    place: 'Everywhere',
    problem: 'The machine optimises whatever you tell it to.',
    verb: 'Decide what the company is for.',
    line: "It runs. It runs without you. It's waiting to hear what it's for.",
  },
];

/** Scripts (V22, DESIGN §28.3): the name, what it does, and the line it is learned with. */
export const SCRIPT_TEXT: Record<ScriptId, { name: string; does: string; lesson: string }> = {
  autoRepair: {
    name: 'Auto-repair',
    does: 'Repairs failed servers.',
    lesson: "Twelve lines of bash, and you're very proud of them. Failed servers can fix themselves now.",
  },
  autoService: {
    name: 'Auto-service',
    does: 'Services worn servers with a Quick tune, bonus and all.',
    lesson: 'You wrote down what you do every time a fan starts to whine. Now it does it.',
  },
  salesDesk: {
    name: 'Sales Desk',
    does: 'Accepts offers with room at their busiest hour beside your other clients, best pay first.',
    lesson: 'Same questions, same answers, every client. The inbox can answer itself.',
  },
  scheduler: {
    name: 'Scheduler',
    does: "Hosts clients with nowhere to run, and moves clients off places that can't hold them.",
    lesson: "You've moved enough clients at midnight to know where they fit.",
  },
  accountManager: {
    name: 'Account Manager',
    does: 'Accepts renewals that fit where the client runs.',
    lesson: 'A client who stays is the cheapest one to win.',
  },
  provisioner: {
    name: 'Provisioner',
    does: 'Adds servers to clusters near capacity, more of what each rack already runs, within your power feed and spare cash.',
    lesson: 'Full racks get servers before anyone has to ask.',
  },
  siteOps: {
    name: 'Site Ops',
    does: 'Services worn sites, adds modules to full ones, and hosts clients short at HQ on them.',
    lesson: 'The sites have a checklist now, and nobody has to fly out.',
  },
  orchestrator: {
    name: 'Orchestrator',
    does: "Runs every script each hour and cuts the others' fees.",
    lesson: 'One script to run the others. You check on it, mostly out of habit.',
  },
};

const SR = BALANCE.scripts;

/** The rule a script gains at `level`, if that level brings one (DESIGN §28.3); every level runs sooner or does more. */
export function scriptRule(id: ScriptId, level: number): string | null {
  switch (id) {
    case 'autoRepair':
      if (level === SR.autoRepair.cheaperFrom) return `Repairs cost ${pctText(SR.autoRepair.cheaper)} less while it runs`;
      return level === SR.autoRepair.fasterFrom ? `Repairs take ${pctText(SR.autoRepair.faster)} of the time` : null;
    case 'autoService': {
      const at = SR.autoService.serviceAt[level - 1];
      return level > 1 && at !== undefined ? `Services from ${pctText(at)} wear` : null;
    }
    case 'salesDesk': {
      if (level === SR.salesDesk.pickyFrom) return `Passes on offers paying under ${pctText(SR.salesDesk.poorBelow)} of the board's average`;
      const more = SR.salesDesk.negotiate[level - 1] ?? 0;
      return more > (SR.salesDesk.negotiate[level - 2] ?? 0) ? `New offers pay ${pctText(more)} more` : null;
    }
    case 'scheduler':
      if (level === SR.scheduler.latencyFrom) return 'Counts hop overhead where it moves a client';
      if (level === SR.scheduler.sitesFrom) return 'Moves clients to remote sites too';
      return level === SR.scheduler.peakFrom ? "Plans for each client's busiest hour" : null;
    case 'accountManager': {
      const more = SR.accountManager.negotiate[level - 1] ?? 0;
      return more > (SR.accountManager.negotiate[level - 2] ?? 0) ? `Renewals pay ${pctText(more)} more` : null;
    }
    case 'provisioner':
      if (level === SR.provisioner.coolFrom) return 'Never fills a rack past what its cooling can take';
      return level === SR.provisioner.bestFrom ? 'Buys the best server you have learned' : null;
    case 'siteOps':
      return null;
    case 'orchestrator': {
      const cut = SR.orchestrator.cut[level - 1];
      return cut === undefined ? null : `Other scripts' fees ${pctText(cut)} lower`;
    }
  }
}

/** The four Courses (DESIGN §25.6): name, a line in the company's voice and what it does (their icons: app/icons/maps.ts). */
const CO = BALANCE.course;
export const COURSE_TEXT: Record<Course, { name: string; line: string; effect: string }> = {
  growth: { name: 'Growth', line: 'Bigger, everywhere.', effect: `Offers ×${CO.growth.offers}, power ×${CO.growth.electricity}` },
  efficiency: { name: 'Efficiency', line: 'Waste nothing.', effect: `Power ×${CO.efficiency.electricity}, automation fees ×${CO.efficiency.fees}, offers ×${CO.efficiency.offers}` },
  reliability: { name: 'Reliability', line: 'Nothing goes down.', effect: `Clients lose happiness ×${CO.reliability.satLoss} as fast, wear ×${CO.reliability.wear}, pay ×${CO.reliability.pay}` },
  margin: { name: 'Margin', line: 'Take the money.', effect: `Pay ×${CO.margin.pay}, clients lose happiness ×${CO.margin.satLoss} as fast` },
};

/** What each Improvement changes, as the Company tab's effect line names it. */
export const UPGRADE_EFFECT_LABEL: Record<UpgradeId, string> = {
  psu: 'Server watts',
  aisles: 'Cooling',
  overclock: 'Compute / heat',
  energy: 'Electricity price',
  bulk: 'Build prices',
  oncall: 'Repair cost / time',
  sales: 'Client pay',
  accounts: 'Happiness lost per unserved hour',
  filtering: 'DDoS attack strength',
  solar: 'Solar at noon',
};

// ---- Research (V21, DESIGN §27.8.2) ----
const RF = BALANCE.research.finance;
const pctOf = (mult: number): number => Math.round(Math.abs(mult - 1) * PERCENT);

export const QUEUE_LABEL: Record<QueueId, string> = { hardware: 'Hardware', operations: 'Operations', finance: 'Finance' };
export const QUEUE_BLURB: Record<QueueId, string> = {
  hardware: 'The kit you would otherwise learn by living through its problem: cooling, power, better servers',
  operations: 'The firewall and the scripts',
  finance: 'Studies only research teaches, each once: they make the money go further',
};

/** A finance study's name and what it does, its numbers from BALANCE. */
export const FINANCE_TEXT: Record<FinanceId, { label: string; effect: string }> = {
  bookkeeping: { label: 'Bookkeeping', effect: `The power bill −${pctOf(RF.bookkeeping.electricityMult)}%, HQ's and the sites'` },
  negotiation: { label: 'Negotiation', effect: `Contract pay +${pctOf(RF.negotiation.payMult)}%` },
  creditRating: { label: 'Credit Rating', effect: `The bank lends ${pctOf(RF.creditRating.loanMult)}% more` },
  supplierTerms: { label: 'Supplier Terms', effect: `Machines and servers −${pctOf(RF.supplierTerms.priceMult)}%` },
  investorRelations: { label: 'Investor Relations', effect: `Era moves −${pctOf(RF.investorRelations.moveMult)}%` },
};

/** A queue item's name: a tech's label or a finance study's. */
export function studyLabel(id: StudyId): string {
  if (id in FINANCE_TEXT) return FINANCE_TEXT[id as FinanceId].label;
  return id in SCRIPT_TEXT ? SCRIPT_TEXT[id as ScriptId].name : TECH_LABEL[id as TechId];
}

// ---- Projects on the globe (V21, DESIGN §27.8.4) ----
const IF = BALANCE.infra;
const effectOf = (id: InfraId): string => {
  const d = IF[id];
  return d.edgeNeed !== 1 ? `Web and streaming clients need ×${d.edgeNeed} compute` : `Site reach ×${d.siteReach}: each remote site grows new offers and your friend's MMO more`;
};

/** A project's name, what it is, and what it does (its numbers from BALANCE). */
export const INFRA_TEXT: Record<InfraId, { label: string; blurb: string; effect: string }> = {
  undersea: { label: 'Undersea Cable', blurb: 'Your own fibre across the ocean floor: the far sites stop sharing a crowded pipe', effect: effectOf('undersea') },
  edge: { label: 'Edge Caches', blurb: 'Small boxes in other people\'s data centres, close to the users', effect: effectOf('edge') },
  satellite: { label: 'Satellite Uplink', blurb: 'A ground station and leased time on a bird: users where no cable goes', effect: effectOf('satellite') },
  orbit: { label: 'Low-orbit Network', blurb: 'A constellation of your own: the legacy that outlives the company', effect: effectOf('orbit') },
};
