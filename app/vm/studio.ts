// The Studio tab's view-model (rebuild step 8.5, DESIGN §23.2–23.3, §24): projects in development, live games, the
// new-game form, the Market card and the studio's history. Pure: it reads the Game (and what the form has picked)
// and returns plain data; every button carries the command it sends. Ported from src/render/studio.ts.
import { BALANCE, CAMPAIGN_IDS, GENRE_IDS, MODEL_IDS, NAMES, SIZE_IDS, type BizModel, type EraId, type GameSize, type Genre } from '../../content/index';
import { derive, effectiveEra, eraDef, type Cluster, type Game, type LiveGame, type Project, type Task } from '../../core/index';
import { availability } from '../../core/queries/availability';
import { holidayAt, holidayEnd, nextHoliday, YEAR_TICKS, yearOf } from '../../core/queries/calendar';
import { clusterCompute } from '../../core/queries/network';
import {
  campaignCost, competitionMult, devCluster, devRate, eventCost, expectedBar, expectedQuality, fanBoost, flagshipTitle, gameCapacity, gameDemand,
  genreOpen, hostCluster, hypeAfter, hypeBoost, overhypePenalty, progressOf, rivalHot, sizeOpen,
} from '../../core/queries/studio';
import { contentSpec, projectCost } from '../../core/queries/studioCosts';
import { formatMoney, formatNumber, stars } from '../text/format';
import {
  AWARD_LABEL, CAMPAIGN_BLURB, CAMPAIGN_LABEL, EVENT_NAME, GENRE_BLURB, GENRE_LABEL, HOLIDAY_LABEL, MODEL_BLURB,
  MODEL_LABEL, SIZE_LABEL,
} from '../text/labels';
import type { BuildOn, NewGamePick } from '../view/state';
import { plainText } from '../icons/emoji';
import type { IconId } from '../icons/index';
import { CAMPAIGN_ICON_ID, GENRE_ICON_ID, HOLIDAY_ICON_ID } from '../icons/maps';
import { clusterColor } from '../view/palette';
import { buttonFor, type ButtonVM } from './buttons';
import { taskOfCluster } from './cluster';

const ST = BALANCE.studio;
const DAY = BALANCE.time.ticksPerDay;
const PERCENT = 100;
const FADING = 0.5; // freshness below this: the game needs fresh content first
const SENTIMENT_CAP = 60; // a rating below min(this, quality) says the game needs a patch
const NEARLY_FULL = 0.85; // servers this full: a warning
const LOAD_SHOWN_MAX = 9.99; // the Servers tile stops at 999%
const ASSIGN_SHOWN = 4; // idle clusters offered at once
const SMALL_MONEY = 10; // below this an hourly income shows cents

const pct = (x: number): string => `${Math.round(x * PERCENT)}%`;

/** The Game Awards' result as an icon (the labels' emoji stay in app/text until M93, decision RB-L8). */
const AWARD_ICON: Record<'won' | 'nominated' | 'lost' | 'none', IconId | null> = { won: 'trophy', nominated: 'medal', lost: null, none: null };

export type Tone = '' | 'pos' | 'neg' | 'warn-text' | 'muted';
export interface TextVM {
  text: string;
  title?: string;
  tone: Tone;
  icon?: IconId;
}

export interface AssignOptionVM extends ButtonVM {
  color: string;
}
/** "Pick a cluster": the idle clusters, biggest first, or why there are none. */
export interface AssignVM {
  none: string | null;
  options: AssignOptionVM[];
}

/** A two-step button in the view: the key it arms by, whether it is armed, and the command it does. */
export interface ConfirmVM {
  key: string;
  armed: boolean;
  cmd: ButtonVM['cmd'];
}

export interface HypeVM {
  line: string;
  lineIcon: IconId;
  lineTitle: string;
  expect: TextVM;
  barPct: number;
  campaigns: ButtonVM[];
}

export interface ProjectVM {
  id: number;
  title: string;
  icon: IconId;
  /** The founding MMO, while it is still being built (M55 follow-up 2: the chip showed only once it was live). */
  first: boolean;
  kind: string;
  hero: boolean;
  barPct: number;
  progress: string;
  quality: { text: string; title: string } | null;
  hype: HypeVM | null;
  cluster: { color: string; text: string } | null;
  assign: AssignVM | null;
  release: ButtonVM;
  drop: ConfirmVM;
}

export interface BadgeVM {
  text: string;
  icon?: IconId;
  cls: string;
  title?: string;
}

export interface GameVM {
  id: number;
  title: string;
  icon: IconId;
  first: boolean;
  stars: string;
  starsTitle: string;
  sub: string;
  badges: BadgeVM[];
  tiles: { label: string; value: string; title?: string; cls: '' | 'neg' | 'warn-text' }[];
  loadPct: number;
  loadCls: '' | 'warn' | 'bad';
  status: TextVM;
  host: { id: number; color: string } | null;
  assign: AssignVM | null;
  primary: ButtonVM | null;
  rest: ButtonVM[];
  retire: ConfirmVM;
}

export interface PickVM {
  id: string;
  label: string;
  icon?: IconId;
  title: string;
  active: boolean;
  /** Why it cannot be picked yet. */
  locked: string | null;
}

/** The New game dialog's "Build on" (DESIGN §27.4): the free clusters, biggest first, and the one it will use. */
export interface BuildOnVM {
  options: { id: number; label: string; title: string; color: string }[];
  /** The cluster the game goes on once it starts, or null to assign one later. */
  chosen: number | null;
}

export type FormVM =
  | { mode: 'later'; era: string; title: string }
  | { mode: 'folded' }
  | { mode: 'open'; genres: PickVM[]; sizes: PickVM[]; models: PickVM[]; lead: string; notes: TextVM[]; start: ButtonVM; buildOn: BuildOnVM };

export interface RivalRowVM {
  title: string;
  icon: IconId;
  stars: string;
  tip: string;
  when: string;
  tone: Tone;
}

export interface MarketVM {
  /** Open by default while a hot rival hits one of your genres. */
  open: boolean;
  hot: boolean;
  until: number;
  intro: string | null;
  rows: RivalRowVM[];
  none: string | null;
  yours: string | null;
  theirs: string | null;
  last: string | null;
  /** The last award's icon (a trophy, a medal), beside `last`. */
  lastIcon: IconId | null;
  history: { summary: string; rows: { left: string; right: string }[] } | null;
}

export interface StudioVM {
  head: { fans: TextVM; trend: TextVM; holiday: TextVM };
  empty: boolean;
  projects: ProjectVM[];
  games: GameVM[];
  form: FormVM;
  market: MarketVM;
  past: { summary: string; rows: { left: string; right: string; icon: IconId }[] } | null;
}

/** What the Studio reads from the view. */
export interface StudioUi {
  newGameOpen: boolean;
  newGame: NewGamePick;
  /** The armed two-step button. */
  confirm: string | null;
  /** The dialog's Build on pick (null: the biggest free cluster). */
  newGameOn?: BuildOn;
}

/** Clusters on gigs (no studio task), biggest first: the ones a game can be put on. */
function idleClusters(g: Game): Cluster[] {
  return derive(g)
    .clusters.filter((c) => taskOfCluster(g, c) === null)
    .sort((a, b) => b.racks.length - a.racks.length || a.id - b.id);
}

function assignFor(g: Game, task: Task, latency = 1): AssignVM {
  const m = derive(g).mods;
  const idle = idleClusters(g);
  if (!idle.length) return { none: `No free servers. ${availability(g.world, 'rack').ok ? 'Place a rack, or cable more racks into a cluster (K).' : 'Place a shelf and put a tower on it.'}`, options: [] };
  return {
    none: null,
    options: idle.slice(0, ASSIGN_SHOWN).map((c: Cluster) => ({
      ...buttonFor(g, { t: 'cluster.task', rack: c.id, task }, `#${c.id} · ${formatNumber(clusterCompute(g, c, m, latency))}`, `Put cluster #${c.id} (${c.racks.length} rack${c.racks.length === 1 ? '' : 's'}) on it`),
      color: clusterColor(c.id),
    })),
  };
}

/** The hype row of a game in development (DESIGN §24.1). `q` is the quality it would finish with (no rush). */
function hypeOf(g: Game, p: Project, q: number): HypeVM {
  const MK = ST.marketing;
  const bar = expectedBar(p.hype);
  const short = overhypePenalty(q, p.hype) >= 1;
  const boost = hypeBoost(p.hype).toFixed(2);
  const expect: TextVM =
    p.hype >= 1
      ? {
          text: `players expect ~${Math.round(bar)}`,
          tone: short ? 'neg' : 'pos',
          title: short
            ? `Finished, at ~${q} quality, it would fall short: rating −${Math.round(overhypePenalty(q, p.hype))} at launch. Polish it more, or market less.`
            : p.hype >= MK.fansFrom
              ? `Deliver ~${Math.round(bar)} quality and win ~${Math.round(MK.fansPerHype * p.hype)} fans`
              : 'Players expect this much quality',
        }
      : { text: 'No hype yet', tone: 'muted' };
  return {
    line: `Hype ${Math.round(p.hype)} · launch ×${boost}`,
    lineIcon: 'megaphone',
    lineTitle: `Hype swells the launch crowd (×${boost} now) and raises what players expect. It fades while the game is in development.`,
    expect,
    barPct: Math.min(PERCENT, p.hype),
    campaigns: CAMPAIGN_IDS.map((id) => {
      const gain = Math.round(hypeAfter(p.hype, id) - p.hype);
      return buttonFor(g, { t: 'project.market', project: p.id, campaign: id }, `${CAMPAIGN_LABEL[id]} ${formatMoney(campaignCost(p.size, id))}`, `${CAMPAIGN_BLURB[id]}: hype +${gain} now. Hype fades while you develop, so market close to release.`, undefined, CAMPAIGN_ICON_ID[id]);
    }),
  };
}

function projectOf(g: Game, p: Project, ui: StudioUi): ProjectVM {
  const m = derive(g).mods;
  const prog = progressOf(p);
  const c = devCluster(g, p);
  const rate = devRate(g, p, m);
  const left = Math.max(0, p.need - p.work);
  const eta = rate > 0 && left > 0 ? `ready in ${Math.ceil(left / rate)}h` : prog >= 1 ? (prog >= ST.quality.polishMax ? 'fully polished' : 'ready: polishing adds quality') : 'paused';
  const q = p.kind === 'game' ? Math.round(expectedQuality(g.world, p, m)) : null;
  const rushed = prog < 1;
  const release = { t: 'project.release', project: p.id } as const;
  const key = `drop:${p.id}`;
  return {
    id: p.id,
    title: p.title,
    icon: GENRE_ICON_ID[p.genre],
    first: p.id === g.world.company.flagship,
    kind: p.kind === 'game' ? (p.sequelOf !== undefined ? 'Sequel' : 'New game') : p.kind === 'dlc' ? 'Expansion' : 'Update',
    hero: prog >= 1,
    barPct: Math.min(PERCENT, (PERCENT * prog) / ST.quality.polishMax),
    progress: `${pct(prog)} · ${eta}`,
    quality: q !== null ? { text: `~${q} ${stars(q)}`, title: `Expected quality before the review roll (±${ST.quality.roll})` } : null,
    hype: p.kind === 'game' ? hypeOf(g, p, Math.round(expectedQuality(g.world, { ...p, work: Math.max(p.work, p.need) }, m))) : null,
    cluster: c ? { color: clusterColor(c.id), text: `Cluster #${c.id} builds ${formatNumber(rate)} compute-hours an hour` } : null,
    assign: c ? null : assignFor(g, { kind: 'dev', id: p.id }),
    release: rushed
      ? buttonFor(g, release, 'Release early', `Release now at ${pct(prog)}: quality −${Math.round((1 - prog) * ST.quality.rushPenalty)}`, 'ghost', 'rocket')
      : buttonFor(g, release, 'Release', p.kind === 'game' ? 'Launch it on the servers that built it' : 'Release it to its players', 'primary', 'rocket'),
    drop: { key, armed: ui.confirm === key, cmd: { t: 'project.cancel', project: p.id } },
  };
}

function gameOf(g: Game, live: LiveGame, ui: StudioUi): GameVM {
  const w = g.world;
  const m = derive(g).mods;
  const E = ST.event;
  const host = hostCluster(g, live);
  const demand = gameDemand(live, w.tick);
  const capacity = gameCapacity(g, live, m);
  const load = capacity > 0 ? demand / capacity : 1;
  const dlc = contentSpec(live, 'dlc');
  const upd = contentSpec(live, 'update');
  const status: TextVM = !host
    ? { text: 'Offline: no servers host it', tone: 'neg' }
    : live.served < 1
      ? { text: `Lagging: ${Math.floor(live.served * PERCENT)}% served. Players are leaving.`, tone: 'neg' }
      : load > NEARLY_FULL
        ? { text: 'Servers nearly full', tone: 'warn-text' }
        : { text: 'Running smoothly', tone: 'pos' };
  const badges: BadgeVM[] = [];
  if (live.launchTicks > 0) badges.push({ text: 'Launch rush', icon: 'rocket', cls: 'era' });
  if (live.viralTicks > 0) badges.push({ text: 'Viral', icon: 'fire', cls: 'warn-text' });
  if (live.eventTicks > 0) badges.push({ text: `${EVENT_NAME[live.genre]} ${Math.ceil(live.eventTicks / DAY)}d`, icon: 'party', cls: 'pos', title: `Live event: ×${E.mult} players, ×${E.payMult} spend, freshness holds` });
  if (live.overhyped && live.launchTicks > 0) badges.push({ text: 'Overhyped', icon: 'trendDown', cls: 'neg', title: 'It fell short of its hype: the launch rating took a hit' });
  const fading = live.freshness < FADING;
  const rough = live.sentiment < Math.min(SENTIMENT_CAP, live.quality);
  const holiday = holidayAt(w.tick);
  const eventName = holiday ? `${EVENT_NAME[live.genre]} (${HOLIDAY_LABEL[holiday]} edition)` : EVENT_NAME[live.genre];
  const dlcBtn = (style?: ButtonVM['style']): ButtonVM => buttonFor(g, { t: 'content.start', game: live.id, kind: 'dlc' }, `Expansion ${formatMoney(dlc.cost)}`, `A paid expansion: ${formatNumber(dlc.need)} compute-hours of work. Brings players back and sells to ${pct(ST.dlc.attach)} of them`, style, 'gift');
  const updBtn = (style?: ButtonVM['style']): ButtonVM => buttonFor(g, { t: 'content.start', game: live.id, kind: 'update' }, 'Update', `A free patch: ${formatNumber(upd.need)} compute-hours. Rating +${ST.update.sentiment}, quality +${ST.update.quality} for good`, style, 'wrench');
  const evtBtn = (style?: ButtonVM['style']): ButtonVM => buttonFor(g, { t: 'event.start', game: live.id }, `Event ${formatMoney(eventCost(live))}`, `${eventName}: for ${E.days} days, ×${E.mult} players, ×${E.payMult} spend, ×${E.fanMult} fans, and freshness holds. Needs room on its servers`, style, 'party');
  // One primary action, picked from what the game needs most: fresh content, a fix, or a party.
  const eventOk = !evtBtn().off;
  const primary = fading ? dlcBtn('primary') : rough ? updBtn('primary') : eventOk ? evtBtn('primary') : null;
  const sequel = buttonFor(g, { t: 'game.start', genre: live.genre, size: ui.newGame.size, model: live.model, sequelOf: live.id }, 'Sequel', 'Start a sequel: same genre, a quality bonus and a bigger launch');
  const key = `retire:${live.id}`;
  return {
    id: live.id,
    title: live.title,
    icon: GENRE_ICON_ID[live.genre],
    first: live.id === w.company.flagship,
    stars: stars(live.sentiment),
    starsTitle: `Rating ${Math.round(live.sentiment)}/100 (quality ${live.quality})`,
    sub: `${GENRE_LABEL[live.genre]} · ${SIZE_LABEL[live.size]} · ${MODEL_LABEL[live.model]}`,
    badges,
    tiles: [
      { label: 'Players', value: formatNumber(live.players), title: `Peak ${formatNumber(live.peak)}`, cls: '' },
      { label: 'Earning', value: `${formatMoney(live.lastRevenue, live.lastRevenue < SMALL_MONEY ? 2 : 0)}/h`, cls: '' },
      { label: 'Fresh', value: pct(live.freshness), title: 'Content brings it back', cls: fading ? 'warn-text' : '' },
      { label: 'Servers', value: pct(Math.min(LOAD_SHOWN_MAX, load)), title: `${formatNumber(demand)} of ${formatNumber(capacity)} compute`, cls: load > 1 ? 'neg' : load > NEARLY_FULL ? 'warn-text' : '' },
    ],
    loadPct: Math.min(PERCENT, PERCENT * load),
    loadCls: load > 1 ? 'bad' : load > NEARLY_FULL ? 'warn' : '',
    status,
    host: host ? { id: host.id, color: clusterColor(host.id) } : null,
    assign: host ? null : assignFor(g, { kind: 'live', id: live.id }, ST.genres[live.genre].latency),
    primary,
    rest: [fading ? null : dlcBtn(), rough ? null : updBtn(), primary && !fading && !rough ? null : evtBtn(), sequel].filter((b): b is ButtonVM => b !== null),
    retire: { key, armed: ui.confirm === key, cmd: { t: 'game.retire', game: live.id } },
  };
}

function pickOf<T extends string>(ids: readonly T[], current: T, label: (id: T) => string, locked: (id: T) => string | null, title: (id: T) => string): PickVM[] {
  return ids.map((id) => ({ id, label: label(id), title: title(id), active: id === current, locked: locked(id) }));
}

function formOf(g: Game, ui: StudioUi, empty: boolean): FormVM {
  const w = g.world;
  // v2.0 (DESIGN §25.3): one game at a time until the Data Hall: the form waits, with a reason.
  if (effectiveEra(w) < ST.secondGameEra && !empty) return { mode: 'later', era: eraDef(ST.secondGameEra as EraId).name, title: flagshipTitle(w) ?? 'your game' };
  // V21: the form is a dialog the New game button opens, even with nothing in the works (it used to open by itself).
  if (!ui.newGameOpen) return { mode: 'folded' };
  const pick = ui.newGame;
  const def = ST.genres[pick.genre];
  const size = ST.sizes[pick.size];
  const lockText = (era: number): string => `Opens in the ${eraDef(era as EraId).name}`;
  const notes: TextVM[] = [];
  if (w.studio.trend === pick.genre) notes.push({ text: 'Trending now!', tone: 'pos' });
  if (competitionMult(w, pick.genre) < 1) notes.push({ text: `A hot rival game: −${Math.round(PERCENT * (1 - competitionMult(w, pick.genre)))}% players`, tone: 'neg' });
  else if (w.studio.rivals.games.some((r) => r.genre === pick.genre)) notes.push({ text: 'A rival game is coming in this genre', tone: 'warn-text' });
  return {
    mode: 'open',
    genres: pickOf<Genre>(GENRE_IDS, pick.genre, (id) => GENRE_LABEL[id], (id) => (genreOpen(w, id) ? null : lockText(ST.genres[id].tier)), (id) => GENRE_BLURB[id]),
    sizes: pickOf<GameSize>(SIZE_IDS, pick.size, (id) => SIZE_LABEL[id], (id) => (sizeOpen(w, id) ? null : lockText(ST.sizes[id].tier)), (id) => `${formatNumber(ST.sizes[id].work)} compute-hours, ${formatMoney(ST.sizes[id].cost)}, about ${formatNumber(ST.sizes[id].audience)} players`),
    models: pickOf<BizModel>(MODEL_IDS, pick.model, (id) => MODEL_LABEL[id], () => null, (id) => MODEL_BLURB[id]),
    lead: `${GENRE_BLURB[pick.genre]}. Needs ${formatNumber(size.work)} compute-hours; each player needs ${def.computePerPlayer} compute.`,
    notes,
    start: buttonFor(g, { t: 'game.start', ...pick }, `Start it · ${formatMoney(projectCost(pick.size))}`, 'Pay the budget and start developing', 'primary'),
    buildOn: buildOnOf(g, ui.newGameOn ?? null),
  };
}

/** Build on: every free cluster, and the one picked (by default the biggest; 'none' leaves it for later). */
function buildOnOf(g: Game, on: BuildOn): BuildOnVM {
  const m = derive(g).mods;
  const options = idleClusters(g).map((c) => ({
    id: c.id,
    label: `Cluster #${c.id} · ${formatNumber(clusterCompute(g, c, m))} compute`,
    title: `${c.racks.length} rack${c.racks.length === 1 ? '' : 's'} on gigs now`,
    color: clusterColor(c.id),
  }));
  const chosen = on === 'none' ? null : (options.find((o) => o.id === on) ?? options[0])?.id ?? null;
  return { options, chosen };
}

/** v1.0 the Market card (DESIGN §24.3): rival games announced or hot, and the Game Awards race. */
function marketOf(g: Game): MarketVM {
  const w = g.world;
  const RV = ST.rivals;
  const st = w.studio;
  const mine = (genre: Genre): boolean => st.games.some((x) => x.genre === genre) || st.projects.some((p) => p.kind === 'game' && p.genre === genre);
  const rows = [...st.rivals.games]
    .sort((a, b) => a.launchesAt - b.launchesAt)
    .map((r): RivalRowVM => {
      const hot = rivalHot(w, r);
      const hit = Math.round(PERCENT * RV.steal * (r.quality / PERCENT));
      const when = hot ? `hot, ${Math.ceil((r.hotUntil - w.tick) / DAY)}d left` : `out in ${Math.max(1, Math.ceil((r.launchesAt - w.tick) / DAY))}d`;
      return {
        title: r.title,
        icon: GENRE_ICON_ID[r.genre],
        stars: stars(r.quality),
        tip: `${NAMES.RIVAL_STUDIOS[r.studio] ?? 'A rival studio'}. While hot, your ${GENRE_LABEL[r.genre]} games (and launches) get ${hit}% fewer players.`,
        when: `${when}${hot ? ` · −${hit}%` : ''}`,
        tone: mine(r.genre) ? (hot ? 'neg' : 'warn-text') : 'muted',
      };
    });
  const intro = effectiveEra(w) < RV.fromTier ? `Rival studios start releasing games in the ${eraDef(RV.fromTier as EraId).name}.` : null;
  const last = st.awards[st.awards.length - 1];
  const hot = st.rivals.games.some((r) => rivalHot(w, r) && mine(r.genre));
  return {
    open: hot,
    hot,
    until: Math.ceil((YEAR_TICKS - (w.tick % YEAR_TICKS)) / DAY),
    intro,
    rows,
    none: rows.length || intro ? null : 'No rival games announced right now.',
    yours: st.year.best ? `${st.year.best.title} (${st.year.best.quality})` : null,
    theirs: st.year.rivalBest ? `${st.year.rivalBest.title} (${st.year.rivalBest.quality})` : null,
    last: last ? `Last year: ${plainText(AWARD_LABEL[last.result])}` : null,
    lastIcon: last ? AWARD_ICON[last.result] : null,
    history: st.awards.length
      ? {
          summary: `Past awards (${st.awards.filter((a) => a.result === 'won').length} won)`,
          rows: [...st.awards].reverse().map((a) => ({ left: `Year ${a.year}: ${plainText(AWARD_LABEL[a.result])}`, right: `${a.title ?? '—'}${a.rivalTitle && a.result !== 'won' ? ` · winner ${a.rivalTitle}` : ''}` })),
        }
      : null,
  };
}

export function studioVM(g: Game, ui: StudioUi): StudioVM {
  const w = g.world;
  const st = w.studio;
  const holiday = holidayAt(w.tick);
  const next = nextHoliday(w.tick);
  const holidayText: TextVM = holiday
    ? { text: `${HOLIDAY_LABEL[holiday]}: ${Math.ceil((holidayEnd(holiday, yearOf(w.tick)) - w.tick) / DAY)}d left`, icon: HOLIDAY_ICON_ID[holiday], tone: 'pos', title: `Every live game: ×${ST.holiday.mult} players` }
    : { text: `${HOLIDAY_LABEL[next.id]} in ${Math.ceil((next.startsAt - w.tick) / DAY)}d`, icon: HOLIDAY_ICON_ID[next.id], tone: '', title: `Holidays bring ×${ST.holiday.mult} players to every live game` };
  const empty = !st.projects.length && !st.games.length;
  return {
    head: {
      fans: { text: `${formatNumber(st.fans)} fans`, icon: 'heart', tone: '', title: `Fans raise every game's audience (×${fanBoost(st.fans).toFixed(2)} now) and the next launch. They fade if you stop releasing.` },
      trend: { text: `Trend: ${GENRE_LABEL[st.trend]} ${Math.max(0, Math.ceil((st.trendUntil - w.tick) / DAY))}d`, icon: GENRE_ICON_ID[st.trend], tone: '', title: 'Trending genres get a quality bonus at release' },
      holiday: holidayText,
    },
    empty,
    projects: st.projects.map((p) => projectOf(g, p, ui)),
    games: st.games.map((x) => gameOf(g, x, ui)),
    form: formOf(g, ui, empty),
    market: marketOf(g),
    past: st.past.length
      ? { summary: `Past games (${st.past.length})`, rows: st.past.map((x) => ({ left: x.title, icon: GENRE_ICON_ID[x.genre], right: `${stars(x.quality)} · peak ${formatNumber(x.peak)} · ${formatMoney(x.revenue)}` })) }
      : null,
  };
}
