// A new remote site (decision SI1). The caller checked the location and paid. It copies HQ's watts
// per compute as its blueprint. Shared by the era move that opens the second site and the open
// command. Ported from src/sim/sites.ts (addSite).
import type { LocationId } from '../../content/index';
import { hqBlueprint } from '../queries/sites';
import type { Game, Site } from '../types/index';

export function addSite(g: Game, location: LocationId): Site {
  const w = g.world;
  const site: Site = { id: w.nextId++, location, modules: 1, health: 1, host: null, wattsPerCompute: hqBlueprint(g), openedAt: w.tick };
  w.sites.push(site);
  return site;
}
