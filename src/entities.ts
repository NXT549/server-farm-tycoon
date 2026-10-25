// Entity definitions for menus and tooltips, built from balance.ts, plus the client-name generator.
import { BALANCE } from './balance';
import { formatMoney } from './format';
import { rngNext, rngPick, type RngState } from './rng';
import type { AccelId, BizModel, CampaignId, HolidayId, Season, ClientType, CpuId, EntityKind, GameSize, Genre, LocationId, MemId, PartSlot, PerkId, PsuId, Role, ServerKind, TechId, UpgradeId } from './state';

export interface BuildDef {
  kind: EntityKind;
  label: string;
  hotkey: string;
  blurb: string;
}

const E = BALANCE.entities;

export const BUILD_ORDER: readonly EntityKind[] = ['shelf', 'rack', 'netSwitch', 'boxFan', 'fanWall', 'crac', 'chiller', 'pdu', 'substation', 'ups', 'battery', 'firewall'];

export const BUILD_DEFS: Record<EntityKind, BuildDef> = {
  shelf: { kind: 'shelf', label: 'Wire Shelf', hotkey: 'Q', blurb: `Holds ${E.shelf.slots} tower PCs` },
  rack: { kind: 'rack', label: 'Server Rack', hotkey: 'R', blurb: `Holds ${E.rack.slots} rack servers` },
  boxFan: { kind: 'boxFan', label: 'Box Fan', hotkey: 'V', blurb: `${E.boxFan.cooling} cooling to tiles within ${E.boxFan.radius} · ${E.boxFan.watts}W` },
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

/** v2.0 tech names (DESIGN §25.2): items use their build or server label. */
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
  autoOps: 'Self-healing',
  autoScale: 'Auto-scaling',
  autoStudio: 'Release Pipeline',
  autoLiveOps: 'Live-ops Director',
  directives: 'The Course',
};

/** v2.0 how you learned each tech, in the voice of its era (DESIGN §25.8). */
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
  ups: 'The lights flickered and the game went down with them. Never again.',
  firewall: 'Somebody really hates your game. Now you know how to keep them out.',
  battery: 'You watched the evening peak price eat your margin. Store power at night instead.',
  solar: 'Batteries love a sunny roof.',
  crac: 'Fans move hot air around. A CRAC unit takes the heat out of the room.',
  pro: "You've run enough iron to know exactly what you need from a server.",
  substation: 'You kept outgrowing your power. The utility sent an engineer.',
  blade: 'A crowd this big needs serious density.',
  chiller: 'Blades need real cooling: chilled water, not air.',
  sites: 'One building is one outage from disaster. Time to be in two places at once.',
  autoOps: 'You have fixed the same rack at 4am a hundred times. You wrote it down. Now the company does it.',
  autoScale: 'Millions of player-hours taught you where the crowd goes. The network can follow it alone.',
  autoStudio: 'You have shipped so many updates that the checklist runs itself.',
  autoLiveOps: 'Holidays, events, teasers: the calendar has a rhythm, and the company has learned it.',
  directives: 'It runs. It needs you for one thing: to decide what it is for.',
};

export const SERVER_LABEL: Record<ServerKind, string> = { tower: 'Tower PC', basic: 'Rack Server', pro: 'Pro Server', blade: 'Blade Server' };
/** Short names for rack slot rows and buttons. */
export const SERVER_SHORT: Record<ServerKind, string> = { tower: 'Tower', basic: 'Rack server', pro: 'Pro', blade: 'Blade' };
export const SERVER_KINDS: readonly ServerKind[] = ['tower', 'basic', 'pro', 'blade'];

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
  insurance: 'PR Team',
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
      return level > 0 ? 'learned buildings and servers carry over, each from its era' : 'learned tech resets with each company';
    case 'office':
      return `+${per * level} contract slot${per * level === 1 ? '' : 's'}`;
    case 'ventureFund':
      return `game revenue +${pctText(per * level)}`;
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
      return `rating lost to lag and outages −${pctText(per * level)}`;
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
  gpu: 'GPU',
  titanium: 'Titanium',
};
export const PART_BLURB: Record<CpuId | MemId | AccelId | PsuId, string> = {
  standard: 'Stock part',
  none: 'No accelerator',
  highClock: 'Fast cores: good for contracts, game servers and builds',
  manyCore: 'Dense cores: the most players per server, and faster builds',
  highMem: 'More RAM: game servers host more players and builds run faster',
  gpu: 'Graphics cards: builds games much faster, and help game servers a little',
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

/** v0.9 rack roles (DESIGN §23.1): what a rack's cluster works on. */
export const ROLE_LABEL: Record<Role, string> = { contracts: 'Contracts', dev: 'Developing', live: 'Hosting' };
export const ROLE_BLURB: Record<Role, string> = {
  contracts: 'Serves your client contracts',
  dev: 'Builds a game: every compute-hour is a compute-hour of work',
  live: 'Runs a game for its players',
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

// ---- v0.9 Game Studio (DESIGN §23.2) ----

export const GENRE_LABEL: Record<Genre, string> = {
  puzzle: 'Puzzle',
  platformer: 'Platformer',
  racing: 'Racing',
  shooter: 'Shooter',
  rpg: 'RPG',
  battleRoyale: 'Battle Royale',
  mmo: 'MMO',
};
export const GENRE_ICON: Record<Genre, string> = { puzzle: '🧩', platformer: '🍄', racing: '🏎️', shooter: '🎯', rpg: '🗡️', battleRoyale: '🪂', mmo: '🌍' };
export const GENRE_BLURB: Record<Genre, string> = {
  puzzle: 'Light on servers, small crowds',
  platformer: 'Light on servers, a bit more popular',
  racing: 'Busier servers; lag hurts',
  shooter: 'Big crowds, and lag hurts twice as much',
  rpg: 'Heavy servers, loyal players',
  battleRoyale: 'Huge launch rush and crowds; lag hurts twice as much',
  mmo: 'The heaviest servers and the best pay per player',
};
export const SIZE_LABEL: Record<GameSize, string> = { small: 'Small', medium: 'Medium', large: 'Large', huge: 'Huge' };
export const MODEL_LABEL: Record<BizModel, string> = { premium: 'Premium', f2p: 'Free-to-play' };
export const MODEL_BLURB: Record<BizModel, string> = {
  premium: 'Sells a copy to every new player; less per hour after that',
  f2p: 'No sale, but more per hour and a bigger crowd',
};

const TITLE_A: Record<Genre, readonly string[]> = {
  puzzle: ['Pixel', 'Block', 'Gem', 'Tile', 'Color', 'Bubble', 'Logic', 'Prism'],
  platformer: ['Super', 'Jumpy', 'Mega', 'Tiny', 'Rocket', 'Lucky', 'Hyper', 'Moon'],
  racing: ['Neon', 'Turbo', 'Nitro', 'Drift', 'Thunder', 'Street', 'Apex', 'Velocity'],
  shooter: ['Iron', 'Shadow', 'Strike', 'Rogue', 'Steel', 'Black', 'Frontline', 'Delta'],
  rpg: ['Ember', 'Crystal', 'Ancient', 'Silver', 'Hollow', 'Rune', 'Elder', 'Starfall'],
  battleRoyale: ['Last', 'Storm', 'Zero', 'Final', 'Drop', 'Island', 'Circle', 'Wild'],
  mmo: ['Realm', 'Sky', 'Eternal', 'World', 'Infinite', 'Legend', 'Aether', 'Grand'],
};
const TITLE_B: Record<Genre, readonly string[]> = {
  puzzle: ['Drop', 'Match', 'Crush', 'Swap', 'Quest', 'Mind', 'Stack', 'Pop'],
  platformer: ['Jump', 'Dash', 'Leap', 'Hero', 'Bounce', 'Run', 'Climb', 'Land'],
  racing: ['Rally', 'Racers', 'Rush', 'Circuit', 'Drift', 'Kings', 'Speed', 'GP'],
  shooter: ['Ops', 'Squad', 'Protocol', 'Warfare', 'Siege', 'Force', 'Recon', 'Zone'],
  rpg: ['Chronicles', 'Saga', 'Legends', 'Tales', 'Odyssey', 'Kingdoms', 'Requiem', 'Oath'],
  battleRoyale: ['Stand', 'Royale', 'Survivors', 'Drop', 'Arena', 'Showdown', 'Legends', 'Rumble'],
  mmo: ['Online', 'of Ages', 'Worlds', 'Frontier', 'Realms', 'Empires', 'Kingdoms', 'Odyssey'],
};

/** A generated title, e.g. "Neon Rally" or "Ember Chronicles". Consumes the given RNG (a draft's). */
export function generateGameTitle(rng: RngState, genre: Genre): string {
  return `${rngPick(rng, TITLE_A[genre])} ${rngPick(rng, TITLE_B[genre])}`;
}

/** "Neon Rally" → "Neon Rally 2", "Neon Rally 2" → "Neon Rally 3". */
export function sequelTitle(title: string): string {
  const m = /^(.*) (\d+)$/.exec(title);
  return m ? `${m[1]} ${Number(m[2]) + 1}` : `${title} 2`;
}

const DLC_NAMES = ['Expansion Pass', 'New Horizons', 'Season Two', 'The Lost Levels', 'Frozen Frontier', 'Night Market', 'Deep Waters', 'Iron Tide', 'Skybound', 'Echoes'] as const;

/** A DLC subtitle, e.g. "Season Two". Consumes the given RNG (a draft's). */
export function dlcName(rng: RngState): string {
  return rngPick(rng, DLC_NAMES);
}

// ---- v1.0 marketing (DESIGN §24.1) ----

export const CAMPAIGN_LABEL: Record<CampaignId, string> = { teaser: 'Teaser', trailer: 'Trailer', showcase: 'Showcase' };
export const CAMPAIGN_ICON: Record<CampaignId, string> = { teaser: '📣', trailer: '🎬', showcase: '🎪' };
export const CAMPAIGN_BLURB: Record<CampaignId, string> = {
  teaser: 'A teaser on social media: cheap, a little hype',
  trailer: 'A full trailer: more hype',
  showcase: 'A stand at a big games show: the most hype',
};

// ---- v1.0 calendar and live events (DESIGN §24.2) ----

export const SEASON_LABEL: Record<Season, string> = { spring: 'Spring', summer: 'Summer', autumn: 'Autumn', winter: 'Winter' };
export const SEASON_ICON: Record<Season, string> = { spring: '🌸', summer: '☀️', autumn: '🍂', winter: '❄️' };
export const HOLIDAY_LABEL: Record<HolidayId, string> = { summerSale: 'Summer Sale', winterHolidays: 'Winter Holidays' };
export const HOLIDAY_ICON: Record<HolidayId, string> = { summerSale: '🏖', winterHolidays: '🎄' };
/** Each genre's live event. */
export const EVENT_NAME: Record<Genre, string> = {
  puzzle: 'Puzzle Marathon',
  platformer: 'Speedrun Week',
  racing: 'Grand Prix',
  shooter: 'Double XP Weekend',
  rpg: 'Festival Quest',
  battleRoyale: 'Championship Cup',
  mmo: 'World Event',
};

// ---- v1.0 rivals and the Game Awards (DESIGN §24.3). Fictional studios. ----

export const RIVAL_STUDIOS: readonly string[] = ['Moonmoth Games', 'Pixelcrate Studios', 'Ironkettle Interactive', 'Starling Forge'];
export const AWARD_LABEL = { won: '🏆 Game of the Year', nominated: '🥈 Nominated', lost: 'Not nominated', none: 'No entry' } as const;

/** v1.0 a review line for a game's launch toast, by quality; the game's id picks the outlet and line (no RNG). Fictional outlets. */
const REVIEW_OUTLETS = ['Pixel Weekly', 'Respawn Review', 'The Loading Screen', 'Critical Hit'] as const;
const REVIEW_LINES: readonly { from: number; lines: readonly string[] }[] = [
  { from: 90, lines: ['A masterpiece', 'An instant classic', 'Game of the year material'] },
  { from: 75, lines: ['A must-play', 'Hard to put down', 'Polished and generous'] },
  { from: 60, lines: ['Solid fun', 'Worth your evening', 'Good, not great'] },
  { from: 45, lines: ['Rough around the edges', 'Has its moments', 'Needs a patch or two'] },
  { from: 0, lines: ['A mess', 'Wait for the sale', 'Not ready to ship'] },
];

export function reviewQuote(quality: number, id: number): string {
  const band = REVIEW_LINES.find((b) => quality >= b.from) ?? REVIEW_LINES[REVIEW_LINES.length - 1];
  const lines = band?.lines ?? ['No comment'];
  return `"${lines[id % lines.length] ?? lines[0]}" (${REVIEW_OUTLETS[id % REVIEW_OUTLETS.length]})`;
}

/**
 * v2.0 each era's place, problem, new verb and a line in its voice (DESIGN §25.1, §25.8), index 0 =
 * Era 1. The Company tab, the era briefings and the Handbook read it.
 */
export const ERA_COPY: readonly { place: string; problem: string; verb: string; line: string }[] = [
  {
    place: "Your parents' basement",
    problem: 'One house circuit, a hot little room, and one game that has to stay up.',
    verb: 'Make your MMO, launch it, keep it running.',
    line: "Mum says the basement smells like hot dust. She's not wrong.",
  },
  {
    place: 'A rented lock-up with a roller door',
    problem: 'Your players expect the game to be up. One machine is not enough any more, and the trolls have found you.',
    verb: 'Rack servers and cable them into clusters.',
    line: 'Rain on the roller door. Three hundred people killing a dragon.',
  },
  {
    place: 'A data hall on an industrial estate',
    problem: 'Density: heat, power and bills at scale. And one game is not a studio.',
    verb: 'Engineer the floor, and publish more games.',
    line: 'The hall hums like it means it.',
  },
  {
    place: 'Headquarters, and sites in other climates',
    problem: 'Players far away lag, and one building is one outage away from disaster.',
    verb: 'Open sites around the world. They copy what you built at home.',
    line: "Somewhere in the Nordic dark, a building you've never set foot in is running your game.",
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

/** v2.0 your first MMO's name, picked from the company's seed (DESIGN §25.3). */
export const MMO_TITLES: readonly string[] = ['Emberfall Online', 'Moonhollow', 'Ashen Reach', 'Lanternfall', 'Thornkeep Online', 'Starwake', 'The Drowned Crown', 'Hollowmere', 'Wyrmsong Online', 'Saltmarch'];

/** v2.0 your first player's handle (DESIGN §25.3): they log in on launch day and come back at moments. */
export const FIRST_PLAYERS: readonly string[] = ['moss_witch', 'Grimfang', 'tavrin_the_slow', 'pixelpaladin', 'Odessa_K', 'nightjar77', 'bramblebard', 'xX_Ashlord_Xx'];

/** A stable pick from a list by seed, without touching any RNG stream. */
export function bySeed<T>(list: readonly T[], seed: number, salt: number): T {
  const i = (Math.imul(seed ^ salt, 2654435761) >>> 0) % list.length;
  const item = list[i];
  if (item === undefined) throw new Error('empty list');
  return item;
}
