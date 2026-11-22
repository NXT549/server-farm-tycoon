// Rebuild step 4.5 (docs/ARCHITECTURE.md Part 3, Phase 4): the studio group (game.start, project.market /
// release / cancel, content.start, event.start, game.retire) against the legacy startGame, marketProject,
// releaseProject, cancelProject, startContent, startEvent and retireGame. Cases: every such action in the
// golden games, then every action with every argument on sampled bot days and on states built to reach each
// refusal (rich, broke, everything unlocked, projects ready, games with events running). Refusals, warnings
// and notices are rendered back into the legacy English and must match it.
import { reasonText as appReasonText } from '../../app/text/en';
import { describe, expect, it } from 'vitest';
import { CAMPAIGN_IDS, GENRE_IDS, MODEL_IDS, SIZE_IDS, type BizModel, type CampaignId, type GameSize, type Genre } from '../../content/index';
import type { ApplyResult, Command, GameEvent, Reason } from '../../core/index';
import * as actions from '../../src/actions';
import { BALANCE } from '../../src/balance';
import { CAMPAIGN_LABEL, EVENT_NAME, GENRE_LABEL, HOLIDAY_LABEL, SIZE_LABEL, reviewQuote } from '../../src/entities';
import { formatMoney } from '../../src/format';
import { tierDef } from '../../src/sim/modifiers';
import { eraLabel } from '../../src/sim/progression';
import { stars } from '../../src/sim/studio';
import type { GameState, Tier } from '../../src/state';
import { GOLDEN, checkCommand, reasonOf, replayGolden, sampleDays } from './commands';

const TIMEOUT_MS = 1_500_000;
const NAMES = new Set(['startGame', 'marketProject', 'releaseProject', 'cancelProject', 'startContent', 'startEvent', 'retireGame']);
const EVERY = 4;
const RICH = 1e12;
const ST = BALANCE.studio;
const DAY = BALANCE.time.ticksPerDay;

// ---- the legacy English, from the codes ----

function reasonText(r: Reason): string {
  switch (r.code) {
    case 'companyBankrupt':
      return 'Game over';
    case 'companySold':
      return 'The company has been sold';
    case 'unknownGame':
      return 'Unknown game';
    case 'genreLocked':
      return `${GENRE_LABEL[r.genre as Genre]} games open at ${eraLabel(r.era as Tier)}`;
    case 'sizeLocked':
      return `${SIZE_LABEL[r.size as GameSize]} games open at ${eraLabel(r.era as Tier)}`;
    case 'projectsFull':
      return `The studio can run ${String(r.max)} projects at once`;
    case 'oneGameAtATime':
      return `One game at a time until the ${tierDef(r.era as Tier).name}: keep your MMO alive`;
    case 'noSequelSource':
      return 'No such game to follow up';
    case 'noCash':
      return `Not enough cash (${formatMoney(r.need as number)} needed)`;
    case 'noProject':
      return 'No such project';
    case 'unknownCampaign':
      return 'Unknown campaign';
    case 'notMarketable':
      return 'Only new games can be marketed';
    case 'campaignLocked':
      return `${CAMPAIGN_LABEL[r.campaign as CampaignId]} opens at ${eraLabel(r.era as Tier)}`;
    case 'campaignRan':
      return `Already ran a ${CAMPAIGN_LABEL[r.campaign as CampaignId].toLowerCase()} for it`;
    case 'notReady':
      return `Not ready: at least ${String(r.percent)}% done`;
    case 'gameGone':
      return 'Its game is no longer live';
    case 'noGame':
      return 'No such game';
    case 'contentInWorks':
      return `${r.kind === 'dlc' ? 'A DLC' : 'An update'} for it is already in the works`;
    case 'eventsLocked':
      return `Live events open at ${eraLabel(r.era as Tier)}`;
    case 'eventRunning':
      return 'An event is already running';
    case 'eventCooldown':
      return `The next event can start in ${String(r.days)}d`;
    default:
      return `unrendered reason ${r.code}`;
  }
}

const people = (n: number): string => Math.round(n).toLocaleString('en-US');

/** The legacy toast for one of this group's events, and its level. */
function toastOf(e: GameEvent): { level: 'info' | 'warn'; text: string } | null {
  switch (e.t) {
    case 'game.released':
      return { level: 'info', text: `🚀 ${e.title} is out! Quality ${e.quality} (${stars(e.quality)}), ${people(e.players)} players on day one. ${reviewQuote(e.quality, e.game)}` };
    case 'game.overhyped':
      return { level: 'warn', text: `📉 Reviews call ${e.title} overhyped: players expected ${Math.round(e.expected)}, rating −${Math.round(e.penalty)}` };
    case 'game.hypeDelivered':
      return { level: 'info', text: `📣 ${e.title} lived up to the hype: +${people(e.fans)} fans` };
    case 'dlc.released':
      return { level: 'info', text: `🎁 ${e.title} is out: ${formatMoney(e.sales)} in DLC sales, and players are coming back` };
    case 'update.released':
      return { level: 'info', text: `🛠 ${e.title} is out: reviews pick up` };
    case 'liveEvent.started': {
      const name = e.holiday ? `${EVENT_NAME[e.genre]} (${HOLIDAY_LABEL[e.holiday]} edition)` : EVENT_NAME[e.genre];
      return { level: 'info', text: `🎉 ${name} starts in ${e.title}: ×${e.mult} players for ${e.days} days. Make room on its cluster` };
    }
    default:
      return null;
  }
}

/** What the legacy action returns as notice and warning, from the core's events. */
function textsOf(events: GameEvent[]): { notice: string | undefined; warning: string | undefined } {
  const toasts = events.flatMap((e) => toastOf(e) ?? []);
  const info = toasts.filter((t) => t.level === 'info').map((t) => t.text);
  const warn = toasts.find((t) => t.level !== 'info')?.text;
  return { notice: info.length ? info.join(' · ') : undefined, warning: warn };
}

// ---- running one case ----

const seen = new Map<string, number>();
const note = (key: string) => seen.set(key, (seen.get(key) ?? 0) + 1);

interface Spec {
  genre: Genre;
  size: GameSize;
  model: BizModel;
  sequelOf?: number;
}

function commandFor(name: string, args: unknown[]): Command {
  switch (name) {
    case 'startGame': {
      const spec = args[0] as Spec;
      return { t: 'game.start', genre: spec.genre, size: spec.size, model: spec.model, ...(spec.sequelOf !== undefined ? { sequelOf: spec.sequelOf } : {}) };
    }
    case 'marketProject':
      return { t: 'project.market', project: args[0] as number, campaign: args[1] as CampaignId };
    case 'releaseProject':
      return { t: 'project.release', project: args[0] as number };
    case 'cancelProject':
      return { t: 'project.cancel', project: args[0] as number };
    case 'startContent':
      return { t: 'content.start', game: args[0] as number, kind: args[1] as 'dlc' | 'update' };
    case 'startEvent':
      return { t: 'event.start', game: args[0] as number };
    case 'retireGame':
      return { t: 'game.retire', game: args[0] as number };
  }
  throw new Error(`not a studio action: ${name}`);
}

function legacyRun(s: GameState, c: Command): actions.ActionResult {
  switch (c.t) {
    case 'game.start':
      return actions.startGame(s, { genre: c.genre, size: c.size, model: c.model, ...(c.sequelOf !== undefined ? { sequelOf: c.sequelOf } : {}) });
    case 'project.market':
      return actions.marketProject(s, c.project, c.campaign);
    case 'project.release':
      return actions.releaseProject(s, c.project);
    case 'project.cancel':
      return actions.cancelProject(s, c.project);
    case 'content.start':
      return actions.startContent(s, c.game, c.kind);
    case 'event.start':
      return actions.startEvent(s, c.game);
    case 'game.retire':
      return actions.retireGame(s, c.game);
  }
  throw new Error(`not a studio command: ${c.t}`);
}

function compare(before: GameState, legacy: actions.ActionResult, c: Command, at: string): ApplyResult {
  const { result } = checkCommand(before, legacy, c, at);
  if (legacy.ok) {
    if (!result.ok) throw new Error(`${at}: refused`);
    const texts = textsOf(result.events);
    expect(texts.notice, `${at}: notice`).toBe(legacy.notice);
    expect(texts.warning, `${at}: warning`).toBe(legacy.warning);
    note(`${c.t}:ok`);
    for (const e of result.events) note(`event:${e.t}`);
  } else {
    const r = reasonOf(result);
    expect(reasonText(r), `${at}: reason text`).toBe(legacy.reason);
    expect(appReasonText(r, c.t), `${at}: app text`).toBe(legacy.reason);
    note(`${c.t}:${r.code}`);
  }
  return result;
}

function check(s: GameState, c: Command, at: string): void {
  compare(s, legacyRun(s, c), c, at);
}

// ---- building cases ----

function edit(s: GameState, f: (d: GameState) => void): GameState {
  const d = structuredClone(s);
  f(d);
  return d;
}

/** Every action of the group with every argument on `s`. */
function everything(s: GameState, at: string, full: boolean): void {
  const gameIds = [...s.studio.games.map((g) => g.id), ...s.studio.past.map((g) => g.id), -1, s.nextId, 0.5];
  const projectIds = [...s.studio.projects.map((p) => p.id), ...s.studio.games.map((g) => g.id), -1, s.nextId];
  const genres = full ? GENRE_IDS : GENRE_IDS.slice(0, 2);
  for (const genre of genres) for (const size of SIZE_IDS) for (const model of MODEL_IDS) check(s, { t: 'game.start', genre, size, model }, `${at} start ${genre}/${size}/${model}`);
  check(s, { t: 'game.start', genre: 'nope' as Genre, size: 'small', model: MODEL_IDS[0] }, `${at} start unknown`);
  for (const sequelOf of gameIds) check(s, { t: 'game.start', genre: GENRE_IDS[0], size: 'small', model: MODEL_IDS[0], sequelOf }, `${at} sequel ${sequelOf}`);
  for (const id of projectIds) {
    for (const campaign of CAMPAIGN_IDS) check(s, { t: 'project.market', project: id, campaign }, `${at} market ${id} ${campaign}`);
    check(s, { t: 'project.market', project: id, campaign: 'nope' as CampaignId }, `${at} market ${id} unknown`);
    check(s, { t: 'project.release', project: id }, `${at} release ${id}`);
    check(s, { t: 'project.cancel', project: id }, `${at} cancel ${id}`);
  }
  for (const id of gameIds) {
    check(s, { t: 'content.start', game: id, kind: 'dlc' }, `${at} dlc ${id}`);
    check(s, { t: 'content.start', game: id, kind: 'update' }, `${at} update ${id}`);
    check(s, { t: 'event.start', game: id }, `${at} event ${id}`);
    check(s, { t: 'game.retire', game: id }, `${at} retire ${id}`);
  }
}

/** Every project finished, ready to release. */
function allDone(d: GameState): void {
  for (const p of d.studio.projects) p.work = p.need;
}

/** Variants that reach what the bot's own days rarely do. */
function variants(s: GameState): [string, GameState][] {
  const out: [string, GameState][] = [
    ['as played', s],
    ['broke', edit(s, (d) => (d.cash = 0))],
    ['rich, first era', edit(s, (d) => ((d.cash = RICH), (d.tier = 1), (d.flags.unlockAll = false)))],
    ['rich, everything open', edit(s, (d) => ((d.cash = RICH), (d.flags.unlockAll = true)))],
    ['rich, projects done', edit(s, (d) => ((d.cash = RICH), (d.flags.unlockAll = true), allDone(d)))],
    ['broke, projects done', edit(s, (d) => ((d.cash = 0), allDone(d)))],
    ['rich, projects barely started', edit(s, (d) => ((d.cash = RICH), (d.flags.unlockAll = true), d.studio.projects.forEach((p) => (p.work = p.need * ST.quality.rushFrom * 0.9))))],
    [
      'events running and ready',
      edit(s, (d) => {
        d.cash = RICH;
        d.flags.unlockAll = true;
        d.studio.games.forEach((g, i) => {
          if (i % 2 === 0) g.eventTicks = DAY;
          else g.eventReadyAt = d.tick + DAY * 2.5;
        });
      }),
    ],
    [
      'content in the works',
      edit(s, (d) => {
        d.cash = RICH;
        d.flags.unlockAll = true;
        for (const g of d.studio.games) {
          for (const kind of ['dlc', 'update'] as const) d.studio.projects.push({ id: d.nextId++, kind, title: `${g.title} ${kind}`, genre: g.genre, size: g.size, model: g.model, gameId: g.id, work: 1, need: 5, startedAt: d.tick, hype: 0, campaigns: [] });
        }
      }),
    ],
    [
      'overhyped',
      edit(s, (d) => {
        d.cash = RICH;
        d.flags.unlockAll = true;
        allDone(d);
        for (const p of d.studio.projects) p.hype = p.hype > 0 ? p.hype : 40;
      }),
    ],
    [
      'projects full',
      edit(s, (d) => {
        d.cash = RICH;
        d.flags.unlockAll = true;
        const genre = GENRE_IDS[0];
        while (d.studio.projects.length < ST.maxProjects) d.studio.projects.push({ id: d.nextId++, kind: 'game', title: `Filler ${d.nextId}`, genre, size: 'small', model: MODEL_IDS[0], work: 0, need: 5, startedAt: d.tick, hype: 0, campaigns: [] });
      }),
    ],
    [
      'content whose game is gone',
      edit(s, (d) => {
        d.cash = RICH;
        d.flags.unlockAll = true;
        for (const kind of ['dlc', 'update'] as const) d.studio.projects.push({ id: d.nextId++, kind, title: `Orphan ${kind}`, genre: GENRE_IDS[0], size: 'small', model: MODEL_IDS[0], gameId: d.nextId + 1000, work: 5, need: 5, startedAt: d.tick, hype: 0, campaigns: [] });
      }),
    ],
    ['bankrupt', edit(s, (d) => (d.flags.gameOver = true))],
    ['sold', edit(s, (d) => (d.flags.betweenRuns = true))],
  ];
  return out;
}

describe('studio commands: golden replay', () => {
  for (const [key, sc] of Object.entries(GOLDEN)) {
    it(
      `${key}: every logged studio action`,
      () => {
        let calls = 0;
        replayGolden(
          sc,
          (name, args, before, result) => {
            calls += 1;
            compare(before, result, commandFor(name, args), `${key} #${calls} ${name}(${JSON.stringify(args)})`);
          },
          NAMES,
        );
        if (sc.kind === 'bot') expect(calls).toBeGreaterThan(0);
      },
      TIMEOUT_MS,
    );
  }
});

describe('studio commands: sampled states', () => {
  it(
    'every action and argument on bot days and their variants; every refusal and event is reached',
    () => {
      sampleDays(EVERY).forEach((day, i) => {
        variants(day).forEach(([label, v], j) => everything(v, `day ${i} ${label}`, (i + j) % 3 === 0));
      });
      const commands = ['game.start', 'project.market', 'project.release', 'project.cancel', 'content.start', 'event.start', 'game.retire'];
      for (const c of commands) expect(seen.get(`${c}:ok`) ?? 0, `${c} never accepted`).toBeGreaterThan(0);
      const codes = [
        'unknownGame', 'genreLocked', 'sizeLocked', 'projectsFull', 'oneGameAtATime', 'noSequelSource', 'noCash', 'noProject', 'unknownCampaign', 'notMarketable', 'campaignLocked', 'campaignRan', 'notReady',
        'gameGone', 'noGame', 'contentInWorks', 'eventsLocked', 'eventRunning', 'eventCooldown', 'companyBankrupt', 'companySold',
      ];
      const missing = codes.filter((code) => ![...seen.keys()].some((k) => k.endsWith(`:${code}`)));
      expect(missing, 'refusals never reached').toEqual([]);
      const silent = ['game.released', 'game.overhyped', 'game.hypeDelivered', 'dlc.released', 'update.released', 'liveEvent.started'].filter((e) => !(seen.get(`event:${e}`) ?? 0));
      expect(silent, 'events never reported').toEqual([]);
    },
    TIMEOUT_MS,
  );
});
