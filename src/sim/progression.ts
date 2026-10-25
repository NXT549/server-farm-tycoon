// v2.0 eras and tech from doing (DESIGN §25.1–25.2, decisions V15, RT1). Pure. Eras replace the v0.2
// company tiers (the index is still `tier`); tech learned from experience replaces licences.
import { BALANCE } from '../balance';
import { BUILD_DEFS, CLIENT_LABEL, GENRE_LABEL, PART_LABEL, PART_SLOT_LABEL, SERVER_LABEL, SIZE_LABEL, TECH_LABEL, UPGRADE_LABEL } from '../entities';
import { formatMoney } from '../format';
import { AUTOPILOT_IDS, GENRE_IDS, PART_SLOTS, SIZE_IDS, TECH_IDS, UPGRADE_IDS, kitUpTo, type ClientType, type EntityKind, type ExpId, type GameSize, type GameState, type Genre, type ItemKind, type LocationId, type ServerKind, type TechId, type Tier, type UpgradeId } from '../state';
import { MAX_TIER, effectiveTier, mods, partDef, partIds, tierDef } from './modifiers';
import type { TickCtx } from './tick';

export function eraName(tier: Tier): string {
  return tierDef(tier).name;
}

/** "Era 2 · Garage". */
export function eraLabel(tier: Tier): string {
  return `Era ${tier} · ${eraName(tier)}`;
}

export function itemLabel(item: ItemKind): string {
  return item in SERVER_LABEL ? SERVER_LABEL[item as ServerKind] : BUILD_DEFS[item as EntityKind].label;
}

// ---- Era goals (DESIGN §25.1) ----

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

export interface Goal {
  kind: GoalKind;
  label: string;
  need: number;
  have: number;
  met: boolean;
}

function goalHave(s: GameState, kind: GoalKind): number {
  switch (kind) {
    case 'peakPlayers':
      return s.exp.peakPlayers;
    case 'releases':
      return s.studio.releases;
    case 'attacks':
      return s.exp.attacks;
    case 'liveGames':
      return s.studio.games.length;
    case 'rep':
      return s.reputation;
    case 'sites':
      return s.sites.length;
    case 'autopilots':
      return AUTOPILOT_IDS.filter((id) => s.tech.includes(id) && s.company.autopilots[id]).length;
  }
}

/** What it takes to reach `tier`, besides the turning-point act (all goals required). Era 1 has none. */
export function tierGoals(s: GameState, tier: Tier): Goal[] {
  const goals = tierDef(tier).goals as Partial<Record<GoalKind, number>>;
  const mult = mods(s).goalMult;
  const out: Goal[] = [];
  for (const kind of GOAL_KINDS) {
    const base = goals[kind];
    if (base === undefined || base <= 0) continue;
    const need = Math.ceil(base * mult);
    const have = goalHave(s, kind);
    out.push({ kind, label: GOAL_LABEL[kind], need, have, met: have >= need });
  }
  return out;
}

export function goalsMet(s: GameState, tier: Tier): boolean {
  return tierGoals(s, tier).every((g) => g.met);
}

export function nextTier(s: GameState): Tier | null {
  return s.tier < MAX_TIER ? ((s.tier + 1) as Tier) : null;
}

/** The price of the act that moves the company into `tier`. */
export function moveCost(tier: Tier): number {
  return tierDef(tier).moveCost;
}

/** The era whose act opens your first remote site (DESIGN §25.5): its act needs a location. */
export function siteEra(tier: Tier): boolean {
  return BALANCE.tech.sites.era === tier;
}

/** Why the company can't move into the next era now, or null (DESIGN §25.1). */
export function advanceEraError(s: GameState, location?: LocationId): string | null {
  const next = nextTier(s);
  if (next === null) return 'Already in the last era';
  if (s.flags.betweenRuns || s.flags.gameOver) return 'No company running';
  const short = tierGoals(s, next).find((g) => !g.met);
  if (short) return `${short.label}: ${formatNumberPlain(Math.floor(short.have))} / ${formatNumberPlain(short.need)}`;
  const cost = moveCost(next);
  if (s.cash < cost) return `Not enough cash (${formatMoney(cost)} needed)`;
  if (siteEra(next) && (location === undefined || location === s.location || s.sites.some((x) => x.location === location))) return 'Pick where to open your second site (🌐 Network tab)';
  return null;
}

function formatNumberPlain(n: number): string {
  return n.toLocaleString('en-US');
}

/**
 * Moves the draft into the next era: pays the act, grows the room to the era's size and grants its kit.
 * The caller has checked advanceEraError. Entities keep their tiles; the floor grows around them.
 */
export function enterNextEra(d: GameState): Tier {
  const next = (d.tier + 1) as Tier;
  const def = tierDef(next);
  d.cash -= def.moveCost;
  d.tier = next;
  resizeRoom(d, Math.max(d.roomCols, def.cols), Math.max(d.roomRows, def.rows));
  for (const id of kitUpTo(next)) if (!d.tech.includes(id)) d.tech.push(id);
  // Anything from an earlier era you never ran into, the new place teaches you: nothing locks you out.
  for (const id of TECH_IDS) if (techDef(id).era < next && !d.tech.includes(id)) d.tech.push(id);
  // Patents (TE3): what the last company learned for this era is ready the day you arrive.
  for (const id of d.company.patents) if (techDef(id).era <= next && !d.tech.includes(id)) d.tech.push(id);
  // Handing over the keys (DESIGN §25.6): every autopilot runs for good.
  if (next >= BALANCE.automation.alwaysOnEra) for (const id of AUTOPILOT_IDS) if (d.tech.includes(id)) d.company.autopilots[id] = true;
  return next;
}

/** Grows the room to cols × rows; new floor starts at the location's ambient. Never shrinks. */
export function resizeRoom(d: GameState, cols: number, rows: number): void {
  if (cols === d.roomCols && rows === d.roomRows) return;
  const ambient = mods(d).ambient;
  const temps = new Array<number>(cols * rows).fill(ambient);
  for (let y = 0; y < Math.min(rows, d.roomRows); y++) for (let x = 0; x < Math.min(cols, d.roomCols); x++) temps[y * cols + x] = d.temps[y * d.roomCols + x] ?? ambient;
  d.roomCols = cols;
  d.roomRows = rows;
  d.temps = temps;
}

// ---- What each era opens (for its arrival note, the Handbook and the Company tab) ----

export function techOpenedAt(tier: Tier): TechId[] {
  return TECH_IDS.filter((id) => BALANCE.tech[id].era === tier);
}

export function upgradesOpenedAt(tier: Tier): UpgradeId[] {
  return UPGRADE_IDS.filter((id) => BALANCE.upgrades[id].tier === tier);
}

/** Game genres that open at `tier` (DESIGN §23.2). */
export function genresOpenedAt(tier: Tier): Genre[] {
  return GENRE_IDS.filter((id) => BALANCE.studio.genres[id].tier === tier && BALANCE.studio.genres[id].tier > 1);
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

/** One line per kind of unlock at `tier`, for the arrival note and the Company tab. */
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

/** The note for arriving in `tier`: what the player just got. */
export function tierUpText(tier: Tier): string {
  const def = tierDef(tier);
  const prev = tierDef((tier - 1) as Tier);
  const parts = [`${def.slots} contract slots`];
  if (def.mainsW > prev.mainsW) parts.push(`a ${def.mainsW.toLocaleString('en-US')}W power feed`);
  if (def.roomMaxCols > prev.roomMaxCols) parts.push(`room up to ${def.roomMaxCols} columns`);
  if (def.offerScale > prev.offerScale) parts.push('bigger clients');
  const kit = techOpenedAt(tier).filter((id) => BALANCE.tech[id].exp === 'kit').map((id) => TECH_LABEL[id]);
  if (kit.length) parts.push(kit.join(', '));
  const ups = upgradesOpenedAt(tier).map((id) => UPGRADE_LABEL[id]);
  if (ups.length) parts.push(`improvements: ${ups.join(', ')}`);
  for (const line of v03UnlockLines(tier)) parts.push(line.charAt(0).toLowerCase() + line.slice(1));
  return `${eraLabel(tier)}: ${parts.join(', ')}`;
}

// ---- Tech from doing (DESIGN §25.2, decision RT1) ----

export interface TechDef {
  era: number;
  exp: ExpId | 'kit';
  need: number;
}

export function techDef(id: TechId): TechDef {
  return BALANCE.tech[id] as TechDef;
}

/** Learned (or debug "Unlock all"). It can still need its era. */
export function hasTech(s: GameState, id: TechId): boolean {
  return s.flags.unlockAll || s.tech.includes(id);
}

/**
 * Usable now. Learned tech is always usable: it can only be learned once its era is reached (or kept
 * by Patents into a new company, DESIGN §25.10).
 */
export function techReady(s: GameState, id: TechId): boolean {
  return hasTech(s, id);
}

/** Progress toward learning a tech: experience have / need (kit techs: 0 / 0). */
export function techProgress(s: GameState, id: TechId): { have: number; need: number } {
  const def = techDef(id);
  if (def.exp === 'kit') return { have: 0, need: 0 };
  return { have: Math.min(def.need, s.exp[def.exp]), need: def.need };
}

/** Can this tech be learned from experience now (not yet learned, not a kit, its era reached)? */
function learnable(s: GameState, id: TechId): boolean {
  const def = techDef(id);
  return def.exp !== 'kit' && !s.tech.includes(id) && effectiveTier(s) >= def.era;
}

/**
 * The closest breakthroughs: unlearned, non-kit techs of this era or the next (experience before an
 * era counts), most progress first. For the Company tab and the dock's 💡 slots.
 */
export function nextBreakthroughs(s: GameState, n: number): TechId[] {
  const tier = effectiveTier(s);
  const open = TECH_IDS.filter((id) => techDef(id).exp !== 'kit' && !s.tech.includes(id) && techDef(id).era <= tier + 1);
  open.sort((a, b) => {
    const pa = techProgress(s, a);
    const pb = techProgress(s, b);
    return pb.have / pb.need - pa.have / pa.need;
  });
  return open.slice(0, n);
}

/**
 * Runs in stepStats (where tier-ups ran, no tick-order change): every tech whose era is reached and
 * whose experience is met is learned, with a 💡 note. Experience before the era counts.
 */
export function stepDiscoveries(d: GameState, ctx: TickCtx): void {
  for (const id of TECH_IDS) {
    if (!learnable(d, id)) continue;
    const def = techDef(id);
    if (def.exp === 'kit' || d.exp[def.exp] < def.need) continue;
    d.tech.push(id);
    ctx.events.push({ type: 'breakthrough', tech: id });
    ctx.events.push({ type: 'toast', level: 'info', text: `💡 Breakthrough: ${TECH_LABEL[id]}` });
  }
}

/** Experience counters are monotonic; peaks keep the highest value seen. */
export function addExp(d: GameState, id: ExpId, amount: number): void {
  if (amount > 0) d.exp[id] += amount;
}

export function notePeak(d: GameState, id: ExpId, value: number): void {
  if (value > d.exp[id]) d.exp[id] = value;
}

// ---- Availability ----

/** The tech an item needs, or null for items anyone can build. */
export function techOf(item: ItemKind): TechId | null {
  return item in BALANCE.tech ? (item as TechId) : null;
}

export type Availability = { ok: true } | { ok: false; reason: 'era'; tier: Tier } | { ok: false; reason: 'tech'; tech: TechId };

/** Can the player build or rack `item` (ignoring cash)? Learned is usable; otherwise its era, then the tech (DESIGN §25.2). */
export function availability(s: GameState, item: ItemKind): Availability {
  const id = techOf(item);
  if (id === null || hasTech(s, id)) return { ok: true };
  const def = techDef(id);
  if (effectiveTier(s) < def.era) return { ok: false, reason: 'era', tier: def.era as Tier };
  return { ok: false, reason: 'tech', tech: id };
}

export function lockText(a: Availability): string {
  if (a.ok) return '';
  return a.reason === 'era' ? `Reach ${eraLabel(a.tier)}` : `Not learned yet · ${techHint(a.tech)}`;
}

/** How a tech is learned, in plain words. */
export function techHint(id: TechId): string {
  const def = techDef(id);
  if (def.exp === 'kit') return `Comes with ${eraLabel(def.era as Tier)}`;
  return EXP_HINT[def.exp](def.need);
}

const n = (x: number) => x.toLocaleString('en-US');

/** "How to learn it" lines, by experience counter (the voice lives in TECH_LESSON). */
export const EXP_HINT: Record<ExpId, (need: number) => string> = {
  overloads: (need) => `Run at ${Math.round(BALANCE.power.strainShare * 100)}% of your power capacity or more (${n(need)} hours)`,
  hotHours: (need) => `Run servers hot, above ${BALANCE.heat.warn}°C (${n(need)} server-hours)`,
  flickers: () => 'Get hit by a power flicker',
  attacks: () => 'Weather a DDoS attack',
  computeHours: (need) => `Deliver ${n(need)} compute-hours`,
  peakTariffHours: (need) => `Pay the evening peak price (${n(need)} hours)`,
  batteries: () => 'Build a Battery Bank',
  peakPlayers: (need) => `Reach ${n(need)} players online at once`,
  playerHours: (need) => `Serve ${n(need)} player-hours`,
  releases: (need) => `Ship ${n(need)} releases`,
  fixes: (need) => `Repair or service ${n(need)} servers`,
  events: (need) => `Run ${n(need)} live events`,
};

/** v2.0 an Improvement can also need a tech (DESIGN §25.10): Rooftop Solar, Traffic Filtering. */
export function upgradeTech(id: UpgradeId): TechId | null {
  return (BALANCE.upgradeTech[id] as TechId | undefined) ?? null;
}
