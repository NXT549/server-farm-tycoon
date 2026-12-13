// The Network tab's view-model (rebuild step 8.8, DESIGN §25.5): your remote sites, the clients they host (V22,
// DESIGN §28.2.1), where you can open the next one, the projects, and the world map that shows them all (V23 M113,
// decision UI8). Pure: it reads the Game and returns plain data; every button carries the command it sends. Ported
// from src/render/network.ts.
import { BALANCE, INFRA_IDS, type EraId, type InfraId, type LocationId } from '../../content/index';
import { derive, effectiveEra, eraDef, type Game, type Site } from '../../core/index';
import { nextEra } from '../../core/queries/goals';
import { moveCost, siteEra } from '../../core/queries/progressionActs';
import { allocate, placeFits, placeOf } from '../../core/queries/contracts';
import { offerCeiling } from '../../core/ops/offers';
import { edgeNeedMult, moduleCost, openLocations, reachMult, siteAmbient, siteCompute, siteCostPerHour, siteOpenCost, sitePue, siteServiceCost } from '../../core/queries/sites';
import { formatMoney, formatNumber } from '../text/format';
import type { IconId } from '../icons/index';
import { LOCATION_ICON_ID } from '../icons/maps';
import type { FlatKey } from '../icons/shade';
import { CABLE, EDGE_AT, EQUATOR_Y, ORBITS, WORLD_AT, WORLD_H, WORLD_W, type MapPx } from '../icons/world';
import { INFRA_TEXT, LOCATION_BLURB, LOCATION_LABEL } from '../text/labels';
import { eraLabel } from '../text/era';
import { buttonFor, type ButtonVM, type TextVM, type Tone } from './buttons';
import { hostedAt, servedText } from './cluster';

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
  /** The clients it hosts, with what each gets this hour. */
  clients: { id: number; client: string; status: TextVM }[];
  /** Host here… for each client with nowhere to run that a site can run. */
  hostHere: ButtonVM[];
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

/** A project on the globe (M96, DESIGN §27.8.4): its card, with a Without / With table. */
export interface ProjectVM {
  id: InfraId;
  label: string;
  blurb: string;
  effect: string;
  /** "Network · $60,000 · 4 days". */
  facts: string;
  state: 'locked' | 'open' | 'building' | 'built';
  /** While building: 0–100 and the days left. */
  pct: number;
  left: string | null;
  table: { label: string; without: string; with: string }[];
  build: ButtonVM | null;
}

/** One pixel the map draws over its picture. */
export interface MapDot {
  x: number;
  y: number;
  c: FlatKey;
}

/** A place on the map: HQ, a site, or a location with nothing there yet. */
export interface MapPinVM {
  /** 'hq', 'site:<id>' or 'loc:<location>': also the card a click opens (`NetworkVM` cards carry the same key). */
  key: string;
  kind: 'hq' | 'site' | 'open';
  location: LocationId;
  /** Its pixel on the map (app/icons/world.ts). */
  x: number;
  y: number;
  icon: IconId;
  label: string;
  /** "HQ", the site's health, or "Not opened". */
  note: string;
  tone: Tone;
  title: string;
}

/** A project's mark on the map: its pixels while it is being built (as far as it has got) and once it is built. */
export interface MapMarkVM {
  id: InfraId;
  label: string;
  state: ProjectVM['state'];
  pct: number;
  dots: MapDot[];
}

export interface MapVM {
  pins: MapPinVM[];
  /** A line from HQ to each site, coloured by the site's health. */
  links: { site: number; tone: Tone; dots: MapDot[] }[];
  marks: MapMarkVM[];
  hint: string;
}

export interface NetworkVM {
  lead: string;
  /** Before the era that opens sites: when they come. */
  locked: string | null;
  sites: SiteVM[];
  open: OpenVM[];
  projects: ProjectVM[];
  map: MapVM;
}

const DAY = BALANCE.time.ticksPerDay;

/** Each project's card: what it costs and does, and the biggest offers (or the need it saves) with it and without. */
export function projectsVM(g: Game): ProjectVM[] {
  const w = g.world;
  const era = effectiveEra(w);
  // The biggest web offer the board can post now, before reach: reach multiplies it (DESIGN §28.2.4).
  const offerBase = offerCeiling(w, derive(g).mods, 'web') / reachMult(w);
  return INFRA_IDS.map((id): ProjectVM => {
    const d = BALANCE.infra[id];
    const t = INFRA_TEXT[id];
    const built = w.infra.built.includes(id);
    const building = w.infra.building?.id === id ? w.infra.building : null;
    const state: ProjectVM['state'] = built ? 'built' : building ? 'building' : era < d.era ? 'locked' : 'open';
    const now = reachMult(w);
    const withIt = built ? now : reachMult(w, [...w.infra.built, id]);
    const without = built ? reachMult(w, w.infra.built.filter((x) => x !== id)) : now;
    const total = d.days * DAY;
    return {
      id,
      label: t.label,
      blurb: t.blurb,
      effect: t.effect,
      facts: `${eraLabel(d.era as EraId)} · ${formatMoney(d.price)} · ${d.days} days`,
      state,
      pct: building ? Math.round((PERCENT * (total - building.ticksLeft)) / total) : built ? PERCENT : 0,
      left: building ? `${Math.ceil(building.ticksLeft / DAY)} days to go` : null,
      table: [
        { label: 'Reach', without: `×${without.toFixed(2)}`, with: `×${withIt.toFixed(2)}` },
        d.edgeNeed !== 1
          ? {
              label: 'Web and streaming need',
              without: `×${(built ? edgeNeedMult(w, w.infra.built.filter((x) => x !== id)) : edgeNeedMult(w)).toFixed(2)}`,
              with: `×${(built ? edgeNeedMult(w) : edgeNeedMult(w, [...w.infra.built, id])).toFixed(2)}`,
            }
          : { label: 'Biggest offers', without: formatNumber(Math.round(offerBase * without)), with: formatNumber(Math.round(offerBase * withIt)) },
      ],
      build: state === 'built' || state === 'building' ? null : buttonFor(g, { t: 'infra.build', id }, `Build · ${formatMoney(d.price)}`, `${t.effect}. Built in ${d.days} days`, 'primary', 'crane'),
    };
  });
}

/** A site wants the player: worn out. */
export function networkNeedsYou(g: Game): boolean {
  return g.world.sites.some((x) => x.health < WORN);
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
  const alloc = allocate(g);
  const place = placeOf(g, site.id);
  const unhosted = place ? w.contracts.active.filter((x) => placeOf(g, x.host) === null && placeFits(g, x.type, place)) : [];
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
    clients: hostedAt(g, alloc, site.id).map((x) => ({ id: x.id, client: x.client, status: servedText(alloc.fraction[x.id] ?? 0) })),
    hostHere: unhosted.map((x) => buttonFor(g, { t: 'client.host', contract: x.id, host: site.id }, `Host ${x.client} here`, `Run ${x.client} at this site`, undefined, 'briefcase')),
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

// ------------------------------------------------------------------ the map (V23 M113, decision UI8)
/** A link's colour by its site's health: white when well, yellow when tired, red when worn. */
const LINK_COLOUR: Record<Tone, FlatKey> = { '': 'w', pos: 'w', 'warn-text': 'y', neg: 'r', muted: 'w' };
const CABLE_COLOUR: FlatKey = 'c';
const EDGE_COLOUR: FlatKey = 'y';
const BEAM_COLOUR: FlatKey = 'y';
const ORBIT_COLOUR: FlatKey = 'i';
/** A satellite: a white body between two aqua panels. */
const BIRD: readonly (readonly [number, FlatKey])[] = [[-1, 'c'], [0, 'w'], [1, 'c']];
/** An edge cache is a box this many pixels a side. */
const EDGE_BOX = 2;
/** The beam and the orbits' tracks are dotted: one pixel in this many. */
const BEAM_EVERY = 2;
const TRACK_EVERY = 2;
/** Low-orbit birds on each track. */
const BIRDS_PER_TRACK = 6;

const wrapX = (x: number): number => ((x % WORLD_W) + WORLD_W) % WORLD_W;

/**
 * The pixels of a line from a to b, the short way round: a line longer than half the map leaves one edge and comes in
 * at the other, as a route across the Pacific does.
 */
export function mapLine(a: MapPx, b: MapPx): MapPx[] {
  const [ax, ay] = a;
  let [bx, by] = b;
  if (bx - ax > WORLD_W / 2) bx -= WORLD_W;
  else if (ax - bx > WORLD_W / 2) bx += WORLD_W;
  const out: MapPx[] = [];
  let x = ax;
  let y = ay;
  const dx = Math.abs(bx - x);
  const dy = -Math.abs(by - y);
  const sx = x < bx ? 1 : -1;
  const sy = y < by ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    out.push([wrapX(x), y]);
    if (x === bx && y === by) return out;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}

const dot = ([x, y]: MapPx, c: FlatKey): MapDot => ({ x: wrapX(x), y, c });
const within = (d: MapDot): boolean => d.y >= 0 && d.y < WORLD_H;
/** How many of n are done at pct: all once built, none before it starts. */
const doneOf = (n: number, p: ProjectVM): number => (p.state === 'built' ? n : p.state === 'building' ? Math.floor((n * p.pct) / PERCENT) : 0);

function birdAt([x, y]: MapPx): MapDot[] {
  return BIRD.map(([dx, c]) => dot([x + dx, y], c));
}

/** What each project adds to the map, as far as it is built. */
function markDots(g: Game, p: ProjectVM): MapDot[] {
  if (p.state !== 'built' && p.state !== 'building') return [];
  const hq = WORLD_AT[g.world.location];
  switch (p.id) {
    case 'undersea':
      // The cable is laid across the oceans in order, as far as the build has got.
      return CABLE.slice(0, doneOf(CABLE.length, p)).map((px) => dot(px, CABLE_COLOUR));
    case 'edge':
      return EDGE_AT.slice(0, doneOf(EDGE_AT.length, p)).flatMap(([x, y]) => {
        const box: MapDot[] = [];
        for (let j = 0; j < EDGE_BOX; j++) for (let i = 0; i < EDGE_BOX; i++) box.push(dot([x + i, y + j], EDGE_COLOUR));
        return box;
      });
    case 'satellite': {
      // A bird over the equator, above HQ's meridian, and its beam down to HQ as far as it is built.
      const bird: MapPx = [hq[0], EQUATOR_Y];
      const beam = mapLine(hq, bird).filter((_, i) => i % BEAM_EVERY === 0);
      return [...beam.slice(0, doneOf(beam.length, p)).map((px) => dot(px, BEAM_COLOUR)), ...birdAt(bird)];
    }
    case 'orbit': {
      const tracks = ORBITS.flatMap((t) => t.filter((_, i) => i % TRACK_EVERY === 0).map((px) => dot(px, ORBIT_COLOUR)));
      const birds = ORBITS.flatMap((t) => Array.from({ length: BIRDS_PER_TRACK }, (_, k) => t[Math.floor((k * t.length) / BIRDS_PER_TRACK)] ?? t[0] ?? hq));
      return [...tracks, ...birds.slice(0, doneOf(birds.length, p)).flatMap(birdAt)];
    }
  }
}

/** The world map: HQ, every site and every location still open, the lines between them, and the projects built. */
export function mapVM(g: Game, projects: readonly ProjectVM[]): MapVM {
  const w = g.world;
  const hq = WORLD_AT[w.location];
  const pins: MapPinVM[] = [
    {
      key: 'hq',
      kind: 'hq',
      location: w.location,
      x: hq[0],
      y: hq[1],
      icon: 'building',
      label: `HQ · ${LOCATION_LABEL[w.location]}`,
      note: 'HQ',
      tone: '',
      title: `Your HQ in ${LOCATION_LABEL[w.location]}: click to open the Server Room`,
    },
  ];
  const links: MapVM['links'] = [];
  for (const site of w.sites) {
    const [x, y] = WORLD_AT[site.location];
    const health = Math.round(site.health * PERCENT);
    const tone: Tone = site.health < WORN ? 'neg' : site.health < TIRED ? 'warn-text' : '';
    pins.push({
      key: `site:${site.id}`,
      kind: 'site',
      location: site.location,
      x,
      y,
      icon: LOCATION_ICON_ID[site.location],
      label: LOCATION_LABEL[site.location],
      note: `${health}%`,
      tone,
      title: `Your site in ${LOCATION_LABEL[site.location]}: ${formatNumber(siteCompute(site))} compute, health ${health}%. Click for its card`,
    });
    links.push({ site: site.id, tone, dots: mapLine(hq, [x, y]).map((px) => dot(px, LINK_COLOUR[tone])) });
  }
  for (const loc of openLocations(w)) {
    const [x, y] = WORLD_AT[loc];
    pins.push({
      key: `loc:${loc}`,
      kind: 'open',
      location: loc,
      x,
      y,
      icon: LOCATION_ICON_ID[loc],
      label: LOCATION_LABEL[loc],
      note: 'Not opened',
      tone: 'muted',
      title: `${LOCATION_LABEL[loc]}: ${locFacts(loc)}. Click to see what a site here costs`,
    });
  }
  const marks = projects.map((p): MapMarkVM => ({ id: p.id, label: p.label, state: p.state, pct: p.pct, dots: markDots(g, p).filter(within) }));
  const hint = w.sites.length
    ? 'Lines run from your HQ to each site, in the colour of its health. Click a place for its card.'
    : 'Click a hollow marker to see what a site there would cost.';
  return { pins, links, marks, hint };
}

/** The map's overlay as rows of flat colours ('.' clear): the links over the projects, as the map draws them. */
export function mapOverlay(map: MapVM): string[] {
  const rows = Array.from({ length: WORLD_H }, () => new Array<string>(WORLD_W).fill('.'));
  const put = (d: MapDot): void => {
    const row = rows[d.y];
    if (row && d.x >= 0 && d.x < WORLD_W) row[d.x] = d.c;
  };
  for (const m of map.marks) m.dots.forEach(put);
  for (const l of map.links) l.dots.forEach(put);
  return rows.map((r) => r.join(''));
}

export function networkVM(g: Game): NetworkVM {
  const w = g.world;
  const abroad = w.sites.reduce((a, x) => a + siteCompute(x), 0);
  const lead = w.sites.length
    ? `${w.sites.length === 1 ? 'Your remote site widens' : 'Your remote sites widen'} your reach: bigger offers, and room for your friend's MMO to grow (×${reachMult(w).toFixed(2)} now). ${w.sites.length === 1 ? 'It adds' : 'Together they add'} ${formatNumber(abroad)} compute that a DDoS on HQ can't touch.`
    : 'A remote site in another climate copies your HQ, hosts clients far from home and widens your reach: bigger offers, and room for your friend\'s MMO to grow. Its climate sets its running cost.';
  const next = nextEra(w);
  const sitesEra = BALANCE.tech.sites.era as EraId;
  if (effectiveEra(w) < sitesEra && !(next !== null && siteEra(next))) {
    return { lead, locked: `Remote sites open in the ${eraDef(sitesEra).name}.`, sites: [], open: [], projects: [], map: mapVM(g, []) };
  }
  const projects = projectsVM(g);
  return { lead, locked: null, sites: w.sites.map((x) => siteVM(g, x)), open: openLocations(w).map((l) => openVM(g, l)), projects, map: mapVM(g, projects) };
}
