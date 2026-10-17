// Entity definitions for menus and tooltips, built from balance.ts, plus the client-name generator.
import { BALANCE } from './balance';
import { formatMoney } from './format';
import { rngNext, rngPick, type RngState } from './rng';
import type { EntityKind, GameState, ServerKind } from './state';

export interface BuildDef {
  kind: EntityKind;
  label: string;
  hotkey: string;
  blurb: string;
}

const E = BALANCE.entities;

export const BUILD_ORDER: readonly EntityKind[] = ['rack', 'fanWall', 'crac', 'pdu', 'ups'];

export const BUILD_DEFS: Record<EntityKind, BuildDef> = {
  rack: { kind: 'rack', label: 'Server Rack', hotkey: 'R', blurb: `Holds ${E.rack.slots} server slots` },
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
};

export const SERVER_LABEL: Record<ServerKind, string> = { basic: 'Basic Server', pro: 'Pro Server' };

export function isUnlocked(s: GameState, unlockAt: number): boolean {
  return s.flags.unlockAll || s.lifetimeEarnings >= unlockAt;
}

export function unlockText(unlockAt: number): string {
  return `Unlocks at ${formatMoney(unlockAt)} lifetime earnings`;
}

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

export function generateClientName(rng: RngState): string {
  const style = rngNext(rng);
  const business = rngPick(rng, BUSINESSES);
  const N = BALANCE.names;
  if (style < N.placeShare) return `${rngPick(rng, PLACES)} ${business}`;
  if (style < N.placeShare + N.prefixShare) return `${rngPick(rng, PREFIXES)}${rngPick(rng, SUFFIXES)} ${business}`;
  return `${rngPick(rng, SOLO)} ${business}`;
}
