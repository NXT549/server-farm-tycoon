// v2.0 UI shell (DESIGN §25.9): the top bar, the stage overlays (objective card, alert pills, feed,
// build dock, view switch) and the side panel (Studio / Gigs / Company / Network tabs, or the
// inspector for the selection). Panels are re-rendered from HTML strings, but only when the string
// changes (setHTML), and buttons act on pointerdown through delegated `data-act` handlers so
// re-renders can't eat clicks.
import { setSpeed } from '../actions';
import type { Game, Tab } from '../game';
import { allocate, contractSlots } from '../sim/contracts';
import { progressOf } from '../sim/studio';
import { findEntity, type Speed } from '../state';
import { attachCompany, companyNeedsYou, renderCompany } from './company';
import { attachDock, renderDock } from './dock';
import { attachGigs, gigsName, renderGigs } from './gigs';
import { attachHud, eraAttr, renderAlerts, renderFeed, renderObjective, renderTopBar } from './hud';
import { attachInspector, renderInspector } from './inspector';
import { attachNetwork, networkNeedsYou, networkVisible, renderNetwork, renderViewSwitch } from './network';
import { attachStudio, renderStudio } from './studio';

export { startBuild, toggleCableTool } from './dock';

const lastHTML = new WeakMap<Element, string>();

export function setHTML(el: Element, html: string): void {
  if (lastHTML.get(el) === html) return;
  lastHTML.set(el, html);
  el.innerHTML = html;
}

export function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} missing from index.html`);
  return el;
}

export function esc(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export interface UI {
  update(now: number): void;
}

export function createUI(game: Game): UI {
  const app = byId('app');
  const top = byId('topbar');
  const objective = byId('objective');
  const alerts = byId('alerts');
  const viewSwitch = byId('viewswitch');
  const feed = byId('feed');
  const dock = byId('dock');
  const tabs = byId('tabs');
  const panel = byId('panel');

  game.acts.speed = (data) => {
    const speed = Number(data.speed) as Speed;
    if (speed > 0) game.ui.lastSpeed = speed as 1 | 2 | 4;
    game.dispatch(setSpeed(game.state, speed));
  };
  game.acts.tab = (data) => {
    game.ui.tab = data.tab as Tab;
    game.ui.selectedId = null;
    game.ui.confirmCancelId = null;
    if (data.view === 'progress' || data.view === 'improve' || data.view === 'stats') game.ui.companyView = data.view;
  };
  attachHud(game);
  attachDock(game);
  attachInspector(game);
  attachGigs(game);
  attachCompany(game);
  attachStudio(game);
  attachNetwork(game);

  return {
    update(now: number) {
      const ui = game.ui;
      const s = game.state;
      if (ui.selectedId !== null && !findEntity(s, ui.selectedId)) ui.selectedId = null;
      if (ui.confirmSellId !== null && ui.confirmSellId !== ui.selectedId) ui.confirmSellId = null;
      if (ui.confirmCancelId !== null && !s.contracts.some((c) => c.id === ui.confirmCancelId)) ui.confirmCancelId = null;
      if (ui.tab === 'network' && !networkVisible(s)) ui.tab = 'studio';
      if (ui.view === 'map' && !renderViewSwitch(game)) ui.view = 'room';
      const era = eraAttr(s);
      if (app.dataset.era !== era) app.dataset.era = era;
      setHTML(top, renderTopBar(game, now));
      setHTML(objective, renderObjective(game));
      setHTML(alerts, renderAlerts(game));
      setHTML(viewSwitch, renderViewSwitch(game));
      setHTML(dock, ui.view === 'map' ? '' : renderDock(game));
      setHTML(tabs, renderTabs(game));
      setHTML(panel, renderInspector(game) ?? renderPanel(game));
      ui.toasts = ui.toasts.filter((t) => t.until > now);
      setHTML(feed, renderFeed(game));
    },
  };
}

/** Tabs with a dot when something there wants the player (DESIGN §25.9). */
function renderTabs(game: Game): string {
  const s = game.state;
  const inspecting = game.ui.selectedId !== null;
  const ready = s.studio.projects.some((p) => progressOf(p) >= 1);
  const lag = s.studio.games.some((g) => g.launchTicks === 0 && g.served < 1);
  const alloc = allocate(s);
  const gigOpen = s.contracts.length < contractSlots(s) && s.offers.some((o) => o.compute <= alloc.available - alloc.used);
  const list: [Tab, string, string][] = [
    ['studio', '🎮 Studio', lag ? 'bad' : ready ? 'on' : ''],
    ['gigs', `🤝 ${gigsName(s)}`, gigOpen ? 'on' : ''],
    ['company', '🏢 Company', companyNeedsYou(s) ? 'on' : ''],
  ];
  if (networkVisible(s)) list.push(['network', '🌐 Network', networkNeedsYou(s) ? 'on' : '']);
  return list
    .map(([t, label, dot]) => `<button class="${!inspecting && game.ui.tab === t ? 'active' : ''}" data-act="tab" data-tab="${t}">${label}${dot ? `<span class="dot ${dot === 'bad' ? 'bad' : ''}"></span>` : ''}</button>`)
    .join('');
}

function renderPanel(game: Game): string {
  switch (game.ui.tab) {
    case 'gigs':
      return renderGigs(game);
    case 'company':
      return renderCompany(game);
    case 'network':
      return renderNetwork(game);
    case 'studio':
      return renderStudio(game);
  }
}
