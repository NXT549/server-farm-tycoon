// The Founder Skill Tree (DESIGN §17.2, decision ST1): the Founder Perks arranged as a tree. Pure.
// A node can be bought once its parent has at least one level; root children need nothing.
// Levels bought before the tree existed are kept even if their parent is empty (grandfathered).
import { PERK_IDS, type GameState, type PerkId } from '../state';

export type Branch = 'capital' | 'infra' | 'reputation' | 'ops';

export interface TreeNode {
  id: PerkId;
  /** null = a child of the free root. */
  parent: PerkId | null;
  branch: Branch;
}

export const TREE: Readonly<Record<PerkId, TreeNode>> = {
  seed: { id: 'seed', parent: null, branch: 'capital' },
  investors: { id: 'investors', parent: 'seed', branch: 'capital' },
  bulkDeals: { id: 'bulkDeals', parent: 'seed', branch: 'capital' },
  ventureFund: { id: 'ventureFund', parent: 'investors', branch: 'capital' },
  goldenParachute: { id: 'goldenParachute', parent: 'ventureFund', branch: 'capital' },
  grid: { id: 'grid', parent: null, branch: 'infra' },
  greenEnergy: { id: 'greenEnergy', parent: 'grid', branch: 'infra' },
  prefab: { id: 'prefab', parent: 'grid', branch: 'infra' },
  siliconPartners: { id: 'siliconPartners', parent: 'greenEnergy', branch: 'infra' },
  coolingResearch: { id: 'coolingResearch', parent: 'prefab', branch: 'infra' },
  brand: { id: 'brand', parent: null, branch: 'reputation' },
  fastTrack: { id: 'fastTrack', parent: 'brand', branch: 'reputation' },
  office: { id: 'office', parent: 'brand', branch: 'reputation' },
  patents: { id: 'patents', parent: 'fastTrack', branch: 'reputation' },
  slaGrace: { id: 'slaGrace', parent: 'office', branch: 'reputation' },
  autoMaint: { id: 'autoMaint', parent: null, branch: 'ops' },
  hardened: { id: 'hardened', parent: 'autoMaint', branch: 'ops' },
  insurance: { id: 'insurance', parent: 'autoMaint', branch: 'ops' },
  headStart: { id: 'headStart', parent: 'hardened', branch: 'ops' },
};

/** The node's parent, or null for a root child. */
export function perkParent(id: PerkId): PerkId | null {
  return TREE[id].parent;
}

/** Whether the tree lets you buy (more of) this node: its parent has a level. */
export function perkReachable(s: GameState, id: PerkId): boolean {
  const parent = perkParent(id);
  return parent === null || s.meta.perks[parent] > 0;
}

/** Children of a node (root = null), in PERK_IDS order. */
export function perkChildren(id: PerkId | null): PerkId[] {
  return PERK_IDS.filter((c) => TREE[c].parent === id);
}
