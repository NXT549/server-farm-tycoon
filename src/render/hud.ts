// v2.0 heads-up display (DESIGN §25.9): the six-item top bar, the objective card, alert pills and
// the feed. Everything here only reads state; buttons go through `data-act` like the rest of the UI.
import { advanceEra, failedServers, repairAll, repairAllCost, serviceAll, serviceAllCost, wornRacks } from '../actions';
import { BALANCE } from '../balance';
import { HOLIDAY_ICON, HOLIDAY_LABEL, SEASON_ICON, SEASON_LABEL } from '../entities';
import { formatMoney, formatNumber, formatSignedMoney } from '../format';
import type { Game } from '../game';
import { holidayAt, seasonOf, yearOf } from '../sim/calendar';
import { ddosFactor, ddosLeak, defenceOf, filteredStrength } from '../sim/ddos';
import { batteryCapacity, tariffBand, tariffMult } from '../sim/energy';
import { hottestTile } from '../sim/heat';
import { MAX_TIER, effectiveTier, mods, tierDef } from '../sim/modifiers';
import { advanceEraError, availability, eraName, moveCost, nextTier, siteEra, tierGoals, type Goal } from '../sim/progression';
import { openLocations } from '../sim/sites';
import { callDef } from '../sim/story';

/**
 * Why the next era's act can't happen yet (ignoring which site to open: the Network tab asks that).
 * Shared by the objective card and the Company tab.
 */
export function moveError(s: GameState): string | null {
  const next = nextTier(s);
  return advanceEraError(s, next !== null && siteEra(next) ? openLocations(s)[0] : undefined);
}
import { hostCluster } from '../sim/studio';
import type { GameState, Speed, Tier } from '../state';
import { esc } from './ui';

export function attachHud(game: Game): void {
  game.acts['objective-toggle'] = () => {
    game.ui.objectiveOpen = !game.ui.objectiveOpen;
  };
  game.acts['advance-era'] = () => {
    const next = nextTier(game.state);
    if (next !== null && siteEra(next)) {
      // The Network era's act is choosing where your second site goes (DESIGN §25.5).
      game.ui.tab = 'network';
      game.ui.selectedId = null;
      return;
    }
    if (game.dispatch(advanceEra(game.state))) {
      game.ui.tierGlowUntil = performance.now() + BALANCE.ui.tierGlowMs;
      game.audio.play('fanfare');
    }
  };
  game.acts['repair-all'] = () => game.dispatch(repairAll(game.state));
  game.acts['service-all'] = () => game.dispatch(serviceAll(game.state));
  game.acts.overlay = (data) => {
    const o = data.overlay === 'heat' || data.overlay === 'power' ? data.overlay : 'none';
    game.ui.overlay = game.ui.overlay === o ? 'none' : o;
  };
}

/** Players online across every live game: the load on your servers (DESIGN §25.3). */
export function playersOnline(s: GameState): number {
  return s.studio.games.reduce((a, g) => a + g.players, 0);
}

function kw(w: number): string {
  return w >= 1000 ? `${(w / 1000).toFixed(w >= 10_000 ? 0 : 1)} kW` : `${formatNumber(w)} W`;
}

// ---- Top bar ----

export function renderTopBar(game: Game, now: number): string {
  const s = game.state;
  const tier = effectiveTier(s);
  const def = tierDef(tier);
  const hist = s.incomeHistory;
  const income = hist.length ? hist.reduce((a, b) => a + b, 0) / hist.length : 0;
  const players = playersOnline(s);
  const live = s.studio.games.length > 0;
  const glow = now < game.ui.tierGlowUntil ? 'glow' : '';

  const era = `<div class="tb tb-era ${glow}" data-act="tab" data-tab="company" title="${esc(`Era ${tier} of ${MAX_TIER}: ${def.name}. Open the Company tab for your goals and tech.`)}">
    <span class="ic">${def.icon}</span><span><b>${esc(def.name)}</b><small>Era ${tier} of ${MAX_TIER}</small></span></div>`;
  const cash = `<div class="tb tb-cash ${s.cash < 0 ? 'neg' : ''}" title="Cash. Buying never takes you below $0; bills and penalties can. 48 hours below $0 and you're bankrupt.">
    <span><b>${formatMoney(Math.floor(s.cash))}</b><small class="${income >= 0 ? 'pos' : 'neg'}">${formatSignedMoney(income, Math.abs(income) < 10 ? 2 : 0)}/h</small></span></div>`;
  const crowd = `<div class="tb tb-players" data-act="tab" data-tab="studio" title="${esc(live ? 'Players online across your games. They are the load on your servers: keep enough compute for them.' : 'No game is live yet. Build and launch your game in the Studio tab.')}">
    <span class="ic">👥</span><span><b>${live ? formatNumber(players) : '—'}</b><small>${live ? 'players online' : 'no game live'}</small></span></div>`;

  const { draw, capacity, overloaded } = s.power;
  const load = capacity > 0 ? draw / capacity : 1;
  const band = tariffBand(s);
  const priceNote = band === 'flat' ? '' : ` Electricity ×${tariffMult(s)} now (${band}).`;
  const cap = batteryCapacity(s);
  const batt = cap > 0 ? ` Batteries ${Math.round((100 * s.energy.stored) / cap)}% full.` : '';
  const solar = s.energy.solarW > 0 ? ` Solar ${kw(s.energy.solarW)}.` : '';
  const power = `<div class="tb tb-meter power ${overloaded ? 'bad' : load > 0.85 ? 'warn' : ''}" title="${esc(`Power: ${formatNumber(draw)} W of ${formatNumber(capacity)} W. Over capacity, servers trip.${priceNote}${batt}${solar}`)}">
    <span class="ic">⚡</span><span><div class="meter"><i style="width:${Math.min(100, 100 * load)}%"></i></div><small>${kw(draw)} / ${kw(capacity)}</small></span></div>`;
  const hot = hottestTile(s).t;
  const H = BALANCE.heat;
  const heat = `<div class="tb tb-meter heat ${hot > H.crit ? 'bad' : hot > H.warn ? 'warn' : ''}" title="${esc(`Hottest tile ${hot.toFixed(1)}°C. Above ${H.warn}°C servers wear faster; above ${H.crit}°C they fail. Press H for the heat map.`)}">
    <span class="ic">🌡</span><span><b class="${hot > H.crit ? 'neg' : hot > H.warn ? 'warn-text' : ''}">${Math.round(hot)}°C</b><small>hottest</small></span></div>`;

  const perDay = BALANCE.time.ticksPerDay;
  const holiday = holidayAt(s.tick);
  const season = seasonOf(s.tick);
  const when = holiday ? `<span class="pos">${HOLIDAY_ICON[holiday]} ${HOLIDAY_LABEL[holiday]}</span>` : `${SEASON_ICON[season]} ${SEASON_LABEL[season]} · Y${yearOf(s.tick)}`;
  const clock = `<div class="tb tb-clock" title="1 hour in game = 1 second at 1×"><span><b>Day ${Math.floor(s.tick / perDay) + 1} · ${String(s.tick % perDay).padStart(2, '0')}:00</b><small>${when}</small></span></div>`;

  const speeds = ([0, 1, 2, 4] as Speed[])
    .map((sp) => `<button class="${s.speed === sp ? 'active' : ''}" data-act="speed" data-speed="${sp}" title="${sp === 0 ? 'Pause (Space)' : `${sp}× speed (key ${sp === 4 ? 3 : sp})`}">${sp === 0 ? '⏸' : `${sp}×`}</button>`)
    .join('');
  const icons = `<div class="tb-icons">
    <button class="icon" data-act="open-handbook" title="Handbook: every system explained (B)">📖</button>
    <button class="icon" data-act="audio-mute" title="Sound ${game.audio.settings.muted ? 'off' : 'on'} (M)">${game.audio.settings.muted ? '🔇' : '🔊'}</button>
    <button class="icon" data-act="open-menu" title="Menu: save, settings, new game">☰</button></div>`;
  return `${era}${cash}${crowd}${power}${heat}<div class="spacer"></div>${clock}<div class="seg speeds">${speeds}</div>${icons}`;
}

// ---- Objective card (DESIGN §25.9): the era, the next turning point, the one primary action ----

/** One goal with its progress bar: the objective card and the Company tab share it. */
export function goalRow(g: Goal): string {
  const pct = g.need > 0 ? Math.min(100, (100 * g.have) / g.need) : 100;
  return `<div class="goal"><div class="row"><span><span class="check ${g.met ? 'done' : ''}">${g.met ? '✓' : ''}</span>${esc(g.label)}</span>
    <span class="mono ${g.met ? 'pos' : 'muted'}">${formatNumber(Math.min(g.have, g.need))} / ${formatNumber(g.need)}</span></div>
    ${g.met ? '' : `<div class="bar accent"><div style="width:${pct}%"></div></div>`}</div>`;
}

export function renderObjective(game: Game): string {
  const s = game.state;
  if (s.flags.betweenRuns || s.flags.gameOver) return '';
  const tier = effectiveTier(s);
  const def = tierDef(tier);
  const next = nextTier(s);
  const open = game.ui.objectiveOpen;
  const head = `<div class="obj-head"><span class="ic">${def.icon}</span><span class="grow"><b>${esc(def.name)}</b><small>${next ? `Next: ${tierDef(next).icon} ${esc(eraName(next))}` : 'The last era'}</small></span>
    <button class="icon" data-act="objective-toggle" title="${open ? 'Fold' : 'Show the goals'}">${open ? '▾' : '▸'}</button></div>`;
  if (!open) return `<div class="glass">${head}</div>`;
  let body: string;
  if (next) {
    const goals = tierGoals(s, next);
    const met = goals.every((g) => g.met);
    const cost = moveCost(next);
    const err = moveError(s);
    const label = met && s.cash < cost ? `Save up: ${formatMoney(Math.max(0, s.cash))} / ${formatMoney(cost)}` : `${tierDef(next).act} · ${formatMoney(cost)}`;
    body = `<div class="obj-next"><div class="label">To move on</div>${goals.map(goalRow).join('')}
      <div class="actions"><button class="primary ${err ? 'disabled' : ''}" data-act="advance-era" title="${esc(err ?? `Everything you built comes with you`)}">${esc(label)}</button></div></div>`;
  } else if (s.flags.won) {
    // Past the finish line in the last era: the Course is the one thing left to decide (DESIGN §25.6).
    body = `<div class="obj-next"><div class="label">It runs itself</div><div class="lead">You won. Steer the company with its Course in the Company tab, or sell it and start again.</div></div>`;
  } else {
    const win = BALANCE.economy.winLifetime;
    const pct = Math.min(100, (100 * s.lifetimeEarnings) / win);
    body = `<div class="obj-next"><div class="label">The finish line</div><div class="goal"><div class="row"><span>Lifetime earnings</span><span class="mono">${formatMoney(Math.min(win, s.lifetimeEarnings))} / ${formatMoney(win)}</span></div>
      <div class="bar accent"><div style="width:${pct}%"></div></div></div></div>`;
  }
  return `<div class="glass">${head}${body}</div>`;
}

// ---- Alert pills (DESIGN §25.9): problems with their fix on the pill, worst first ----

interface Alert {
  level: 'bad' | 'warn';
  icon: string;
  text: string;
  title: string;
  button?: { act: string; label: string; data?: Record<string, string> };
}

function alerts(game: Game): Alert[] {
  const s = game.state;
  const out: Alert[] = [];
  const m = mods(s);
  // v2.0 a Founder's Call waits for an answer (DESIGN §25.7).
  const call = s.story.call ? callDef(s.story.call.id) : undefined;
  if (call && s.story.call) {
    const hours = Math.max(0, s.story.call.until - s.tick);
    out.push({ level: 'warn', icon: '📜', text: `${call.title}: a decision for you`, title: `Answer in ${hours}h or the default stands`, button: { act: 'tab', label: 'Decide', data: { tab: 'company', view: 'progress' } } });
  }
  if (s.power.overloaded) {
    const pdu = availability(s, 'pdu').ok;
    out.push({ level: 'bad', icon: '⚡', text: 'Power overload: servers are tripping', title: 'Draw is over capacity. Add power, or sell some servers.', ...(pdu ? { button: { act: 'build', label: 'Add a PDU', data: { kind: 'pdu' } } } : {}) });
  }
  const failed = failedServers(s).length;
  if (failed) {
    const cost = repairAllCost(s);
    out.push({ level: 'bad', icon: '🔧', text: `${failed} server${failed > 1 ? 's' : ''} failed`, title: 'Failed servers earn nothing until repaired.', button: { act: 'repair-all', label: `Repair · ${formatMoney(cost)}` } });
  }
  const act = s.ddos.active;
  if (act && ddosLeak(s, m) > 0) {
    out.push({ level: 'bad', icon: '🛡', text: `DDoS: public services down ${Math.round((1 - ddosFactor(s, m)) * 100)}%, ${act.ticksLeft}h left`, title: `Attack ${Math.round(filteredStrength(act.strength, m))} against your defence of ${Math.round(defenceOf(s))}. Firewalls absorb attacks.` });
  } else if (s.ddos.incoming) {
    const inc = s.ddos.incoming;
    const eff = Math.round(filteredStrength(inc.strength, m));
    const def = Math.round(defenceOf(s));
    const fw = availability(s, 'firewall').ok;
    if (def < eff) out.push({ level: 'warn', icon: '🛡', text: `DDoS in ${Math.max(0, inc.startsAt - s.tick)}h: ${eff} vs your defence ${def}`, title: 'Threat intel. Firewalls absorb attack traffic.', ...(fw ? { button: { act: 'build', label: 'Add a Firewall', data: { kind: 'firewall' } } } : {}) });
  }
  const lag = s.studio.games.filter((g) => g.launchTicks === 0 && (g.served < 1 || !hostCluster(s, g)));
  if (lag.length) {
    const g = lag[0];
    if (g) out.push({ level: 'bad', icon: '🐌', text: hostCluster(s, g) ? `${g.title} is lagging: ${Math.floor(100 * g.served)}% served` : `${g.title} is offline: no servers host it`, title: 'Players leave a laggy game and its rating falls. Give its cluster more servers.', button: { act: 'tab', label: 'Fix it', data: { tab: 'studio' } } });
  }
  const H = BALANCE.heat;
  if (s.entities.some((e) => e.slots?.some((x) => x?.status === 'online') && (s.temps[e.y * s.roomCols + e.x] ?? 0) > H.crit)) {
    out.push({ level: 'bad', icon: '🔥', text: `A rack is over ${H.crit}°C: servers may fail`, title: 'Add cooling next to it.', button: { act: 'overlay', label: 'Show heat', data: { overlay: 'heat' } } });
  }
  const worn = wornRacks(s).length;
  if (worn) out.push({ level: 'warn', icon: '🧰', text: `${worn} rack${worn > 1 ? 's' : ''} worn out`, title: 'Worn servers may fail. Servicing resets their wear, with no downtime.', button: { act: 'service-all', label: `Service · ${formatMoney(serviceAllCost(s))}` } });
  for (const e of s.events.active) out.push({ level: 'warn', icon: '☀', text: `Heatwave: server heat ×${BALANCE.events.heatwave.mult}, ${e.ticksLeft}h left`, title: 'Everything runs hotter for a while.' });
  return out;
}

export function renderAlerts(game: Game): string {
  if (game.state.flags.betweenRuns || game.state.flags.gameOver) return '';
  return alerts(game)
    .slice(0, 3)
    .map((a) => {
      const data = a.button?.data ? Object.entries(a.button.data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ') : '';
      const btn = a.button ? `<button data-act="${a.button.act}" ${data}>${esc(a.button.label)}</button>` : '';
      return `<div class="alert ${a.level}" title="${esc(a.title)}"><span>${a.icon}</span><span class="txt">${esc(a.text)}</span>${btn}</div>`;
    })
    .join('');
}

// ---- Feed (DESIGN §25.9): the old toasts, short-lived, never over the controls ----

const ICON = /^(\p{Extended_Pictographic}️?)\s*/u;

export function renderFeed(game: Game): string {
  return game.ui.toasts
    .map((t) => {
      if (t.title) return `<div class="note moment"><span class="ic">${tierDef(effectiveTier(game.state)).icon}</span><span><b>${esc(t.title)}</b><br>${esc(t.text)}</span></div>`;
      const m = ICON.exec(t.text);
      const icon = m?.[1] ?? (t.level === 'bad' ? '⚠' : t.level === 'warn' ? '•' : '·');
      const text = m ? t.text.slice(m[0].length) : t.text;
      const idea = icon === '💡' ? 'idea' : '';
      return `<div class="note ${t.level} ${idea}"><span class="ic">${icon}</span><span>${esc(text)}</span></div>`;
    })
    .join('');
}

/** Era index as a string for the accent colour (`#app[data-era]`). */
export function eraAttr(s: GameState): string {
  return String(effectiveTier(s) as Tier);
}
