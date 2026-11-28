// The Studio tab (DESIGN §23.2–23.3): projects in development, live games, the new-game form and
// the studio's history. Content and rules live in the pure sim (src/sim/studio.ts) and actions.
import {
  cancelProject,
  contentSpec,
  marketProject,
  marketProjectError,
  projectCost,
  releaseProject,
  releaseProjectError,
  retireGame,
  setClusterTask,
  setClusterTaskError,
  startContent,
  startContentError,
  startEvent,
  startEventError,
  startGame,
  startGameError,
} from '../actions';
import { BALANCE } from '../balance';
import { AWARD_LABEL, RIVAL_STUDIOS, CAMPAIGN_BLURB, CAMPAIGN_ICON, CAMPAIGN_LABEL, EVENT_NAME, HOLIDAY_ICON, HOLIDAY_LABEL, GENRE_BLURB, GENRE_ICON, GENRE_LABEL, MODEL_BLURB, MODEL_LABEL, SIZE_LABEL } from '../entities';
import { formatMoney, formatNumber } from '../format';
import type { Game } from '../game';
import { effectiveTier, mods, tierDef } from '../sim/modifiers';
import { availability } from '../sim/progression';
import { clusterCompute, clusters, clusterTask, type Cluster } from '../sim/network';
import { flagshipTitle, campaignCost, competitionMult, rivalHot, eventCost, eventTitle, devCluster, devRate, expectedBar, expectedQuality, fanBoost, gameCapacity, gameDemand, genreOpen, hostCluster, hypeAfter, hypeBoost, overhypePenalty, progressOf, sizeOpen, stars } from '../sim/studio';
import { CAMPAIGN_IDS, GENRE_IDS, MODEL_IDS, SIZE_IDS, type BizModel, type CampaignId, type GameSize, type GameState, type Genre, type LiveGame, type Project, type Task, type Tier } from '../state';
import { holidayAt, holidayEnd, nextHoliday, YEAR_TICKS, yearOf } from '../sim/calendar';
import { clusterColor } from './art';
import { esc } from './ui';

const ST = BALANCE.studio;

function pct(x: number): string {
  return `${Math.round(x * 100)}%`;
}

function btn(act: string, label: string, data: Record<string, string | number>, err: string | null, title: string, cls = ''): string {
  const attrs = Object.entries(data)
    .map(([k, v]) => `data-${k}="${esc(String(v))}"`)
    .join(' ');
  const size = cls.includes('primary') ? '' : 'small';
  return `<button class="${size} ${cls} ${err ? 'disabled' : ''}" data-act="${act}" ${attrs} title="${esc(err ?? title)}">${label}</button>`;
}

/** Buttons that put an idle (contracts) cluster on `task`, biggest first. */
function assignButtons(s: GameState, task: Task, all: Cluster[], latency = 1): string {
  const m = mods(s);
  const idle = all.filter((c) => clusterTask(s, c) === null).sort((a, b) => b.racks.length - a.racks.length || a.id - b.id);
  if (!idle.length) return `<div class="muted">No free servers. ${availability(s, 'rack').ok ? 'Place a rack, or cable more racks into a cluster (K).' : 'Place a shelf and put a tower on it.'}</div>`;
  return `<div class="assign">${idle
    .slice(0, 4)
    .map((c) => btn('set-task', `<span class="cluster-dot" style="background:${clusterColor(c.id)}"></span>#${c.id} · ${formatNumber(clusterCompute(s, c, m, latency))}`, { rack: c.id, kind: task.kind, id: task.id }, setClusterTaskError(s, c.id, task), `Put cluster #${c.id} (${c.racks.length} rack${c.racks.length === 1 ? '' : 's'}) on it`))
    .join('')}</div>`;
}

/** v1.0 the hype row of a game in development (DESIGN §24.1): bar, expectations and campaigns. `q` is the quality it would have finished (no rush). */
function hypeRow(s: GameState, p: Project, q: number): string {
  const MK = ST.marketing;
  const bar = expectedBar(p.hype);
  const short = overhypePenalty(q, p.hype) >= 1;
  const expect = p.hype >= 1 ? `<span class="${short ? 'neg' : 'pos'}" title="${esc(short ? `Finished, at ~${q} quality, it would fall short: rating −${Math.round(overhypePenalty(q, p.hype))} at launch. Polish it more, or market less.` : p.hype >= MK.fansFrom ? `Deliver ~${Math.round(bar)} quality and win ~${Math.round(MK.fansPerHype * p.hype)} fans` : 'Players expect this much quality')}">players expect ~${Math.round(bar)}</span>` : '<span class="muted">No hype yet</span>';
  const buttons = CAMPAIGN_IDS.map((id: CampaignId) => {
    const gain = Math.round(hypeAfter(p.hype, id) - p.hype);
    return btn('market', `${CAMPAIGN_ICON[id]} ${CAMPAIGN_LABEL[id]} ${formatMoney(campaignCost(p.size, id))}`, { id: p.id, campaign: id }, marketProjectError(s, p.id, id), `${CAMPAIGN_BLURB[id]}: hype +${gain} now. Hype fades while you develop, so market close to release.`);
  }).join('');
  return `<div class="row muted" style="margin-top:4px"><span title="Hype swells the launch crowd (×${hypeBoost(p.hype).toFixed(2)} now) and raises what players expect. It fades while the game is in development.">📣 Hype ${Math.round(p.hype)} · launch ×${hypeBoost(p.hype).toFixed(2)}</span>${expect}</div>
    <div class="bar hype"><div style="width:${Math.min(100, p.hype)}%"></div></div>
    <div class="row wrap">${buttons}</div>`;
}

function projectCard(game: Game, p: Project, all: Cluster[]): string {
  const s = game.state;
  const m = mods(s);
  const prog = progressOf(p);
  const c = devCluster(s, p, all);
  const rate = devRate(s, p, m, all);
  const left = Math.max(0, p.need - p.work);
  const eta = rate > 0 && left > 0 ? `ready in ${Math.ceil(left / rate)}h` : prog >= 1 ? (prog >= ST.quality.polishMax ? 'fully polished' : 'ready: polishing adds quality') : 'paused';
  const kind = p.kind === 'game' ? (p.sequelOf !== undefined ? 'Sequel' : 'New game') : p.kind === 'dlc' ? 'Expansion' : 'Update';
  const q = p.kind === 'game' ? Math.round(expectedQuality(s, p)) : null;
  const relErr = releaseProjectError(s, p.id);
  const rushed = prog < 1;
  const confirm = game.ui.confirmCancelProject === p.id;
  const release = rushed
    ? btn('release-project', '🚀 Release early', { id: p.id }, relErr, `Release now at ${pct(prog)}: quality −${Math.round((1 - prog) * ST.quality.rushPenalty)}`, 'ghost')
    : btn('release-project', '🚀 Release', { id: p.id }, relErr, p.kind === 'game' ? 'Launch it on the servers that built it' : 'Release it to its players', 'primary');
  return `<div class="card project ${prog >= 1 ? 'hero' : ''}">
    <div class="row"><span class="title">${GENRE_ICON[p.genre]} ${esc(p.title)}${p.id === s.company.flagship ? ' <span class="chip era" title="The game that started it all">your first</span>' : ''}</span><span class="chip">${kind}</span></div>
    <div class="bar accent"><div style="width:${Math.min(100, (100 * prog) / ST.quality.polishMax)}%"></div></div>
    <div class="row muted"><span>${pct(prog)} · ${eta}</span>${q !== null ? `<span title="Expected quality before the review roll (±${ST.quality.roll})">~${q} ${stars(q)}</span>` : ''}</div>
    ${p.kind === 'game' ? hypeRow(s, p, Math.round(expectedQuality(s, { ...p, work: Math.max(p.work, p.need) }))) : ''}
    ${c ? `<div class="lead"><span class="cluster-dot" style="background:${clusterColor(c.id)}"></span>Cluster #${c.id} builds ${formatNumber(rate)} compute-hours an hour</div>` : `<div class="warn-text" style="margin-top:4px">No servers on it yet. Pick a cluster to build it:</div>${assignButtons(s, { kind: 'dev', id: p.id }, all)}`}
    <div class="actions">${release}
      ${confirm ? `${btn('confirm-cancel-project', 'Drop it', { id: p.id }, null, 'The budget is spent', 'danger')}${btn('keep-project', 'Keep', {}, null, 'Keep developing')}` : btn('cancel-project', 'Drop', { id: p.id }, null, 'Drop this project (the budget is spent)', 'ghost')}
    </div></div>`;
}

function gameCard(game: Game, g: LiveGame, all: Cluster[]): string {
  const s = game.state;
  const m = mods(s);
  const host = hostCluster(s, g, all);
  const demand = gameDemand(g, s.tick);
  const capacity = gameCapacity(s, g, m, all);
  const load = capacity > 0 ? demand / capacity : 1;
  const status = !host ? '<span class="neg">Offline: no servers host it</span>' : g.served < 1 ? `<span class="neg">Lagging: ${Math.floor(g.served * 100)}% served. Players are leaving.</span>` : load > 0.85 ? '<span class="warn-text">Servers nearly full</span>' : '<span class="pos">Running smoothly</span>';
  const dlc = contentSpec(g, 'dlc');
  const upd = contentSpec(g, 'update');
  const confirm = game.ui.confirmRetire === g.id;
  const badges = [g.launchTicks > 0 ? '<span class="chip era">🚀 Launch rush</span>' : '', g.viralTicks > 0 ? '<span class="chip warn-text">🔥 Viral</span>' : '', g.eventTicks > 0 ? `<span class="chip pos" title="Live event: ×${ST.event.mult} players, ×${ST.event.payMult} spend, freshness holds">🎉 ${EVENT_NAME[g.genre]} ${Math.ceil(g.eventTicks / BALANCE.time.ticksPerDay)}d</span>` : '', g.overhyped && g.launchTicks > 0 ? '<span class="chip neg" title="It fell short of its hype: the launch rating took a hit">📉 Overhyped</span>' : ''].filter(Boolean).join(' ');
  const E = ST.event;
  const dlcBtn = (cls: string) => btn('start-content', `🎁 Expansion ${formatMoney(dlc.cost)}`, { id: g.id, kind: 'dlc' }, startContentError(s, g.id, 'dlc'), `A paid expansion: ${formatNumber(dlc.need)} compute-hours of work. Brings players back and sells to ${pct(ST.dlc.attach)} of them`, cls);
  const updBtn = (cls: string) => btn('start-content', '🛠 Update', { id: g.id, kind: 'update' }, startContentError(s, g.id, 'update'), `A free patch: ${formatNumber(upd.need)} compute-hours. Rating +${ST.update.sentiment}, quality +${ST.update.quality} for good`, cls);
  const evtBtn = (cls: string) => btn('start-event', `🎉 Event ${formatMoney(eventCost(g))}`, { id: g.id }, startEventError(s, g.id), `${eventTitle(s, g)}: for ${E.days} days, ×${E.mult} players, ×${E.payMult} spend, ×${E.fanMult} fans, and freshness holds. Needs room on its servers`, cls);
  // One primary action, picked from what the game needs most: fresh content, a fix, or a party.
  const fading = g.freshness < 0.5;
  const rough = g.sentiment < Math.min(60, g.quality);
  const primary = fading ? dlcBtn('primary') : rough ? updBtn('primary') : startEventError(s, g.id) === null ? evtBtn('primary') : '';
  const rest = [fading ? '' : dlcBtn('small'), rough ? '' : updBtn('small'), primary.includes('start-event') ? '' : evtBtn('small'), btn('sequel', '2️⃣ Sequel', { id: g.id }, null, 'Start a sequel: same genre, a quality bonus and a bigger launch', 'small')].join('');
  return `<div class="card live-game">
    <div class="row"><span class="title">${GENRE_ICON[g.genre]} ${esc(g.title)}${g.id === s.company.flagship ? ' <span class="chip era" title="The game that started it all">your first</span>' : ''}</span><span class="stars" title="Rating ${Math.round(g.sentiment)}/100 (quality ${g.quality})">${stars(g.sentiment)}</span></div>
    <div class="row wrap muted" style="margin-top:2px"><span>${GENRE_LABEL[g.genre]} · ${SIZE_LABEL[g.size]} · ${MODEL_LABEL[g.model]}</span>${badges}</div>
    <div class="stat-grid">
      <div class="stat-tile" title="Peak ${formatNumber(g.peak)}"><small>Players</small><b>${formatNumber(g.players)}</b></div>
      <div class="stat-tile"><small>Earning</small><b>${formatMoney(g.lastRevenue, g.lastRevenue < 10 ? 2 : 0)}/h</b></div>
      <div class="stat-tile" title="Content brings it back"><small>Fresh</small><b class="${fading ? 'warn-text' : ''}">${pct(g.freshness)}</b></div>
      <div class="stat-tile" title="${formatNumber(demand)} of ${formatNumber(capacity)} compute"><small>Servers</small><b class="${load > 1 ? 'neg' : load > 0.85 ? 'warn-text' : ''}">${pct(Math.min(9.99, load))}</b></div></div>
    <div class="bar ${load > 1 ? 'bad' : load > 0.85 ? 'warn' : ''}"><div style="width:${Math.min(100, 100 * load)}%"></div></div>
    <div class="row">${status}${host ? `<span class="muted"><span class="cluster-dot" style="background:${clusterColor(host.id)}"></span>#${host.id}</span>` : ''}</div>
    ${host ? '' : assignButtons(s, { kind: 'live', id: g.id }, all, ST.genres[g.genre].latency)}
    ${primary ? `<div class="actions">${primary}</div>` : ''}
    <div class="actions">${rest}
      ${confirm ? `${btn('confirm-retire', 'Shut it down', { id: g.id }, null, 'Players leave; its servers go back to gigs', 'danger')}${btn('keep-game', 'Keep', {}, null, 'Keep it running')}` : btn('retire-game', 'Retire', { id: g.id }, null, 'Shut it down and free its servers', 'ghost')}
    </div></div>`;
}

function chips<T extends string>(act: string, ids: readonly T[], current: T, label: (id: T) => string, locked: (id: T) => string | null, title: (id: T) => string): string {
  return `<div class="chips">${ids
    .map((id) => {
      const lock = locked(id);
      return `<button class="small ${id === current ? 'active' : ''} ${lock ? 'disabled' : ''}" data-act="${act}" data-id="${id}" title="${esc(lock ?? title(id))}">${lock ? '🔒 ' : ''}${label(id)}</button>`;
    })
    .join('')}</div>`;
}

function newGameCard(game: Game, open: boolean): string {
  const s = game.state;
  if (!open) return `<div class="actions"><button class="block" data-act="new-game-toggle">＋ Start a new game</button></div>`;
  const pick = game.ui.newGame;
  const spec = { genre: pick.genre, size: pick.size, model: pick.model };
  const err = startGameError(s, spec);
  const g = ST.genres[pick.genre];
  const sz = ST.sizes[pick.size];
  const lockText = (era: number) => `Opens in the ${tierDef(era as Tier).name}`;
  return `<div class="card new-game"><div class="row"><span class="title">New game</span><button class="icon" data-act="new-game-toggle" title="Close">✕</button></div>
    <div class="muted" style="font-size:11.5px;margin-top:6px">Genre</div>
    ${chips<Genre>('pick-genre', GENRE_IDS, pick.genre, (id) => `${GENRE_ICON[id]} ${GENRE_LABEL[id]}`, (id) => (genreOpen(s, id) ? null : lockText(ST.genres[id].tier)), (id) => GENRE_BLURB[id])}
    <div class="muted" style="font-size:11.5px">Size</div>
    ${chips<GameSize>('pick-size', SIZE_IDS, pick.size, (id) => SIZE_LABEL[id], (id) => (sizeOpen(s, id) ? null : lockText(ST.sizes[id].tier)), (id) => `${formatNumber(ST.sizes[id].work)} compute-hours, ${formatMoney(ST.sizes[id].cost)}, about ${formatNumber(ST.sizes[id].audience)} players`)}
    <div class="muted" style="font-size:11.5px">How it earns</div>
    ${chips<BizModel>('pick-model', MODEL_IDS, pick.model, (id) => MODEL_LABEL[id], () => null, (id) => MODEL_BLURB[id])}
    <div class="lead">${GENRE_BLURB[pick.genre]}. Needs ${formatNumber(sz.work)} compute-hours; each player needs ${g.computePerPlayer} compute.${s.studio.trend === pick.genre ? ' <span class="pos">Trending now!</span>' : ''}${competitionMult(s, pick.genre) < 1 ? ` <span class="neg">A hot rival game: −${Math.round(100 * (1 - competitionMult(s, pick.genre)))}% players</span>` : s.studio.rivals.games.some((r) => r.genre === pick.genre) ? ' <span class="warn-text">A rival game is coming in this genre</span>' : ''}</div>
    <div class="actions">${btn('start-game', `Start it · ${formatMoney(projectCost(pick.size))}`, {}, err, 'Pay the budget and start developing', 'primary')}</div>
  </div>`;
}

/** v1.0 the 📰 Market card (DESIGN §24.3): rival games announced or hot, and the Game Awards race. */
function marketCard(s: GameState): string {
  const DAY = BALANCE.time.ticksPerDay;
  const RV = ST.rivals;
  const st = s.studio;
  const mine = (genre: Genre) => st.games.some((g) => g.genre === genre) || st.projects.some((p) => p.kind === 'game' && p.genre === genre);
  const rows = [...st.rivals.games]
    .sort((a, b) => a.launchesAt - b.launchesAt)
    .map((r) => {
      const hot = rivalHot(s, r);
      const when = hot ? `hot, ${Math.ceil((r.hotUntil - s.tick) / DAY)}d left` : `out in ${Math.max(1, Math.ceil((r.launchesAt - s.tick) / DAY))}d`;
      const hit = Math.round(100 * RV.steal * (r.quality / 100));
      const cls = mine(r.genre) ? (hot ? 'neg' : 'warn-text') : 'muted';
      return `<div class="row" title="${esc(`${RIVAL_STUDIOS[r.studio]}. While hot, your ${GENRE_LABEL[r.genre]} games (and launches) get ${hit}% fewer players.`)}"><span>${GENRE_ICON[r.genre]} ${esc(r.title)} <span class="muted">${stars(r.quality)}</span></span><span class="${cls}">${when}${hot ? ` · −${hit}%` : ''}</span></div>`;
    })
    .join('');
  const until = Math.ceil((YEAR_TICKS - (s.tick % YEAR_TICKS)) / DAY);
  const yours = st.year.best ? `${esc(st.year.best.title)} (${st.year.best.quality})` : '<span class="muted">no release yet</span>';
  const theirs = st.year.rivalBest ? `${esc(st.year.rivalBest.title)} (${st.year.rivalBest.quality})` : '<span class="muted">none yet</span>';
  const last = st.awards[st.awards.length - 1];
  const history = st.awards.length
    ? `<details><summary class="muted">Past awards (${st.awards.filter((a) => a.result === 'won').length} won)</summary>${[...st.awards]
        .reverse()
        .map((a) => `<div class="row"><span>Year ${a.year}: ${AWARD_LABEL[a.result]}</span><span class="muted">${a.title ? esc(a.title) : '—'}${a.rivalTitle && a.result !== 'won' ? ` · winner ${esc(a.rivalTitle)}` : ''}</span></div>`)
        .join('')}</details>`
    : '';
  const intro = effectiveTier(s) < RV.fromTier ? `<div class="muted">Rival studios start releasing games in the ${tierDef(RV.fromTier as Tier).name}.</div>` : '';
  const hot = st.rivals.games.some((r) => rivalHot(s, r) && mine(r.genre));
  return `<details class="card market" ${hot ? 'open' : ''}><summary><span class="title" style="color:var(--text)">📰 Market</span> <span class="muted" title="Your best new game this year against the rivals' best, by quality">· 🏆 Awards in ${until}d${hot ? ' · <span class="neg">a hot rival</span>' : ''}</span></summary>
    ${intro}${rows || (intro ? '' : '<div class="muted">No rival games announced right now.</div>')}
    <div class="kv" style="margin-top:4px"><div class="k">Your best</div><div>${yours}</div><div class="k">Rivals' best</div><div>${theirs}</div></div>
    ${last ? `<div class="muted">Last year: ${AWARD_LABEL[last.result]}</div>` : ''}${history}</details>`;
}

export function renderStudio(game: Game): string {
  const s = game.state;
  const st = s.studio;
  const all = clusters(s);
  const DAY = BALANCE.time.ticksPerDay;
  const daysLeft = Math.max(0, Math.ceil((st.trendUntil - s.tick) / DAY));
  const holiday = holidayAt(s.tick);
  const next = nextHoliday(s.tick);
  const holidayText = holiday
    ? `<span class="pos" title="Every live game: ×${ST.holiday.mult} players">${HOLIDAY_ICON[holiday]} ${HOLIDAY_LABEL[holiday]}: ${Math.ceil((holidayEnd(holiday, yearOf(s.tick)) - s.tick) / DAY)}d left</span>`
    : `<span title="Holidays bring ×${ST.holiday.mult} players to every live game">${HOLIDAY_ICON[next.id]} ${HOLIDAY_LABEL[next.id]} in ${Math.ceil((next.startsAt - s.tick) / DAY)}d</span>`;
  const head = `<div class="row muted" style="margin:0 2px 8px"><span title="Fans raise every game's audience (×${fanBoost(st.fans).toFixed(2)} now) and the next launch. They fade if you stop releasing.">❤ ${formatNumber(st.fans)} fans</span>
    <span title="Trending genres get a quality bonus at release">📈 ${GENRE_ICON[st.trend]} ${GENRE_LABEL[st.trend]} ${daysLeft}d</span>${holidayText}</div>`;
  const projects = st.projects.length ? `<h4>In development</h4>${st.projects.map((p) => projectCard(game, p, all)).join('')}` : '';
  const live = st.games.length ? `<h4>Live</h4>${st.games.map((g) => gameCard(game, g, all)).join('')}` : '';
  const empty = !st.projects.length && !st.games.length;
  const open = game.ui.newGameOpen || empty;
  const intro = empty ? '<div class="card quiet empty-state"><span class="big">🎮</span>No game in the works. Start one, then put a cluster of servers on it to build it.</div>' : '';
  const past = st.past.length
    ? `<details class="card"><summary>Past games (${st.past.length})</summary>${st.past
        .map((g) => `<div class="row"><span>${GENRE_ICON[g.genre]} ${esc(g.title)}</span><span class="muted">${stars(g.quality)} · peak ${formatNumber(g.peak)} · ${formatMoney(g.revenue)}</span></div>`)
        .join('')}</details>`
    : '';
  // v2.0 (DESIGN §25.3): one game at a time until the Data Hall: the form waits, with a reason.
  const oneGame = effectiveTier(s) < ST.secondGameEra && !empty;
  const mmo = flagshipTitle(s);
  const later = oneGame ? `<div class="card quiet"><div class="lead" style="margin:0">One game at a time until the ${tierDef(ST.secondGameEra as Tier).name}. Keep ${esc(mmo ?? 'your game')} alive: <b>updates</b> win back reviews, <b>expansions</b> open new lands and bring new players for good.</div></div>` : newGameCard(game, open);
  return `${head}${intro}${projects}${live}${later}${marketCard(s)}${past}`;
}

/** Registers the Studio tab's buttons. */
export function attachStudio(game: Game): void {
  const id = (data: DOMStringMap) => Number(data.id);
  game.acts['new-game-toggle'] = () => {
    game.ui.newGameOpen = !game.ui.newGameOpen;
  };
  game.acts['pick-genre'] = (data) => {
    game.ui.newGame.genre = data.id as Genre;
  };
  game.acts['pick-size'] = (data) => {
    game.ui.newGame.size = data.id as GameSize;
  };
  game.acts['pick-model'] = (data) => {
    game.ui.newGame.model = data.id as BizModel;
  };
  game.acts['start-game'] = () => {
    if (game.dispatch(startGame(game.state, { ...game.ui.newGame }))) {
      game.audio.play('chime');
      game.ui.newGameOpen = false;
    }
  };
  game.acts.sequel = (data) => {
    const g = game.state.studio.games.find((x) => x.id === id(data));
    if (g && game.dispatch(startGame(game.state, { genre: g.genre, size: game.ui.newGame.size, model: g.model, sequelOf: g.id }))) game.audio.play('chime');
  };
  game.acts['set-task'] = (data) => {
    const task: Task | null = data.kind === 'dev' || data.kind === 'live' ? { kind: data.kind, id: id(data) } : null;
    game.dispatch(setClusterTask(game.state, Number(data.rack), task));
  };
  game.acts['release-project'] = (data) => {
    if (game.dispatch(releaseProject(game.state, id(data)))) game.audio.play('fanfare');
  };
  game.acts['cancel-project'] = (data) => {
    game.ui.confirmCancelProject = id(data);
  };
  game.acts['confirm-cancel-project'] = (data) => {
    game.ui.confirmCancelProject = null;
    game.dispatch(cancelProject(game.state, id(data)));
  };
  game.acts['keep-project'] = () => {
    game.ui.confirmCancelProject = null;
  };
  game.acts.market = (data) => {
    if (game.dispatch(marketProject(game.state, id(data), data.campaign as CampaignId))) game.audio.play('chime');
  };
  game.acts['start-event'] = (data) => {
    if (game.dispatch(startEvent(game.state, id(data)))) game.audio.play('fanfare');
  };
  game.acts['start-content'] = (data) => {
    if (game.dispatch(startContent(game.state, id(data), data.kind === 'dlc' ? 'dlc' : 'update'))) game.audio.play('chime');
  };
  game.acts['retire-game'] = (data) => {
    game.ui.confirmRetire = id(data);
  };
  game.acts['confirm-retire'] = (data) => {
    game.ui.confirmRetire = null;
    game.dispatch(retireGame(game.state, id(data)));
  };
  game.acts['keep-game'] = () => {
    game.ui.confirmRetire = null;
  };
}

/** Role buttons for a rack's Cluster card: contracts, develop a project, or host a game. */
export function clusterRoleButtons(s: GameState, rackId: number): string {
  const options: [Task | null, string][] = [[null, '🤝 Gigs'], ...s.studio.projects.map((p): [Task, string] => [{ kind: 'dev', id: p.id }, `🔨 Develop ${p.title}`]), ...s.studio.games.map((g): [Task, string] => [{ kind: 'live', id: g.id }, `🎮 Host ${g.title}`])];
  return `<div class="chips">${options
    .map(([task, label]) => {
      const err = setClusterTaskError(s, rackId, task);
      const current = err === 'The cluster already does that';
      return `<button class="small ${current ? 'active' : err ? 'disabled' : ''}" data-act="set-task" data-rack="${rackId}" data-kind="${task?.kind ?? 'none'}" data-id="${task?.id ?? 0}" title="${esc(current ? 'What this cluster does now' : (err ?? 'Put the whole cluster on this (its servers reboot)'))}">${esc(label)}</button>`;
    })
    .join('')}</div>`;
}
