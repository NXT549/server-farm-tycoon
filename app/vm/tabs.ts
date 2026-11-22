// The side panel's tab strip (rebuild step 8.1): which tabs exist, their labels and the dot that says
// something there wants the player (DESIGN §25.9). Ported from src/render/ui.ts renderTabs.
import { BALANCE } from '../../content/index';
import { derive, effectiveEra, type Game } from '../../core/index';
import { allocate } from '../../core/queries/contracts';
import { nextEra } from '../../core/queries/goals';
import { siteEra } from '../../core/queries/progressionActs';
import { progressOf } from '../../core/queries/studio';
import type { Tab } from '../view/state';
import { moveReason } from './hud';
import { networkNeedsYou } from './network';

export interface TabVM {
  tab: Tab;
  label: string;
  dot: '' | 'on' | 'bad';
}

/** "Side gigs" until the Data Hall, then "Clients". */
export function gigsName(g: Game): string {
  return effectiveEra(g.world) <= 2 ? 'Side gigs' : 'Clients';
}

/** The Network tab shows from its era, and one era early so the act that opens it has a place to go. */
export function networkVisible(g: Game): boolean {
  const next = nextEra(g.world);
  return effectiveEra(g.world) >= BALANCE.tech.sites.era || (next !== null && siteEra(next));
}

/** Something in the Company tab wants the player: a Founder's Call is waiting, or the move is ready. */
export function companyNeedsYou(g: Game): boolean {
  const next = nextEra(g.world);
  return g.world.story.call !== null || (next !== null && moveReason(g, next) === null);
}

export function tabsVM(g: Game): TabVM[] {
  const w = g.world;
  const ready = w.studio.projects.some((p) => progressOf(p) >= 1);
  const lag = w.studio.games.some((x) => x.launchTicks === 0 && x.served < 1);
  const alloc = allocate(g);
  const gigOpen = w.contracts.active.length < derive(g).mods.slots && w.contracts.offers.some((o) => o.compute <= alloc.available - alloc.used);
  const list: TabVM[] = [
    { tab: 'studio', label: '🎮 Studio', dot: lag ? 'bad' : ready ? 'on' : '' },
    { tab: 'gigs', label: `🤝 ${gigsName(g)}`, dot: gigOpen ? 'on' : '' },
    { tab: 'company', label: '🏢 Company', dot: companyNeedsYou(g) ? 'on' : '' },
  ];
  if (networkVisible(g)) list.push({ tab: 'network', label: '🌐 Network', dot: networkNeedsYou(g) ? 'on' : '' });
  return list;
}
