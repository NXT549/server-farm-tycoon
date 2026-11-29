// Remote sites, read-only (decision SI1): capacity in other climates that copies HQ's blueprint,
// hosts a game, widens every game's reach and wears with its climate. Ported from src/sim/sites.ts;
// the running cost joins it with the costs step (rebuild step 3.6).
import { BALANCE, LOCATION_IDS, type InfraId, type LocationId } from '../../content/index';
import { derive } from '../derived/index';
import type { Mods } from '../derived/mods';
import type { Game, LiveGame, Site, World } from '../types/index';
import { electricityRate } from './energy';
import { placedStats } from './stats';
import { pledgeMult } from './story';

const SI = BALANCE.sites;

/** The location's outside air, °C. */
export function siteAmbient(location: LocationId): number {
  return BALANCE.heat.ambient + BALANCE.locations[location].ambientDelta;
}

/** Power overhead for cooling in this climate: 1 in the cold, more the hotter the air. */
export function sitePue(location: LocationId): number {
  return 1 + SI.puePerDegree * Math.max(0, siteAmbient(location) - SI.pueFrom);
}

/** How fast a site wears in this climate: heat is hard on hardware. */
export function siteWearMult(location: LocationId): number {
  return Math.max(SI.wearMin, 1 + SI.wearPerDegree * (siteAmbient(location) - BALANCE.heat.ambient));
}

/** Compute a site gives right now: modules × compute per module, less what its wear costs. */
export function siteCompute(site: Pick<Site, 'modules' | 'health'>): number {
  return site.modules * SI.computePerModule * (SI.healthFloor + (1 - SI.healthFloor) * site.health);
}

/** Watts a site draws: its compute at the blueprint's watts per compute, times the climate's overhead. */
export function siteWatts(site: Pick<Site, 'modules' | 'wattsPerCompute' | 'location'>): number {
  return site.modules * SI.computePerModule * site.wattsPerCompute * sitePue(site.location);
}

/** $ an hour to run a site at its location's power price (energy deals, skills and the green pledge apply). */
export function siteCostPerHour(w: World, site: Site, m: Mods): number {
  // electricityRate already holds HQ's location price, so it is taken out before the site's goes in.
  return ((siteWatts(site) * electricityRate(m)) / BALANCE.locations[w.location].electricityMult) * BALANCE.locations[site.location].electricityMult * pledgeMult(w);
}

/** HQ's watts per compute now, from its online servers: what a new site copies. */
export function hqBlueprint(g: Game, m: Mods = derive(g).mods): number {
  let watts = 0;
  let compute = 0;
  for (const { server, rack } of derive(g).servers) {
    if (server.status !== 'online') continue;
    const st = placedStats(server.kind, rack, m);
    watts += st.watts;
    compute += st.compute;
  }
  return compute > 0 ? watts / compute : SI.defaultWattsPerCompute;
}

/** Locations a site can open in: not HQ's, not one already taken. */
export function openLocations(w: World): LocationId[] {
  return LOCATION_IDS.filter((id) => id !== w.location && !w.sites.some((x) => x.location === id));
}

/** The next site's price: it grows with every site you already run. */
export function siteOpenCost(w: World): number {
  return Math.round(SI.openCost * SI.openGrowth ** w.sites.length);
}

/** The next module's price at a site. */
export function moduleCost(site: Pick<Site, 'modules'>): number {
  return Math.round(SI.moduleCost * SI.moduleGrowth ** (site.modules - 1));
}

/** What servicing a site back to full health costs. */
export function siteServiceCost(site: Pick<Site, 'modules' | 'health'>): number {
  return Math.round(site.modules * SI.serviceCostPerModule * (1 - site.health));
}

/**
 * Every game's audience grows with each remote site: players far away get a good ping. Projects on the globe
 * (M96, DESIGN §27.8.4) multiply what the sites add (site reach), and Edge Caches the whole of it. `built` is for
 * the Network program's Without / With table.
 */
export function reachMult(w: World, built: readonly InfraId[] = w.infra.built): number {
  let siteReach = 1;
  let audience = 1;
  for (const id of built) {
    siteReach *= BALANCE.infra[id].siteReach;
    audience *= BALANCE.infra[id].audience;
  }
  return (1 + SI.reachPerSite * w.sites.length * siteReach) * audience;
}

/** Compute every site hosting this game adds to it. */
export function siteCapacityFor(w: World, game: Pick<LiveGame, 'id'>): number {
  let total = 0;
  for (const site of w.sites) if (site.host === game.id) total += siteCompute(site);
  return total;
}
