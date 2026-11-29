// The Network tab's view-model (rebuild step 8.8, DESIGN §25.5): your remote sites, what they host, and where you
// can open the next one. Pure: it reads the Game and returns plain data; every button carries the command it sends.
// Ported from src/render/network.ts (the panel half; the Network map is drawn in Phase 9.3).
import { BALANCE, type EraId, type LocationId } from '../../content/index';
import { derive, effectiveEra, eraDef, type Game, type Site } from '../../core/index';
import { nextEra } from '../../core/queries/goals';
import { moveCost, siteEra } from '../../core/queries/progressionActs';
import { moduleCost, openLocations, reachMult, siteAmbient, siteCompute, siteCostPerHour, siteOpenCost, sitePue, siteServiceCost } from '../../core/queries/sites';
import { formatMoney, formatNumber } from '../text/format';
import type { IconId } from '../icons/index';
import { LOCATION_ICON_ID } from '../icons/maps';
import { LOCATION_BLURB, LOCATION_LABEL } from '../text/labels';
import { buttonFor, type ButtonVM, type ChipVM } from './buttons';
import type { Tone } from './studio';

const PERCENT = 100;
const WORN = 0.5; // health below this: the site needs a crew (and the tab's dot)
const TIRED = 0.75; // health below this: a warning colour

export interface SiteVM {
  id: number;
  icon: IconId;
  title: string;
  cost: string;
  compute: string;
  modules: number;
  health: number;
  tone: Tone;
  barCls: '' | 'warn' | 'bad';
  /** Idle, then one chip per live game. */
  hosts: ChipVM[];
  expand: ButtonVM;
  service: ButtonVM;
}

export interface OpenVM {
  location: LocationId;
  icon: IconId;
  title: string;
  blurb: string;
  facts: string;
  open: ButtonVM;
}

export interface NetworkVM {
  lead: string;
  /** Before the era that opens sites: when they come. */
  locked: string | null;
  sites: SiteVM[];
  open: OpenVM[];
}

/** A site wants the player: worn out, or idle while there are games to host. */
export function networkNeedsYou(g: Game): boolean {
  const w = g.world;
  return w.sites.some((x) => x.health < WORN || (x.host === null && w.studio.games.length > 0));
}

function locFacts(loc: LocationId): string {
  const L = BALANCE.locations[loc];
  const price = L.electricityMult === 1 ? 'usual power price' : `power ×${L.electricityMult}`;
  return `${siteAmbient(loc)}°C air · cooling overhead ×${sitePue(loc).toFixed(2)} · ${price}`;
}

function siteVM(g: Game, site: Site): SiteVM {
  const w = g.world;
  const health = Math.round(site.health * PERCENT);
  const tone: Tone = site.health < WORN ? 'neg' : site.health < TIRED ? 'warn-text' : '';
  const chip = (game: number | null, label: string, title: string): ChipVM => ({
    ...buttonFor(g, { t: 'site.host', site: site.id, game }, label, title),
    active: site.host === game,
  });
  return {
    id: site.id,
    icon: LOCATION_ICON_ID[site.location],
    title: LOCATION_LABEL[site.location],
    cost: `${formatMoney(siteCostPerHour(w, site, derive(g).mods), 2)}/h`,
    compute: formatNumber(siteCompute(site)),
    modules: site.modules,
    health,
    tone,
    barCls: tone === 'neg' ? 'bad' : tone === 'warn-text' ? 'warn' : '',
    hosts: [chip(null, 'Idle', 'Host nothing'), ...w.studio.games.map((x) => chip(x.id, x.title, `Host ${x.title} here too`))],
    expand: buttonFor(g, { t: 'site.expand', site: site.id }, `+ Module ${formatMoney(moduleCost(site))}`, `+${BALANCE.sites.computePerModule} compute`),
    service: buttonFor(g, { t: 'site.service', site: site.id }, `Service ${formatMoney(siteServiceCost(site))}`, 'Send a crew: health back to 100%', undefined, 'toolbox'),
  };
}

function openVM(g: Game, loc: LocationId): OpenVM {
  const next = nextEra(g.world);
  // Before the Network era, opening the second site is the era's act (DESIGN §25.5).
  const act = next !== null && siteEra(next);
  const cost = act ? moveCost(next, derive(g).mods) : siteOpenCost(g.world);
  const cmd = act ? ({ t: 'era.advance', location: loc } as const) : ({ t: 'site.open', location: loc } as const);
  return {
    location: loc,
    icon: LOCATION_ICON_ID[loc],
    title: LOCATION_LABEL[loc],
    blurb: LOCATION_BLURB[loc],
    facts: locFacts(loc),
    open: buttonFor(g, cmd, `Open a site here · ${formatMoney(cost)}`, 'It copies your HQ: careful engineering at home makes it cheaper to run', 'primary'),
  };
}

export function networkVM(g: Game): NetworkVM {
  const w = g.world;
  const abroad = w.sites.reduce((a, x) => a + siteCompute(x), 0);
  const lead = w.sites.length
    ? `Every remote site widens every game's audience (×${reachMult(w).toFixed(2)} now) and adds ${formatNumber(abroad)} compute that a DDoS on HQ can't touch.`
    : 'A remote site in another climate copies your HQ, hosts a game far from home and widens every game\'s audience. Its climate sets its running cost.';
  const next = nextEra(w);
  const sitesEra = BALANCE.tech.sites.era as EraId;
  if (effectiveEra(w) < sitesEra && !(next !== null && siteEra(next))) {
    return { lead, locked: `Remote sites open in the ${eraDef(sitesEra).name}.`, sites: [], open: [] };
  }
  return { lead, locked: null, sites: w.sites.map((x) => siteVM(g, x)), open: openLocations(w).map((l) => openVM(g, l)) };
}
