// The Founder Skill Tree screen's view-model (rebuild step 8.9, DESIGN §17.2, §19.1): the tree's geometry, the
// selected skill's card, where to found the next company, and the header for a sale or a bankruptcy. Pure. Ported
// from src/render/screens.ts (treeSvg, nodeCard, locationPicker, renderSkillTree); the reveal after a sale and the
// burst on a buy are drawn with the cinematics (9.3). V21: drawn the Windows 98 way, at one CSS pixel per unit so the
// icons stay crisp: each skill a toolbar button round its 32×32 icon, the links square-cornered like a tree view's.
import { BALANCE, LOCATION_IDS, PERK_IDS, TREE, perkParent, type Branch, type LocationId, type PerkId } from '../../content/index';
import { check, type Game } from '../../core/index';
import { perkReachable, salePoints } from '../../core/queries/company';
import { perkPrice } from '../../core/queries/prices';
import { reasonText } from '../text/en';
import { formatMoney } from '../text/format';
import type { IconId } from '../icons/index';
import { LOCATION_ICON_ID, PERK_ICON } from '../icons/maps';
import { LOCATION_BLURB, LOCATION_LABEL, PERK_LABEL, locationEffects, perkEffect } from '../text/labels';

/** Tree layout in grid units: four branches of two columns under the root. */
const POS: Record<PerkId, [number, number]> = {
  seed: [0.5, 1], investors: [0, 2], bulkDeals: [1, 2], ventureFund: [0, 3], goldenParachute: [0, 4],
  grid: [2.5, 1], greenEnergy: [2, 2], prefab: [3, 2], siliconPartners: [2, 3], coolingResearch: [3, 3],
  brand: [4.5, 1], fastTrack: [4, 2], office: [5, 2], patents: [4, 3], slaGrace: [5, 3],
  autoMaint: [6.5, 1], hardened: [6, 2], insurance: [7, 2], headStart: [6, 3],
};
const ROOT: [number, number] = [3.5, 0];
export const BRANCH_LABEL: Record<Branch, string> = { capital: 'Capital', infra: 'Infrastructure', reputation: 'Reputation', ops: 'Operations' };
const BRANCHES: readonly Branch[] = ['capital', 'infra', 'reputation', 'ops'];
export const TREE_W = 800;
export const TREE_H = 372;
/** A skill's button: a 32×32 icon in a two-pixel bevel. */
export const NODE = 36;
// Grid units to CSS pixels (layout).
const X0 = 52;
const DX = 99;
const Y0 = 24;
const DY = 78;
const LVL_H = 17; // a button's level (0/5) under it: its links start below that
const BUS = 4; // and turn to run across this far further down
const LABEL_DX = 7; // a branch's name sits beside the line down to its first skill
const LABEL_LIFT = 8;
const px = (x: number): number => Math.round(X0 + x * DX);
const py = (y: number): number => Math.round(Y0 + y * DY);

export type NodeState = 'locked' | 'open' | 'afford' | 'owned' | 'maxed';

/** What a node looks like: maxed, buyable now, owned, reachable, or locked behind its parent. */
export function nodeState(g: Game, id: PerkId): NodeState {
  const level = g.profile.perks[id];
  if (level >= BALANCE.perks[id].max) return 'maxed';
  if (check(g, { t: 'perk.buy', id }) === null) return 'afford';
  if (level > 0) return 'owned';
  return perkReachable(g, id) ? 'open' : 'locked';
}

export interface LinkVM {
  id: PerkId;
  branch: Branch;
  lit: boolean;
  d: string;
}

export interface NodeVM {
  id: PerkId;
  branch: Branch;
  state: NodeState;
  /** At least one level bought: the button shows pressed in, whatever else it is. */
  bought: boolean;
  selected: boolean;
  x: number;
  y: number;
  icon: IconId;
  level: string;
  title: string;
}

export interface NodeCardVM {
  id: PerkId;
  branch: Branch;
  branchLabel: string;
  icon: IconId;
  title: string;
  pips: string;
  now: string;
  next: string | null;
  need: string | null;
  /** Null when maxed. */
  buy: { label: string; off: boolean; title: string } | null;
}

export interface LocationVM {
  id: LocationId;
  icon: IconId;
  name: string;
  visited: boolean;
  picked: boolean;
  effects: string;
  blurb: string;
}

export interface TreeVM {
  /** A sale earns ◆; a bankruptcy earns none. */
  head: { k: 'sold'; earned: number; lifetime: string } | { k: 'bankrupt' };
  points: number;
  links: LinkVM[];
  heads: { branch: Branch; label: string; x: number; y: number }[];
  root: { x: number; y: number };
  nodes: NodeVM[];
  card: NodeCardVM;
  locations: LocationVM[];
  found: string;
}

function cardVM(g: Game, id: PerkId): NodeCardVM {
  const def = BALANCE.perks[id];
  const level = g.profile.perks[id];
  const maxed = level >= def.max;
  const parent = perkParent(id);
  const cmd = { t: 'perk.buy', id } as const;
  const reason = check(g, cmd);
  return {
    id,
    branch: TREE[id].branch,
    branchLabel: BRANCH_LABEL[TREE[id].branch],
    icon: PERK_ICON[id],
    title: PERK_LABEL[id],
    pips: Array.from({ length: def.max }, (_, i) => (i < level ? '●' : '○')).join(''),
    now: level ? perkEffect(id, level) : 'not bought',
    next: maxed ? null : perkEffect(id, level + 1),
    need: parent && !perkReachable(g, id) ? `Needs ${PERK_LABEL[parent]} first` : null,
    buy: maxed ? null : { label: `Buy level ${level + 1} · ◆ ${perkPrice(g, id)}`, off: reason !== null, title: reason ? reasonText(reason, cmd.t) : 'Buy the next level' },
  };
}

/** `selected`: the skill the player clicked, or null for the first one they can buy (else Seed Funding). */
export function treeVM(g: Game, selected: PerkId | null, location: LocationId): TreeVM {
  const p = g.profile;
  const sel = selected ?? PERK_IDS.find((id) => check(g, { t: 'perk.buy', id }) === null) ?? 'seed';
  const links = PERK_IDS.map((id): LinkVM => {
    const parent = perkParent(id);
    const [x1, y1] = parent ? POS[parent] : ROOT;
    const [x2, y2] = POS[id];
    const a = { x: px(x1), y: py(y1) };
    const b = { x: px(x2), y: py(y2) };
    const from = a.y + NODE / 2 + (parent ? LVL_H : 0); // the root has no level under it
    return { id, branch: TREE[id].branch, lit: parent === null || p.perks[parent] > 0, d: `M${a.x},${from} V${from + BUS} H${b.x} V${b.y - NODE / 2}` };
  });
  const nodes = PERK_IDS.map((id): NodeVM => {
    const level = p.perks[id];
    return {
      id,
      branch: TREE[id].branch,
      state: nodeState(g, id),
      bought: level > 0,
      selected: sel === id,
      x: px(POS[id][0]),
      y: py(POS[id][1]),
      icon: PERK_ICON[id],
      level: `${level}/${BALANCE.perks[id].max}`,
      title: `${PERK_LABEL[id]}: ${perkEffect(id, Math.max(1, level))}`,
    };
  });
  return {
    head: g.world.status === 'bankrupt' ? { k: 'bankrupt' } : { k: 'sold', earned: salePoints(g), lifetime: formatMoney(g.world.lifetimeEarnings) },
    points: p.founderPoints,
    links,
    heads: BRANCHES.map((b, i) => ({ branch: b, label: BRANCH_LABEL[b], x: px(i * 2 + 0.5) + LABEL_DX, y: py(1) - NODE / 2 - LABEL_LIFT })),
    root: { x: px(ROOT[0]), y: py(ROOT[1]) },
    nodes,
    card: cardVM(g, sel),
    locations: LOCATION_IDS.map((id) => ({
      id,
      icon: LOCATION_ICON_ID[id],
      name: LOCATION_LABEL[id],
      visited: p.locations.includes(id),
      picked: location === id,
      effects: locationEffects(id).join(' · '),
      blurb: LOCATION_BLURB[id],
    })),
    found: `Found company #${p.runs + 1} in ${LOCATION_LABEL[location]}`,
  };
}
