// Which icon stands for each thing in the game (decisions RB-L8, LK2). These replace the emoji the v2.0 UI put in
// labels; the era icons live here, not in content/, so the content parity test (which pins the legacy era
// `icon` field until M93) is untouched.
import type { ClientType, Course, EntityKind, EraId, HolidayId, LocationId, PerkId, ScriptId, Season, ServerKind } from '../../content/index';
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
export const CLIENT_ICON_ID: Readonly<Record<ClientType, IconId>> = { web: 'globe', game: 'gamepad', streaming: 'clapper', research: 'scroll', fintech: 'bank', ai: 'robot' };
export const COURSE_ICON_ID: Readonly<Record<Course, IconId>> = { growth: 'trendUp', efficiency: 'bolt', reliability: 'shield', margin: 'moneyBag' };
/** Each script by the chore it took over (V22, DESIGN §28.3); the Orchestrator runs the others. */
export const SCRIPT_ICON = {
  autoRepair: 'wrench', autoService: 'drive', salesDesk: 'briefcase', scheduler: 'stopwatch', accountManager: 'heart',
  provisioner: 'rack', siteOps: 'globe', orchestrator: 'robot',
} as const satisfies Readonly<Record<ScriptId, IconId>>;

export const PERK_ICON: Readonly<Record<PerkId, IconId>> = {
  seed: 'moneyBag', investors: 'trendUp', bulkDeals: 'box', ventureFund: 'rocket', goldenParachute: 'parachute',
  grid: 'bolt', greenEnergy: 'sun', prefab: 'crane', siliconPartners: 'puzzle', coolingResearch: 'snow',
  brand: 'star', fastTrack: 'fast', office: 'building', patents: 'scroll', slaGrace: 'briefcase',
  autoMaint: 'wrench', hardened: 'shield', insurance: 'umbrella', headStart: 'flag',
};
