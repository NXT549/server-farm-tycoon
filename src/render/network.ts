// v2.0 the Network (DESIGN §25.5): the side-panel tab for remote sites, and the Network map, a second
// canvas view of HQ and its sites. Render-only: actions do the work.
import { advanceEra, expandSite, expandSiteError, openSite, openSiteError, serviceSite, serviceSiteError, setSiteHost } from '../actions';
import { BALANCE } from '../balance';
import { LOCATION_BLURB, LOCATION_ICON, LOCATION_LABEL } from '../entities';
import { formatMoney, formatNumber } from '../format';
import type { Game } from '../game';
import { effectiveTier, tierDef } from '../sim/modifiers';
import { advanceEraError, moveCost, nextTier, siteEra } from '../sim/progression';
import { moduleCost, openLocations, reachMult, siteAmbient, siteCompute, siteCostPerHour, siteOpenCost, sitePue, siteServiceCost } from '../sim/sites';
import { LOCATION_IDS, type GameState, type LocationId, type Site, type Tier } from '../state';
import { esc } from './ui';

export function attachNetwork(game: Game): void {
  game.acts['open-site'] = (data) => {
    const loc = data.loc as LocationId;
    const s = game.state;
    const next = nextTier(s);
    // Before the Network era, opening the second site is the era's act (DESIGN §25.5).
    const r = next !== null && siteEra(next) ? advanceEra(s, loc) : openSite(s, loc);
    if (game.dispatch(r)) {
      if (next !== null && siteEra(next)) game.ui.tierGlowUntil = performance.now() + BALANCE.ui.tierGlowMs;
      game.audio.play('fanfare');
    }
  };
  game.acts['expand-site'] = (data) => game.dispatch(expandSite(game.state, Number(data.id)));
  game.acts['service-site'] = (data) => game.dispatch(serviceSite(game.state, Number(data.id)));
  game.acts['site-host'] = (data) => game.dispatch(setSiteHost(game.state, Number(data.id), data.game === 'none' ? null : Number(data.game)));
  game.acts.view = (data) => {
    game.ui.view = data.view === 'map' ? 'map' : 'room';
    game.ui.selectedId = null;
    game.ui.buildKind = null;
    game.ui.cableMode = false;
  };
}

/** The Network tab shows from the era before the first site, so the player can choose where. */
export function networkVisible(s: GameState): boolean {
  const next = nextTier(s);
  return effectiveTier(s) >= BALANCE.tech.sites.era || (next !== null && siteEra(next));
}

/** A site wants the player: worn out, or idle. */
export function networkNeedsYou(s: GameState): boolean {
  return s.sites.some((x) => x.health < 0.5 || (x.host === null && s.studio.games.length > 0));
}

function locFacts(loc: LocationId): string {
  const L = BALANCE.locations[loc];
  const price = L.electricityMult === 1 ? 'usual power price' : `power ×${L.electricityMult}`;
  return `${siteAmbient(loc)}°C air · cooling overhead ×${sitePue(loc).toFixed(2)} · ${price}`;
}

function siteCard(game: Game, site: Site): string {
  const s = game.state;
  const health = Math.round(site.health * 100);
  const hostChips = [
    `<button class="small ${site.host === null ? 'active' : ''}" data-act="site-host" data-id="${site.id}" data-game="none">Idle</button>`,
    ...s.studio.games.map((g) => `<button class="small ${site.host === g.id ? 'active' : ''}" data-act="site-host" data-id="${site.id}" data-game="${g.id}" title="Host ${esc(g.title)} here too">${esc(g.title)}</button>`),
  ].join('');
  const svcErr = serviceSiteError(s, site.id);
  const modErr = expandSiteError(s, site.id);
  return `<div class="card"><div class="row"><span class="title">${LOCATION_ICON[site.location]} ${esc(LOCATION_LABEL[site.location])}</span><span class="mono muted">${formatMoney(siteCostPerHour(s, site), 2)}/h</span></div>
    <div class="stat-grid three">
      <div class="stat-tile"><small>Compute</small><b>${formatNumber(siteCompute(site))}</b></div>
      <div class="stat-tile"><small>Modules</small><b>${site.modules}</b></div>
      <div class="stat-tile"><small>Health</small><b class="${health < 50 ? 'neg' : health < 75 ? 'warn-text' : ''}">${health}%</b></div></div>
    <div class="bar ${health < 50 ? 'bad' : health < 75 ? 'warn' : ''}"><div style="width:${health}%"></div></div>
    <div class="muted" style="font-size:11.5px">Hosting</div><div class="chips">${hostChips}</div>
    <div class="actions">
      <button class="small ${modErr ? 'disabled' : ''}" data-act="expand-site" data-id="${site.id}" title="${esc(modErr ?? `+${BALANCE.sites.computePerModule} compute`)}">+ Module ${formatMoney(moduleCost(site))}</button>
      <button class="small ${svcErr ? 'disabled' : ''}" data-act="service-site" data-id="${site.id}" title="${esc(svcErr ?? 'Send a crew: health back to 100%')}">🧰 Service ${formatMoney(siteServiceCost(site))}</button>
    </div></div>`;
}

function openCard(game: Game, loc: LocationId): string {
  const s = game.state;
  const next = nextTier(s);
  const act = next !== null && siteEra(next);
  const err = act ? advanceEraError(s, loc) : openSiteError(s, loc);
  const cost = act && next !== null ? moveCost(next) : siteOpenCost(s);
  return `<div class="card quiet"><div class="row"><span class="title">${LOCATION_ICON[loc]} ${esc(LOCATION_LABEL[loc])}</span></div>
    <div class="lead">${esc(LOCATION_BLURB[loc])}</div><div class="muted" style="font-size:11.5px">${esc(locFacts(loc))}</div>
    <div class="actions"><button class="${err ? 'disabled' : 'primary'}" data-act="open-site" data-loc="${loc}" title="${esc(err ?? 'It copies your HQ: careful engineering at home makes it cheaper to run')}">Open a site here · ${formatMoney(cost)}</button></div></div>`;
}

export function renderNetwork(game: Game): string {
  const s = game.state;
  const reach = reachMult(s);
  const abroad = s.sites.reduce((a, x) => a + siteCompute(x), 0);
  const head = `<div class="lead">${s.sites.length ? `Every remote site widens every game's audience (×${reach.toFixed(2)} now) and adds ${formatNumber(abroad)} compute that a DDoS on HQ can't touch.` : `A remote site in another climate copies your HQ, hosts a game far from home and widens every game's audience. Its climate sets its running cost.`}</div>`;
  const next = nextTier(s);
  const locked = effectiveTier(s) < BALANCE.tech.sites.era && !(next !== null && siteEra(next));
  if (locked) return `${head}<div class="card quiet empty-state">Remote sites open in the ${esc(tierDef(BALANCE.tech.sites.era as Tier).name)}.</div>`;
  const sites = s.sites.map((x) => siteCard(game, x)).join('');
  const open = openLocations(s);
  return `${head}${sites ? `<h4>Your sites</h4>${sites}` : ''}${open.length ? `<h4>Open a site</h4>${open.map((l) => openCard(game, l)).join('')}` : ''}`;
}

// ---- The Network map (DESIGN §25.5) ----

/** Where each location sits on the stylised map, as a share of the view. */
const SPOT: Record<LocationId, [number, number]> = { hometown: [0.3, 0.46], nordic: [0.52, 0.22], desert: [0.6, 0.66], metro: [0.8, 0.42] };

/** Land as a few soft blobs (centre x, y, radius x, y in view shares): enough to read as a world. */
const LAND: readonly [number, number, number, number][] = [
  [0.22, 0.42, 0.16, 0.2],
  [0.33, 0.7, 0.08, 0.14],
  [0.52, 0.28, 0.12, 0.13],
  [0.58, 0.58, 0.11, 0.18],
  [0.76, 0.38, 0.15, 0.17],
  [0.86, 0.72, 0.07, 0.07],
];

let landCache: { w: number; h: number; cv: HTMLCanvasElement } | null = null;

function landLayer(w: number, h: number): HTMLCanvasElement {
  if (landCache && landCache.w === w && landCache.h === h) return landCache.cv;
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  const c = cv.getContext('2d');
  if (c) {
    const step = 9;
    for (let y = step / 2; y < h; y += step)
      for (let x = step / 2; x < w; x += step) {
        const inside = LAND.some(([cx, cy, rx, ry]) => ((x / w - cx) / rx) ** 2 + ((y / h - cy) / ry) ** 2 < 1);
        if (!inside) continue;
        c.fillStyle = 'rgba(120,150,190,0.22)';
        c.beginPath();
        c.arc(x, y, 1.3, 0, Math.PI * 2);
        c.fill();
      }
  }
  landCache = { w, h, cv };
  return cv;
}

/** Draws the map in screen space over the whole canvas. */
export function drawNetworkMap(ctx: CanvasRenderingContext2D, game: Game, now: number): void {
  const s = game.state;
  const w = game.ui.canvasW;
  const h = game.ui.canvasH;
  const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
  bg.addColorStop(0, '#13213a');
  bg.addColorStop(1, '#070b13');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(landLayer(w, h), 0, 0, w, h);
  const era = getComputedStyle(document.getElementById('app') ?? document.body).getPropertyValue('--era').trim() || '#a78bfa';
  const at = (loc: LocationId) => ({ x: SPOT[loc][0] * w, y: SPOT[loc][1] * h });
  const hq = at(s.location);
  // Links: soft arcs with packets running out to each site.
  for (const site of s.sites) {
    const p = at(site.location);
    const mx = (hq.x + p.x) / 2;
    const my = Math.min(hq.y, p.y) - 60;
    ctx.strokeStyle = 'rgba(167,139,250,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(hq.x, hq.y);
    ctx.quadraticCurveTo(mx, my, p.x, p.y);
    ctx.stroke();
    for (let k = 0; k < 3; k++) {
      const t = ((now / 1600 + k / 3 + site.id * 0.13) % 1 + 1) % 1;
      const x = (1 - t) ** 2 * hq.x + 2 * (1 - t) * t * mx + t * t * p.x;
      const y = (1 - t) ** 2 * hq.y + 2 * (1 - t) * t * my + t * t * p.y;
      ctx.fillStyle = era;
      ctx.beginPath();
      ctx.arc(x, y, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const node = (x: number, y: number, r: number, ring: string, label: string, sub: string) => {
    const glow = ctx.createRadialGradient(x, y, 2, x, y, r * 3);
    glow.addColorStop(0, `${ring}66`);
    glow.addColorStop(1, `${ring}00`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0d1422';
    ctx.strokeStyle = ring;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#e8eef5';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(label, x, y + r + 18);
    ctx.fillStyle = '#8b98a8';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(sub, x, y + r + 34);
  };
  const pulse = 1 + 0.08 * Math.sin(now / 300);
  node(hq.x, hq.y, 16 * pulse, era, `HQ · ${LOCATION_LABEL[s.location]}`, `${s.entities.filter((e) => e.slots).length} racks · ${s.studio.games.length} games`);
  for (const site of s.sites) {
    const p = at(site.location);
    const ring = site.health < 0.5 ? '#f85149' : site.health < 0.75 ? '#e3a008' : '#3fb950';
    const game = s.studio.games.find((g) => g.id === site.host);
    node(p.x, p.y, 9 + 2 * site.modules, ring, `${LOCATION_ICON[site.location]} ${LOCATION_LABEL[site.location]}`, `${formatNumber(siteCompute(site))} compute · ${game ? game.title : 'idle'}`);
  }
  // Locations still open, as faint markers.
  for (const loc of LOCATION_IDS) {
    if (loc === s.location || s.sites.some((x) => x.location === loc)) continue;
    const p = at(loc);
    ctx.strokeStyle = 'rgba(139,152,168,0.35)';
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(139,152,168,0.6)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(LOCATION_LABEL[loc], p.x, p.y + 26);
  }
  ctx.textAlign = 'left';
}

/** The stage's view switch (top right), from the Network era. */
export function renderViewSwitch(game: Game): string {
  if (effectiveTier(game.state) < BALANCE.tech.sites.era) return '';
  const v = game.ui.view;
  return `<div class="seg view-switch"><button class="${v === 'room' ? 'active' : ''}" data-act="view" data-view="room" title="Your HQ, where you build">🏢 HQ</button><button class="${v === 'map' ? 'active' : ''}" data-act="view" data-view="map" title="Every site you run">🌐 Network</button></div>`;
}
