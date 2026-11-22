// Era, goal and tech wording (rebuild step 7.2): "Era 2 · Garage", what a goal is called, how a tech is learned,
// and the note for arriving in an era. Moved from src/sim/progression.ts; numbers come from BALANCE.
import {
  BALANCE, CLIENT_TYPES, GENRE_IDS, PART_SLOTS, SIZE_IDS, TECH_IDS, UPGRADE_IDS,
  type CpuId, type EraId, type ExpId, type TechId,
} from '../../content/index';
import { formatPlain } from './format';
import { CLIENT_LABEL, GENRE_LABEL, PART_LABEL, PART_SLOT_LABEL, SIZE_LABEL, TECH_LABEL, UPGRADE_LABEL } from './labels';

const PERCENT = 100;

export function eraName(era: EraId): string {
  const def = BALANCE.progression.eras[era - 1];
  if (!def) throw new Error(`No era ${era}`);
  return def.name;
}

/** "Era 2 · Garage". */
export function eraLabel(era: EraId): string {
  return `Era ${era} · ${eraName(era)}`;
}

export type GoalKind = 'peakPlayers' | 'releases' | 'attacks' | 'liveGames' | 'rep' | 'sites' | 'autopilots';

export const GOAL_KINDS: readonly GoalKind[] = ['peakPlayers', 'releases', 'attacks', 'liveGames', 'rep', 'sites', 'autopilots'];

export const GOAL_LABEL: Record<GoalKind, string> = {
  peakPlayers: 'Peak players online',
  releases: 'Releases',
  attacks: 'DDoS attacks weathered',
  liveGames: 'Live games at once',
  rep: 'Reputation',
  sites: 'Remote sites',
  autopilots: 'Autopilots learned and on',
};

/** "How to learn it" lines, by experience counter (the voice lives in TECH_LESSON). */
export const EXP_HINT: Record<ExpId, (need: number) => string> = {
  overloads: (need) => `Run at ${Math.round(BALANCE.power.strainShare * PERCENT)}% of your power capacity or more (${formatPlain(need)} hours)`,
  hotHours: (need) => `Run servers hot, above ${BALANCE.heat.warn}°C (${formatPlain(need)} server-hours)`,
  flickers: () => 'Get hit by a power flicker',
  attacks: () => 'Weather a DDoS attack',
  computeHours: (need) => `Deliver ${formatPlain(need)} compute-hours`,
  peakTariffHours: (need) => `Pay the evening peak price (${formatPlain(need)} hours)`,
  batteries: () => 'Build a Battery Bank',
  peakPlayers: (need) => `Reach ${formatPlain(need)} players online at once`,
  playerHours: (need) => `Serve ${formatPlain(need)} player-hours`,
  releases: (need) => `Ship ${formatPlain(need)} releases`,
  fixes: (need) => `Repair or service ${formatPlain(need)} servers`,
  events: (need) => `Run ${formatPlain(need)} live events`,
};

/** How a tech is learned, in plain words. */
export function techHint(id: TechId): string {
  const def = BALANCE.tech[id];
  if (def.exp === 'kit') return `Comes with ${eraLabel(def.era as EraId)}`;
  return EXP_HINT[def.exp](def.need);
}

/** "Reach Era 2 · Garage", or "Not learned yet · how". The text after `Item: ` when something is locked. */
export function lockText(era: EraId | null, tech: TechId | null): string {
  if (era !== null) return `Reach ${eraLabel(era)}`;
  return tech !== null ? `Not learned yet · ${techHint(tech)}` : '';
}

const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** One line per kind of unlock at `era`, for the arrival note and the Company tab. */
export function unlockLines(era: EraId): string[] {
  const lines: string[] = [];
  const genres = GENRE_IDS.filter((id) => BALANCE.studio.genres[id].tier === era && era > 1).map((id) => GENRE_LABEL[id]);
  if (genres.length) lines.push(`Game genre${genres.length > 1 ? 's' : ''}: ${genres.join(', ')}`);
  const sizes = SIZE_IDS.filter((id) => id !== 'small' && BALANCE.studio.sizes[id].tier === era).map((id) => SIZE_LABEL[id]);
  if (sizes.length) lines.push(`${sizes.join(' and ')} games`);
  const rackSizes = BALANCE.racks.sizes.filter((step) => step.tier === era).map((step) => step.slots);
  if (rackSizes.length) lines.push(`Racks up to ${rackSizes.join(' and ')} slots`);
  const clients = CLIENT_TYPES.filter((id) => id !== 'web' && BALANCE.clientTypes[id].tier === era).map((id) => CLIENT_LABEL[id]);
  if (clients.length) lines.push(`New clients: ${clients.join(', ')}`);
  const parts: string[] = [];
  for (const slot of PART_SLOTS) {
    const table = BALANCE.parts[slot] as Record<string, { tier: number }>;
    for (const id of Object.keys(table)) if (table[id]?.tier === era && era > 1) parts.push(`${PART_LABEL[id as CpuId]} ${PART_SLOT_LABEL[slot]}`);
  }
  if (parts.length) lines.push(`Server parts: ${parts.join(', ')}`);
  return lines;
}

/** The note for arriving in `era`: what the player just got. */
export function arrivalText(era: EraId): string {
  const def = BALANCE.progression.eras[era - 1];
  const prev = BALANCE.progression.eras[era - 2];
  if (!def || !prev) throw new Error(`No era ${era}`);
  const parts = [`${def.slots} contract slots`];
  if (def.mainsW > prev.mainsW) parts.push(`a ${formatPlain(def.mainsW)}W power feed`);
  if (def.roomMaxCols > prev.roomMaxCols) parts.push(`room up to ${def.roomMaxCols} columns`);
  if (def.offerScale > prev.offerScale) parts.push('bigger clients');
  const kit = TECH_IDS.filter((id) => BALANCE.tech[id].era === era && BALANCE.tech[id].exp === 'kit').map((id) => TECH_LABEL[id]);
  if (kit.length) parts.push(kit.join(', '));
  const ups = UPGRADE_IDS.filter((id) => BALANCE.upgrades[id].tier === era).map((id) => UPGRADE_LABEL[id]);
  if (ups.length) parts.push(`improvements: ${ups.join(', ')}`);
  for (const line of unlockLines(era)) parts.push(lower(line));
  return `${eraLabel(era)}: ${parts.join(', ')}`;
}
