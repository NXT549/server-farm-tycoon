// v0.2 company tiers and licences (DESIGN §13.2–13.3, decisions U1, U2). Pure.
import { BALANCE } from '../balance';
import { BUILD_DEFS, CLIENT_LABEL, GENRE_LABEL, PART_LABEL, PART_SLOT_LABEL, SERVER_LABEL, SIZE_LABEL, UPGRADE_LABEL } from '../entities';
import { formatMoney } from '../format';
import { GENRE_IDS, PART_SLOTS, SIZE_IDS, UPGRADE_IDS, type ClientType, type EntityKind, type GameSize, type GameState, type Genre, type ItemKind, type LicenceId, type ServerKind, type Tier, type UpgradeId } from '../state';
import { MAX_TIER, effectiveTier, mods, partDef, partIds, tierDef } from './modifiers';
import type { TickCtx } from './tick';

const P = BALANCE.progression;

export const LICENCE_IDS = Object.keys(P.licences) as LicenceId[];

export function tierName(tier: Tier): string {
  return tierDef(tier).name;
}

export function tierLabel(tier: Tier): string {
  return `Tier ${tier} · ${tierName(tier)}`;
}

export function itemLabel(item: ItemKind): string {
  return item in SERVER_LABEL ? SERVER_LABEL[item as ServerKind] : BUILD_DEFS[item as EntityKind].label;
}

// ---- Goals ----

export type GoalKind = 'lifetime' | 'rep' | 'releases';

export interface Goal {
  kind: GoalKind;
  label: string;
  need: number;
  have: number;
  met: boolean;
}

/** What it takes to reach `tier` (all goals required). Tier 1 has none. */
export function tierGoals(s: GameState, tier: Tier): Goal[] {
  const def = tierDef(tier);
  const mult = mods(s).goalMult;
  const goal = (kind: GoalKind, label: string, base: number, have: number): Goal => {
    const need = Math.ceil(base * mult);
    return { kind, label, need, have, met: have >= need };
  };
  return [
    goal('lifetime', 'Lifetime earnings', def.lifetime, s.lifetimeEarnings),
    goal('rep', 'Reputation', def.rep, s.reputation),
    goal('releases', 'Releases (games, DLCs, updates)', def.releases, s.studio.releases), // v0.9 (GS5)
  ].filter((g) => g.need > 0);
}

export function goalsMet(s: GameState, tier: Tier): boolean {
  return tierGoals(s, tier).every((g) => g.met);
}

export function nextTier(s: GameState): Tier | null {
  return s.tier < MAX_TIER ? ((s.tier + 1) as Tier) : null;
}

/** Highest tier reachable by climbing in order from Tier 1 (save migration). */
export function highestTierMet(s: GameState): Tier {
  let tier: Tier = 1;
  while (tier < MAX_TIER && goalsMet(s, (tier + 1) as Tier)) tier = (tier + 1) as Tier;
  return tier;
}

export function licencesOpenedAt(tier: Tier): LicenceId[] {
  return LICENCE_IDS.filter((id) => P.licences[id].tier === tier);
}

export function upgradesOpenedAt(tier: Tier): UpgradeId[] {
  return UPGRADE_IDS.filter((id) => BALANCE.upgrades[id].tier === tier);
}

/** Game genres that open at `tier` (DESIGN §23.2). */
export function genresOpenedAt(tier: Tier): Genre[] {
  return GENRE_IDS.filter((id) => id !== 'puzzle' && id !== 'platformer' && BALANCE.studio.genres[id].tier === tier);
}

/** Game sizes that open at `tier`. */
export function sizesOpenedAt(tier: Tier): GameSize[] {
  return SIZE_IDS.filter((id) => id !== 'small' && BALANCE.studio.sizes[id].tier === tier);
}

/** Client types that start appearing at `tier` (DESIGN §14.3). */
export function clientTypesOpenedAt(tier: Tier): ClientType[] {
  return (Object.keys(BALANCE.clientTypes) as ClientType[]).filter((id) => id !== 'web' && BALANCE.clientTypes[id].tier === tier);
}

/** Rack sizes that open at `tier` (DESIGN §14.1). */
export function rackSizesOpenedAt(tier: Tier): number[] {
  return BALANCE.racks.sizes.filter((step) => step.tier === tier).map((step) => step.slots);
}

/** Server parts that open at `tier` (DESIGN §17.1), as 'High-Clock CPU'. */
export function partsOpenedAt(tier: Tier): string[] {
  const out: string[] = [];
  for (const slot of PART_SLOTS) for (const id of partIds(slot)) if (partDef(slot, id).tier === tier && partDef(slot, id).tier > 1) out.push(`${PART_LABEL[id]} ${PART_SLOT_LABEL[slot]}`);
  return out;
}

/** One line per kind of v0.3+ unlock at `tier`, for the toast and the Progress tab. */
export function v03UnlockLines(tier: Tier): string[] {
  const lines: string[] = [];
  const genres = genresOpenedAt(tier).map((id) => GENRE_LABEL[id]);
  if (genres.length) lines.push(`Game genre${genres.length > 1 ? 's' : ''}: ${genres.join(', ')}`);
  const sizes = sizesOpenedAt(tier).map((id) => SIZE_LABEL[id]);
  if (sizes.length) lines.push(`${sizes.join(' and ')} games`);
  const rackSizes = rackSizesOpenedAt(tier);
  if (rackSizes.length) lines.push(`Racks up to ${rackSizes.join(' and ')} slots`);
  const clients = clientTypesOpenedAt(tier).map((id) => CLIENT_LABEL[id]);
  if (clients.length) lines.push(`New clients: ${clients.join(', ')}`);
  const parts = partsOpenedAt(tier);
  if (parts.length) lines.push(`Server parts: ${parts.join(', ')}`);
  return lines;
}

/** Toast text for reaching `tier`: what the player just got. */
export function tierUpText(tier: Tier): string {
  const def = tierDef(tier);
  const prev = tierDef((tier - 1) as Tier);
  const parts = [`${def.slots} contract slots`];
  if (def.roomMaxCols > prev.roomMaxCols) parts.push(`room up to ${def.roomMaxCols} columns`);
  if (def.offerScale > prev.offerScale) parts.push('bigger clients');
  const lic = licencesOpenedAt(tier).map((id) => itemLabel(id));
  if (lic.length) parts.push(`licence${lic.length > 1 ? 's' : ''} for ${lic.join(' and ')}`);
  const ups = upgradesOpenedAt(tier).map((id) => UPGRADE_LABEL[id]);
  if (ups.length) parts.push(`upgrades: ${ups.join(', ')}`);
  for (const line of v03UnlockLines(tier)) parts.push(line.charAt(0).toLowerCase() + line.slice(1));
  return `${tierLabel(tier)}: ${parts.join(', ')}`;
}

/**
 * Runs in stepStats, after this tick's pay and reputation (no tick-order change, hard rule 6).
 * At most one tier per tick so each gets its own toast; tiers never go back down.
 */
export function stepTierUp(d: GameState, ctx: TickCtx): void {
  const next = nextTier(d);
  if (next === null || !goalsMet(d, next)) return;
  d.tier = next;
  ctx.events.push({ type: 'tierUp', tier: next });
  ctx.events.push({ type: 'toast', level: 'info', text: tierUpText(next) });
}

// ---- Licences and availability ----

export function licenceOf(item: ItemKind): LicenceId | null {
  return item in P.licences ? (item as LicenceId) : null;
}

export function hasLicence(s: GameState, id: LicenceId): boolean {
  return s.flags.unlockAll || s.licences.includes(id);
}

export type Availability = { ok: true } | { ok: false; reason: 'tier'; tier: Tier } | { ok: false; reason: 'licence'; cost: number };

/** Can the player build or rack `item` (ignoring cash)? Replaces v0.1's lifetime-earnings unlocks. */
export function availability(s: GameState, item: ItemKind): Availability {
  const id = licenceOf(item);
  if (id === null) return { ok: true };
  const def = P.licences[id];
  // Tier first: a licence kept by Patents still needs its tier on the new company (DESIGN §13.5).
  if (effectiveTier(s) < def.tier) return { ok: false, reason: 'tier', tier: def.tier as Tier };
  if (hasLicence(s, id)) return { ok: true };
  return { ok: false, reason: 'licence', cost: def.cost };
}

export function lockText(a: Availability): string {
  if (a.ok) return '';
  return a.reason === 'tier' ? `Reach ${tierLabel(a.tier)}` : `Licence ${formatMoney(a.cost)} · Progress tab`;
}

/** Why the licence can't be bought, or null. Read-only; drives the Progress tab buttons. */
export function buyLicenceError(s: GameState, id: LicenceId): string | null {
  const def = P.licences[id];
  if (hasLicence(s, id)) return 'Already licensed';
  if (effectiveTier(s) < def.tier) return `Reach ${tierLabel(def.tier as Tier)} first`;
  if (s.cash < def.cost) return `Not enough cash (${formatMoney(def.cost)} needed)`;
  return null;
}
