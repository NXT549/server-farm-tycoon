// Rebuild step 8.5: the Studio tab's view-model. Every button carries the command it sends, so the tests apply them.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/index';
import { apply, createGame, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { projectCost } from '../../core/queries/studioCosts';
import { formatMoney } from '../../app/text/format';
import { studioVM, type StudioUi } from '../../app/vm/studio';
import type { BuildOn } from '../../app/view/state';

const ui = (over: Partial<StudioUi> = {}): StudioUi => ({ newGameOpen: false, newGame: { genre: 'puzzle', size: 'small', model: 'f2p' }, confirm: null, ...over });

function rich(): Game {
  const g = createGame(5);
  g.world.debug.unlockAll = true;
  g.world.cash = 1_000_000;
  touchMods(g.world);
  return g;
}

function firstProject(g: Game) {
  const p = g.world.studio.projects[0];
  if (!p) throw new Error('no project');
  return p;
}

/** Finishes the first project and ships it, so a live game exists. */
function shipFirst(g: Game): void {
  const p = firstProject(g);
  p.work = p.need;
  expect(apply(g, { t: 'project.release', project: p.id }).ok).toBe(true);
}

describe('the head', () => {
  it('shows fans, the trend and the next holiday', () => {
    const vm = studioVM(createGame(5), ui());
    expect(vm.head.fans.text).toMatch(/^\d[\d,]* fans$/);
    expect(vm.head.fans.icon).toBe('heart');
    expect(vm.head.trend.text).toMatch(/^Trend: .+ \d+d$/);
    expect(vm.head.holiday.text).toMatch(/ (in \d+d|: \d+d left)$/);
  });
});

describe('projects', () => {
  it('lists the first game in development with no cluster, and why none can take it yet', () => {
    const g = createGame(5);
    const vm = studioVM(g, ui());
    expect(vm.projects).toHaveLength(1);
    const p = vm.projects[0];
    expect(p?.kind).toBe('New game');
    expect(p?.cluster).toBeNull();
    expect(p?.assign?.none).toBe('No free servers. Place a shelf and put a tower on it.');
    expect(p?.hype).not.toBeNull();
  });

  it('offers an idle cluster as an assign button, and shows the dev cluster once it is on the project', () => {
    const g = rich();
    expect(apply(g, { t: 'place', kind: 'rack', x: 2, y: 2 }).ok).toBe(true);
    const pid = firstProject(g).id;
    const before = studioVM(g, ui()).projects[0];
    expect(before?.assign?.none).toBeNull();
    const opt = before?.assign?.options[0];
    expect(opt?.cmd).toMatchObject({ t: 'cluster.task', task: { kind: 'dev', id: pid } });
    if (opt) expect(apply(g, opt.cmd).ok).toBe(true);
    const after = studioVM(g, ui()).projects[0];
    expect(after?.assign).toBeNull();
    expect(after?.cluster?.text).toMatch(/^Cluster #\d+ builds /);
  });

  it('keeps Release refused until the project is far enough along, then makes it the primary action', () => {
    const g = rich();
    firstProject(g).work = 0;
    const early = studioVM(g, ui()).projects[0];
    expect(early?.release.label).toBe('Release early');
    expect(early?.release.icon).toBe('rocket');
    expect(early?.release.off).toBe(true);
    expect(early?.release.title).toBe(`Not ready: at least ${Math.round(BALANCE.studio.quality.rushFrom * 100)}% done`);
    const p = firstProject(g);
    p.work = p.need;
    const done = studioVM(g, ui()).projects[0];
    expect(done).toMatchObject({ hero: true });
    expect(done?.release).toMatchObject({ label: 'Release', style: 'primary', off: false, icon: 'rocket' });
  });

  it('prices each campaign and refuses one that already ran', () => {
    const g = rich();
    const hype = studioVM(g, ui()).projects[0]?.hype;
    expect(hype?.campaigns.map((b) => b.cmd.t)).toEqual(['project.market', 'project.market', 'project.market']);
    const teaser = hype?.campaigns[0];
    expect(teaser?.off).toBe(false);
    if (teaser) expect(apply(g, teaser.cmd).ok).toBe(true);
    const again = studioVM(g, ui()).projects[0]?.hype?.campaigns[0];
    expect(again?.off).toBe(true);
    expect(again?.title).toBe('Already ran a teaser for it');
  });

  it('arms Drop by its own key and drops with project.cancel', () => {
    const g = rich();
    const pid = firstProject(g).id;
    const calm = studioVM(g, ui()).projects[0]?.drop;
    expect(calm).toMatchObject({ key: `drop:${pid}`, armed: false, cmd: { t: 'project.cancel', project: pid } });
    expect(studioVM(g, ui({ confirm: `drop:${pid}` })).projects[0]?.drop.armed).toBe(true);
    expect(studioVM(g, ui({ confirm: 'retire:1' })).projects[0]?.drop.armed).toBe(false);
  });
});

describe('live games', () => {
  it('turns a released project into a live game card with its tiles, status and sequel button', () => {
    const g = rich();
    shipFirst(g);
    const vm = studioVM(g, ui());
    expect(vm.projects).toHaveLength(0);
    const game = vm.games[0];
    expect(game?.tiles.map((t) => t.label)).toEqual(['Players', 'Earning', 'Fresh', 'Servers']);
    // Nothing hosts it yet: offline, and it offers the idle clusters (none here).
    expect(game?.status).toMatchObject({ tone: 'neg', text: 'Offline: no servers host it' });
    expect(game?.host).toBeNull();
    expect(game?.assign).not.toBeNull();
    expect(game?.first).toBe(true);
    const sequel = game?.rest.find((b) => b.label === 'Sequel');
    expect(sequel?.cmd).toMatchObject({ t: 'game.start', sequelOf: game?.id, size: 'small' });
  });

  it('offers expansion and update, and one primary action at most', () => {
    const g = rich();
    shipFirst(g);
    const game = studioVM(g, ui()).games[0];
    const labels = [...(game?.rest ?? []), ...(game?.primary ? [game.primary] : [])].map((b) => b.label);
    expect(labels.some((l) => l.startsWith('Expansion '))).toBe(true);
    expect(labels.some((l) => l === 'Update')).toBe(true);
    expect(game?.rest.filter((b) => b.style === 'primary')).toHaveLength(0);
  });

  it('arms Retire by its own key', () => {
    const g = rich();
    shipFirst(g);
    const id = g.world.studio.games[0]?.id ?? -1;
    expect(studioVM(g, ui()).games[0]?.retire).toMatchObject({ key: `retire:${id}`, armed: false, cmd: { t: 'game.retire', game: id } });
    expect(studioVM(g, ui({ confirm: `retire:${id}` })).games[0]?.retire.armed).toBe(true);
  });
});

describe('the new-game form', () => {
  it('waits, with the reason, while one game runs before the Data Hall', () => {
    const g = createGame(5);
    const form = studioVM(g, ui()).form;
    expect(form.mode).toBe('later');
  });

  it('is folded until opened once more than one game is allowed, then lists genres, sizes and models', () => {
    const g = rich();
    expect(studioVM(g, ui()).form.mode).toBe('folded');
    const form = studioVM(g, ui({ newGameOpen: true })).form;
    if (form.mode !== 'open') throw new Error('not open');
    expect(form.genres.filter((x) => x.active).map((x) => x.id)).toEqual(['puzzle']);
    expect(form.genres.every((x) => x.locked === null)).toBe(true);
    expect(form.start.label).toBe(`Start it · ${formatMoney(projectCost('small'))}`);
    expect(form.start.cmd).toEqual({ t: 'game.start', genre: 'puzzle', size: 'small', model: 'f2p' });
  });

  it('stays folded with nothing in the works too (V21: New game opens the dialog), and says what each locked pick needs', () => {
    const g = createGame(5);
    g.world.studio.projects = [];
    expect(studioVM(g, ui()).form.mode).toBe('folded');
    const vm = studioVM(g, ui({ newGameOpen: true }));
    expect(vm.empty).toBe(true);
    const form = vm.form;
    if (form.mode !== 'open') throw new Error('not open');
    const locked = form.genres.filter((x) => x.locked !== null);
    expect(locked.length).toBeGreaterThan(0);
    expect(locked[0]?.locked).toMatch(/^Opens in the /);
    expect(form.start.off).toBe(false);
  });

  it('starts the picked game', () => {
    const g = rich();
    g.world.studio.projects = [];
    const form = studioVM(g, ui({ newGameOpen: true, newGame: { genre: 'racing', size: 'medium', model: 'premium' } })).form;
    if (form.mode !== 'open') throw new Error('not open');
    expect(apply(g, form.start.cmd).ok).toBe(true);
    expect(g.world.studio.projects[0]).toMatchObject({ genre: 'racing', size: 'medium', model: 'premium' });
  });

  it('offers the free clusters to build on, the biggest by default, and none on request', () => {
    const g = rich();
    const place = (x: number): number => {
      expect(apply(g, { t: 'place', kind: 'rack', x, y: 2 }).ok).toBe(true);
      const id = Math.max(...Object.values(g.world.entities).map((e) => e.id));
      expect(apply(g, { t: 'server.add', rack: id, kind: 'basic' }).ok).toBe(true);
      return id;
    };
    const a = place(2);
    const b = place(5);
    const open = (on?: BuildOn) => {
      const form = studioVM(g, ui({ newGameOpen: true, newGameOn: on })).form;
      if (form.mode !== 'open') throw new Error('not open');
      return form.buildOn;
    };
    const ids = open().options.map((o) => o.id);
    expect(ids).toEqual(expect.arrayContaining([a, b]));
    expect(open().chosen).toBe(ids[0]);
    expect(open('none').chosen).toBeNull();
    expect(open(b).chosen).toBe(b);
    expect(open(-5).chosen).toBe(ids[0]); // a cluster that is gone: back to the biggest
    // A cluster with a studio task is not free.
    expect(apply(g, { t: 'cluster.task', rack: a, task: { kind: 'dev', id: firstProject(g).id } }).ok).toBe(true);
    expect(open().options.map((o) => o.id)).not.toContain(a);
  });
});

describe('the market and the history', () => {
  it('says when rivals start, and keeps the awards countdown', () => {
    const vm = studioVM(createGame(5), ui());
    expect(vm.market.intro).toMatch(/^Rival studios start releasing games in the /);
    expect(vm.market.until).toBeGreaterThan(0);
    expect(vm.market.history).toBeNull();
    expect(vm.past).toBeNull();
  });

  it('lists past games and awards', () => {
    const g = createGame(5);
    g.world.studio.past.push({ id: 900, title: 'Old Hit', genre: 'rpg', quality: 80, peak: 1234, revenue: 5000 });
    g.world.studio.awards.push({ year: 1, result: 'won', title: 'Old Hit', quality: 80 });
    const vm = studioVM(g, ui());
    expect(vm.past?.rows[0]?.left).toBe('Old Hit');
    expect(vm.past?.rows[0]?.icon).toBe('sword');
    expect(vm.market.history?.summary).toBe('Past awards (1 won)');
    expect(vm.market.last).toBe('Last year: Game of the Year');
    expect(vm.market.lastIcon).toBe('trophy');
  });
});
