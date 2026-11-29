// Which pixel icon stands for each thing in the game (decision RB-L8). These replace the emoji the v2.0 UI put in
// labels; the era icons live here, not in content/, so the content parity test (which pins the legacy era
// `icon` field until M93) is untouched.
import type { CampaignId, Course, EntityKind, EraId, Genre, HolidayId, LocationId, PerkId, Season, ServerKind } from '../../content/index';
import type { IconId } from './index';

export const ERA_ICON: Readonly<Record<EraId, IconId>> = { 1: 'house', 2: 'door', 3: 'building', 4: 'network', 5: 'globe', 6: 'robot' };

export const ENTITY_ICON: Readonly<Record<EntityKind, IconId>> = {
  shelf: 'shelf', rack: 'rack', netSwitch: 'netSwitch', boxFan: 'boxFan', fanWall: 'fanWall', crac: 'crac', chiller: 'ice',
  pdu: 'pdu', substation: 'substation', ups: 'ups', battery: 'battery', firewall: 'firewall',
};

export const SERVER_ICON: Readonly<Record<ServerKind, IconId>> = { tower: 'tower', basic: 'computer', pro: 'computer', blade: 'computer' };

export const SEASON_ICON_ID: Readonly<Record<Season, IconId>> = { spring: 'flower', summer: 'sun', autumn: 'leaf', winter: 'snow' };
export const HOLIDAY_ICON_ID: Readonly<Record<HolidayId, IconId>> = { summerSale: 'beach', winterHolidays: 'xmas' };
export const LOCATION_ICON_ID: Readonly<Record<LocationId, IconId>> = { hometown: 'house', nordic: 'snow', desert: 'sun', metro: 'city' };
export const GENRE_ICON_ID: Readonly<Record<Genre, IconId>> = { puzzle: 'puzzle', platformer: 'mushroom', racing: 'car', shooter: 'target', rpg: 'sword', battleRoyale: 'parachute', mmo: 'globe' };
export const CAMPAIGN_ICON_ID: Readonly<Record<CampaignId, IconId>> = { teaser: 'megaphone', trailer: 'clapper', showcase: 'tent' };
export const COURSE_ICON_ID: Readonly<Record<Course, IconId>> = { grow: 'trendUp', craft: 'palette', community: 'heart', harvest: 'moneyBag' };

export const PERK_ICON: Readonly<Record<PerkId, IconId>> = {
  seed: 'moneyBag', investors: 'trendUp', bulkDeals: 'box', ventureFund: 'rocket', goldenParachute: 'parachute',
  grid: 'bolt', greenEnergy: 'sun', prefab: 'crane', siliconPartners: 'puzzle', coolingResearch: 'snow',
  brand: 'star', fastTrack: 'fast', office: 'building', patents: 'scroll', slaGrace: 'briefcase',
  autoMaint: 'wrench', hardened: 'shield', insurance: 'umbrella', headStart: 'flag',
};
