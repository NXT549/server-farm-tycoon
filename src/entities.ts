// Entity definitions for menus and tooltips, built from balance.ts, plus the client-name generator.
import { BALANCE } from './balance';
import { formatMoney } from './format';
import { rngNext, rngPick, type RngState } from './rng';
import type { AccelId, ClientType, CpuId, EntityKind, Job, LocationId, MemId, PartSlot, PerkId, PsuId, ServerKind, UpgradeId } from './state';

export interface BuildDef {
  kind: EntityKind;
  label: string;
  hotkey: string;
  blurb: string;
}

const E = BALANCE.entities;

export const BUILD_ORDER: readonly EntityKind[] = ['rack', 'netSwitch', 'fanWall', 'crac', 'chiller', 'pdu', 'substation', 'ups', 'battery', 'firewall'];

export const BUILD_DEFS: Record<EntityKind, BuildDef> = {
  rack: { kind: 'rack', label: 'Server Rack', hotkey: 'R', blurb: `Holds ${E.rack.slots} server slots` },
  netSwitch: {
    kind: 'netSwitch',
    label: 'Network Switch',
    hotkey: 'N',
    blurb: `Cable up to ${BALANCE.network.ports.netSwitch} racks into one tight cluster · ${E.netSwitch.watts}W`,
  },
  fanWall: {
    kind: 'fanWall',
    label: 'Fan Wall',
    hotkey: 'F',
    blurb: `${E.fanWall.cooling} cooling to tiles within ${E.fanWall.radius} · ${E.fanWall.watts}W`,
  },
  crac: {
    kind: 'crac',
    label: 'CRAC Unit',
    hotkey: 'C',
    blurb: `${E.crac.cooling} cooling to tiles within ${E.crac.radius} · ${E.crac.watts.toLocaleString('en-US')}W`,
  },
  pdu: { kind: 'pdu', label: 'PDU', hotkey: 'E', blurb: `+${E.pdu.capacityW.toLocaleString('en-US')}W capacity` },
  ups: { kind: 'ups', label: 'UPS', hotkey: 'U', blurb: `Absorbs Power Flicker events · ${E.ups.watts}W` },
  substation: { kind: 'substation', label: 'Substation', hotkey: 'G', blurb: `+${E.substation.capacityW.toLocaleString('en-US')}W capacity` },
  chiller: {
    kind: 'chiller',
    label: 'Chiller',
    hotkey: 'L',
    blurb: `${E.chiller.cooling} cooling to tiles within ${E.chiller.radius} · ${E.chiller.watts.toLocaleString('en-US')}W`,
  },
  battery: {
    kind: 'battery',
    label: 'Battery Bank',
    hotkey: 'T',
    blurb: `Stores ${(BALANCE.energy.battery.storeWh / 1000).toLocaleString('en-US')} kWh of cheap night power for the evening peak`,
  },
  firewall: { kind: 'firewall', label: 'Firewall', hotkey: 'X', blurb: `Absorbs ${BALANCE.ddos.firewallAbsorb} DDoS attack units · ${E.firewall.watts}W` },
};

export const SERVER_LABEL: Record<ServerKind, string> = { basic: 'Basic Server', pro: 'Pro Server', blade: 'Blade Server' };
/** Short names for rack slot rows and buttons. */
export const SERVER_SHORT: Record<ServerKind, string> = { basic: 'Basic', pro: 'Pro', blade: 'Blade' };
export const SERVER_KINDS: readonly ServerKind[] = ['basic', 'pro', 'blade'];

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

// v0.7 locations (DESIGN §19.1)
export const LOCATION_LABEL: Record<LocationId, string> = { hometown: 'Hometown', nordic: 'Nordic Fjord', desert: 'Desert Solar Park', metro: 'Metro Hub' };
export const LOCATION_ICON: Record<LocationId, string> = { hometown: '🏠', nordic: '❄️', desert: '☀️', metro: '🏙️' };
export const LOCATION_BLURB: Record<LocationId, string> = {
  hometown: 'Where it all started. No surprises.',
  nordic: 'Cold air keeps racks cool and hydro power is cheap, but clients are far away.',
  desert: 'Solar power is dirt cheap, but the air is hot: plan cooling from the first rack.',
  metro: 'Big-city clients pay more, the grid costs more, and attackers notice you.',
};

/** "12°C air · power −20% · pay −10%": what a location changes, from BALANCE. */
export function locationEffects(id: LocationId): string[] {
  const L = BALANCE.locations[id];
  const pct = (m: number) => `${m > 1 ? '+' : '−'}${Math.round(Math.abs(m - 1) * 100)}%`;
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
  ventureFund: 'Venture Fund',
  goldenParachute: 'Golden Parachute',
  greenEnergy: 'Solar Subsidies',
  prefab: 'Prefab Datacenter',
  siliconPartners: 'Silicon Partners',
  coolingResearch: 'Cooling Research',
  slaGrace: 'Client Relations',
  autoMaint: 'Maintenance Crew',
  hardened: 'Hardened Network',
  insurance: 'Insurance',
  headStart: 'Head Start',
};

export function pctText(x: number): string {
  return `${Math.round(x * 100)}%`;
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
      return level > 0 ? 'licences carry over to the next company' : 'licences reset with each company';
    case 'office':
      return `+${per * level} contract slot${per * level === 1 ? '' : 's'}`;
    case 'ventureFund':
      return `rack-job income +${pctText(per * level)}`;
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
      return level === 0 ? 'failed servers wait for you' : `failed servers repair themselves${level > 1 ? `, repairs −${pctText(per * (level - 1))}` : ''}`;
    case 'hardened':
      return `DDoS attacks −${pctText(per * level)}`;
    case 'insurance':
      return `police-raid fines −${pctText(per * level)}`;
    case 'headStart':
      return level > 0 ? 'each company starts at Tier 2' : 'each company starts at Tier 1';
  }
}

/** v0.5 server parts (DESIGN §17.1). */
export const PART_SLOT_LABEL: Record<PartSlot, string> = { cpu: 'CPU', mem: 'Memory', accel: 'Accelerator', psu: 'PSU' };
export const PART_LABEL: Record<CpuId | MemId | AccelId | PsuId, string> = {
  standard: 'Standard',
  highClock: 'High-Clock',
  manyCore: 'Many-Core',
  highMem: 'High-Memory',
  none: 'None',
  asic: 'ASIC',
  gpu: 'GPU',
  titanium: 'Titanium',
};
export const PART_BLURB: Record<CpuId | MemId | AccelId | PsuId, string> = {
  standard: 'Stock part',
  none: 'No accelerator',
  highClock: 'Fast cores: best for HFT Trading, good for contracts',
  manyCore: 'Dense cores: big boost for hosting, bot farms and shields, slower for HFT',
  highMem: 'More RAM: hosting, AI training and science run faster',
  asic: 'Mining chip: a huge boost for crypto mining, nothing else',
  gpu: 'Graphics cards: AI training, mining and science run much faster',
  titanium: '80 Plus Titanium supply: less power and less heat',
};

/** v0.3 client types (DESIGN §14.3). */
export const CLIENT_LABEL: Record<ClientType, string> = { web: 'Web Host', streaming: 'Streaming', research: 'Research Batch', fintech: 'Fintech' };
export const CLIENT_RULE: Record<ClientType, string> = {
  web: 'Steady demand',
  streaming: 'Busy evenings (×1.5 from 18:00), quiet nights (×0.5 until 06:00)',
  research: 'Flexible: served last, never loses satisfaction',
  fintech: 'Pays well, loses patience 2.5× as fast, needs a UPS',
};

/** "25%" for a ×1.25 multiplier. */
function pctMore(mult: number): string {
  return `${Math.round((mult - 1) * 100)}%`;
}

/** v0.3 rack jobs (DESIGN §14.2). */
export const JOB_LABEL: Record<Job, string> = {
  contracts: 'Contracts',
  mining: 'Crypto Mining',
  shield: 'DDoS Shield',
  hosting: 'Own Hosting',
  botfarm: 'Bot Farm',
  science: 'Science Grid',
  training: 'AI Training',
  trading: 'HFT Trading',
};
export const JOB_BLURB: Record<Job, string> = {
  contracts: 'Serves your client contracts',
  mining: `Mines crypto: pays the coin price per compute, runs ${pctMore(BALANCE.jobs.mining.heatMult)} hotter, diminishing returns`,
  shield: `Scrubs DDoS attack traffic: each compute absorbs ${BALANCE.ddos.shieldPerCompute} attack units. Earns nothing`,
  hosting: 'Runs your own service: users grow while you keep up with them',
  botfarm: 'Grey-market bots: top pay, but suspicion builds and raids happen',
  science: 'Donates compute to research: earns reputation and a small grant, diminishing returns',
  training: `Trains AI models: big lump sums per run, ${pctMore(BALANCE.jobs.training.heatMult)} hotter, an outage rolls back to the last checkpoint`,
  trading: `Low-latency trading: pay climbs to ×${BALANCE.trading.maxMult} with unbroken uptime, any outage resets it. Needs a UPS`,
};

export function hotkeyToKind(key: string): EntityKind | undefined {
  const upper = key.toUpperCase();
  return BUILD_ORDER.find((k) => BUILD_DEFS[k].hotkey === upper);
}

// ---- Client names (§7): generated from word lists, e.g. "Redland Bay Plumbing", "PixelForge Studios" ----

const PLACES = [
  'Redland Bay', 'Northside', 'Harbour', 'Blue Gum', 'Ironbark', 'Cedar Creek', 'Riverside', 'Westgate',
  'Summit', 'Coral Coast', 'Granite Hill', 'Maple', 'Kingsford', 'Bayview', 'Oakridge', 'Silverlake',
] as const;
const PREFIXES = ['Pixel', 'Byte', 'Cloud', 'Hyper', 'Data', 'Quantum', 'Nova', 'Echo', 'Lumen', 'Vector', 'Sky', 'Bright'] as const;
const SUFFIXES = ['Forge', 'Works', 'Stack', 'Grid', 'Wave', 'Path', 'Loop', 'Spark', 'Nest', 'Hub'] as const;
const SOLO = ['Nimbus', 'Atlas', 'Orbit', 'Zenith', 'Apex', 'Vertex', 'Helix', 'Cobalt', 'Juniper', 'Aurora'] as const;
const BUSINESSES = [
  'Plumbing', 'Studios', 'Analytics', 'Logistics', 'Bakery', 'Legal', 'Robotics', 'Media', 'Labs',
  'Accounting', 'Games', 'Realty', 'Florists', 'Fitness', 'Pharmacy', 'Architects', 'Motors', 'Brewing',
  'Insurance', 'Vet Clinic', 'Travel', 'Fintech', 'Health', 'Bookstore', 'Security', 'Energy',
] as const;

const TYPE_BUSINESSES: Record<Exclude<ClientType, 'web'>, readonly string[]> = {
  streaming: ['Media', 'Studios', 'Games', 'Radio', 'TV', 'Music', 'Esports', 'Pictures'],
  research: ['Labs', 'Analytics', 'Robotics', 'Institute', 'Genomics', 'Climate Lab', 'AI Research', 'Physics'],
  fintech: ['Fintech', 'Insurance', 'Capital', 'Payments', 'Trading', 'Bank', 'Credit Union', 'Exchange'],
};

export function generateClientName(rng: RngState, type: ClientType = 'web'): string {
  const style = rngNext(rng);
  const business = rngPick(rng, type === 'web' ? BUSINESSES : TYPE_BUSINESSES[type]);
  const N = BALANCE.names;
  if (style < N.placeShare) return `${rngPick(rng, PLACES)} ${business}`;
  if (style < N.placeShare + N.prefixShare) return `${rngPick(rng, PREFIXES)}${rngPick(rng, SUFFIXES)} ${business}`;
  return `${rngPick(rng, SOLO)} ${business}`;
}
