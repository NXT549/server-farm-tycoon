// v2.0 remote sites (DESIGN §25.5): capacity in other climates that copies HQ's blueprint, hosts a
// game, widens every game's reach and wears down with its climate. Pure. Running costs run in the
// costs step and wear in the timers step (decision TK1).
import { BALANCE } from '../balance';
import { LOCATION_IDS, allServers, type GameState, type LiveGame, type LocationId, type Site } from '../state';
import { mods, placedStats, type Mods } from './modifiers';
import { electricityRate } from './energy';
import { pledgeMult } from './story';
import type { TickCtx } from './tick';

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

/** $ an hour to run a site at its location's power price (the energy deals and skills apply). */
export function siteCostPerHour(s: GameState, site: Site, m: Mods = mods(s)): number {
  // The green pledge (a Founder's Call, DESIGN §25.7) keeps every site cheaper for good.
  return ((siteWatts(site) * electricityRate(m)) / BALANCE.locations[s.location].electricityMult) * BALANCE.locations[site.location].electricityMult * pledgeMult(s);
}

/** HQ's watts per compute now, from its online servers: what a new site copies (DESIGN §25.5). */
export function hqBlueprint(s: GameState, m: Mods = mods(s)): number {
  let watts = 0;
  let compute = 0;
  for (const { server, rack } of allServers(s)) {
    if (server.status !== 'online') continue;
    const st = placedStats(s, server.kind, rack, m);
    watts += st.watts;
    compute += st.compute;
  }
  return compute > 0 ? watts / compute : SI.defaultWattsPerCompute;
}

/** Locations a site can open in: not HQ's, not one already taken. */
export function openLocations(s: GameState): LocationId[] {
  return LOCATION_IDS.filter((id) => id !== s.location && !s.sites.some((x) => x.location === id));
}

/** The next site's price: it grows with every site you already run. */
export function siteOpenCost(s: GameState): number {
  return Math.round(SI.openCost * SI.openGrowth ** s.sites.length);
}

/** The next module's price at a site. */
export function moduleCost(site: Pick<Site, 'modules'>): number {
  return Math.round(SI.moduleCost * SI.moduleGrowth ** (site.modules - 1));
}

/** What servicing a site back to full health costs. */
export function siteServiceCost(site: Pick<Site, 'modules' | 'health'>): number {
  return Math.round(site.modules * SI.serviceCostPerModule * (1 - site.health));
}

/** Every game's audience grows with each remote site: players far away get a good ping (DESIGN §25.5). */
export function reachMult(s: GameState): number {
  return 1 + SI.reachPerSite * s.sites.length;
}

/** Compute every site hosting this game adds to it. */
export function siteCapacityFor(s: GameState, game: Pick<LiveGame, 'id'>): number {
  let total = 0;
  for (const site of s.sites) if (site.host === game.id) total += siteCompute(site);
  return total;
}

/** A new site on a draft (the caller checked the location and paid). */
export function addSite(d: GameState, location: LocationId): Site {
  const site: Site = { id: d.nextId++, location, modules: 1, health: 1, host: null, wattsPerCompute: hqBlueprint(d), openedAt: d.tick };
  d.sites.push(site);
  return site;
}

/**
 * Costs step, after HQ's bill: the sites' power bills. They join the hour's bill (energy.lastBill), so
 * anything that budgets from it (the autopilots' reserve) counts them. Cash only: lifetime never goes down.
 */
export function stepSiteCosts(d: GameState, ctx: TickCtx): void {
  let bill = 0;
  for (const site of d.sites) bill += siteCostPerHour(d, site, ctx.mods);
  d.cash -= bill;
  d.energy.lastBill += bill;
}

/** Timers step: sites wear with their climate; a game that is gone frees its site. */
export function stepSiteWear(d: GameState): void {
  for (const site of d.sites) {
    site.health = Math.max(0, site.health - SI.wearPerTick * siteWearMult(site.location));
    if (site.host !== null && !d.studio.games.some((g) => g.id === site.host)) site.host = null;
  }
}
