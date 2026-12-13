// Rebuild step 8.9: which screen covers the game, and the screens' view-models. Buttons that send commands are
// applied, so the screens cannot drift from the rules.
import { describe, expect, it } from 'vitest';
import { BALANCE, PERK_IDS, SCRIPT_IDS, type EraId } from '../../content/index';
import { apply, createGame, eraDef, type Game } from '../../core/index';
import { touchMods } from '../../core/ops/_rev';
import { salePoints } from '../../core/queries/company';
import { perkPrice } from '../../core/queries/prices';
import { scriptHint } from '../../app/text/era';
import { formatMoney, midSentence } from '../../app/text/format';
import { SCRIPT_TEXT } from '../../app/text/labels';
import { SCRIPT_ICON } from '../../app/icons/maps';
import { activeScreen, bankruptBanner, briefingVM, DELETE_SAVE_KEY, menuVM, NEW_GAME_KEY, rebirthVM, runStats, SALE_KEY, wonVM } from '../../app/vm/screens';
import { NODE, nodeState, TREE_H, TREE_W, treeVM } from '../../app/vm/tree';

/** A company past the tutorial, so briefings can show. */
function played(seed = 5): Game {
  const g = createGame(seed);
  expect(apply(g, { t: 'tutorial.skip' }).ok).toBe(true);
  return g;
}

/** A company that can be sold now. */
function sellable(): Game {
  const g = played();
  g.world.era = BALANCE.rebirth.minTier as EraId;
  g.world.lifetimeEarnings = 500_000;
  touchMods(g.world);
  return g;
}

function sold(): Game {
  const g = sellable();
  expect(apply(g, { t: 'company.sell' }).ok).toBe(true);
  return g;
}

describe('activeScreen', () => {
  it('shows nothing over a running company in the tutorial', () => {
    expect(activeScreen(createGame(5), null, false)).toBeNull();
  });

  it('lets an explicit screen and a cinematic win over everything', () => {
    const g = sold();
    expect(activeScreen(g, 'menu', false)).toBe('menu');
    expect(activeScreen(g, 'menu', true)).toBe('cinematic');
  });

  it('shows the skill tree after a sale and game over after a bankruptcy', () => {
    expect(activeScreen(sold(), null, false)).toBe('perks');
    const g = played();
    g.world.status = 'bankrupt';
    expect(activeScreen(g, null, false)).toBe('gameover');
    expect(activeScreen(g, 'perks', false)).toBe('perks');
  });

  it('shows the win until the player keeps playing', () => {
    const g = played();
    g.profile.onboarding.briefingsSeen.push(1);
    g.world.win.reached = true;
    expect(activeScreen(g, null, false)).toBe('won');
    expect(apply(g, { t: 'keepPlaying' }).ok).toBe(true);
    expect(activeScreen(g, null, false)).toBeNull();
  });

  it('shows an era’s briefing once, after the tutorial', () => {
    const g = createGame(5);
    expect(activeScreen(g, null, false)).toBeNull(); // the tutorial is talking
    expect(apply(g, { t: 'tutorial.skip' }).ok).toBe(true);
    expect(activeScreen(g, null, false)).toBe('briefing');
    expect(activeScreen(g, 'menu', false)).toBe('menu');
    const vm = briefingVM(g);
    expect(apply(g, { t: 'briefing.seen', era: vm.era }).ok).toBe(true);
    expect(activeScreen(g, null, false)).toBeNull();
  });
});

describe('the menu', () => {
  it('at boot with no save, New game just starts the fresh company', () => {
    expect(menuVM(createGame(5), false, false, null)).toEqual({ primary: null, run: null, newGame: { k: 'start' }, deleteSave: null });
  });

  it('offers Delete save, two-step, once the slot has a save on disk', () => {
    const g = createGame(5);
    expect(menuVM(g, true, true, null, true).deleteSave).toEqual({ armed: false });
    expect(menuVM(g, true, true, DELETE_SAVE_KEY, true).deleteSave).toEqual({ armed: true });
  });

  it('at boot with a save, offers Continue, and New game abandons it in two steps', () => {
    const g = createGame(5);
    expect(menuVM(g, false, true, null)).toMatchObject({ primary: 'Continue saved game', newGame: { k: 'abandon', armed: false } });
    expect(menuVM(g, true, false, NEW_GAME_KEY)).toMatchObject({ primary: 'Resume', newGame: { k: 'abandon', armed: true } });
  });

  it('names the company and the ◆ once there is a profile worth naming', () => {
    const g = createGame(5);
    expect(apply(g, { t: 'company.abandon', seed: 9 }).ok).toBe(true);
    expect(menuVM(g, true, true, null).run).toEqual({ company: 2, points: 0 });
  });
});

describe('the end screens', () => {
  it('lists the run in six lines', () => {
    expect(runStats(createGame(5)).map((r) => r.k)).toEqual(['Days', 'Era', 'Lifetime earnings', 'Clients completed', 'Most compute served at once', 'Reputation']);
  });

  it('offers the sale on the win screen only when selling is allowed', () => {
    const g = played();
    g.world.win.reached = true;
    expect(wonVM(g).sell).toBeNull();
    const s = sellable();
    expect(wonVM(s).sell).toBe(`Sell the company for ◆ ${salePoints(s)}…`);
    expect(wonVM(s).title).toBe(formatMoney(BALANCE.economy.winLifetime));
  });

  it('says what a sale keeps and loses, and arms by its key', () => {
    const g = sellable();
    const vm = rebirthVM(g, null);
    expect(vm.points).toBe(salePoints(g));
    expect(vm.lose).toContain('Learned tech');
    expect(vm.armed).toBe(false);
    g.profile.perks.patents = 1;
    const kept = rebirthVM(g, SALE_KEY);
    expect(kept.armed).toBe(true);
    expect(kept.lose).not.toContain('Learned tech');
    expect(kept.keep.some((x) => x.includes('Patents'))).toBe(true);
  });

  it('warns while cash is negative in a running company', () => {
    const g = createGame(5);
    expect(bankruptBanner(g)).toBeNull();
    g.world.cash = -1;
    g.world.negativeCashTicks = 4;
    expect(bankruptBanner(g)).toBe(`Cash is negative: bankrupt in ${BALANCE.economy.bankruptTicks - 4}h unless you get back above $0`);
    g.world.status = 'bankrupt';
    expect(bankruptBanner(g)).toBeNull();
  });
});

describe('the briefing', () => {
  it('names the era and what comes with it, and how to move on', () => {
    const g = played();
    const vm = briefingVM(g);
    expect(vm.kicker).toBe(`Era 1 of ${BALANCE.progression.eras.length}`);
    expect(vm.name).toBe(eraDef(1).name);
    expect(vm.kit.length).toBeGreaterThan(0);
    expect(vm.next).toMatchObject({ k: 'move', act: eraDef(2).act });
  });

  it('words the goals to move on mid-sentence, keeping an acronym whole (M107)', () => {
    const g = played();
    g.world.era = 2;
    const vm = briefingVM(g);
    if (vm.next.k !== 'move') throw new Error('expected a move');
    expect(vm.next.goals).toContain('peak load served');
    expect(vm.next.goals).toContain('DDoS attacks weathered');
    expect(midSentence('AI training')).toBe('AI training');
    expect(midSentence('Reach the Garage')).toBe('reach the Garage');
  });

  it('lists the scripts each era opens, with the chore that teaches each (V22)', () => {
    const g = played();
    const seen: string[] = [];
    for (const era of [1, 2, 3, 4, 5, 6] as EraId[]) {
      g.world.era = era;
      const vm = briefingVM(g);
      const opens = SCRIPT_IDS.filter((id) => BALANCE.scripts[id].era === era);
      expect(vm.scripts.map((s) => s.label)).toEqual(opens.map((id) => SCRIPT_TEXT[id].name));
      vm.scripts.forEach((s, i) => {
        const id = opens[i];
        if (!id) throw new Error('no script');
        expect(s.icon).toBe(SCRIPT_ICON[id]);
        expect(s.hint).toBe(`${SCRIPT_TEXT[id].does} ${scriptHint(id)}, or research it.`);
      });
      seen.push(...vm.scripts.map((s) => s.label));
    }
    // Every script is in exactly one era's briefing; Autonomy opens none.
    expect(seen).toHaveLength(SCRIPT_IDS.length);
    g.world.era = 6;
    expect(briefingVM(g).scripts).toEqual([]);
  });
});

describe('the skill tree', () => {
  it('heads a sale with the ◆ earned and a bankruptcy without', () => {
    expect(treeVM(sold(), null, 'hometown').head).toMatchObject({ k: 'sold' });
    const g = played();
    g.world.status = 'bankrupt';
    expect(treeVM(g, null, 'hometown').head).toEqual({ k: 'bankrupt' });
  });

  it('draws every skill, buys the selected one, and founds the next company where picked', () => {
    const g = sold();
    g.profile.founderPoints = 1_000;
    const vm = treeVM(g, null, 'nordic');
    expect(vm.nodes).toHaveLength(PERK_IDS.length);
    expect(vm.links).toHaveLength(PERK_IDS.length);
    expect(nodeState(g, 'seed')).toBe('afford');
    expect(nodeState(g, 'investors')).toBe('locked');
    expect(vm.card.id).toBe('seed');
    expect(vm.card.buy?.label).toBe(`Buy level 1 · ◆ ${perkPrice(g, 'seed')}`);
    expect(apply(g, { t: 'perk.buy', id: vm.card.id }).ok).toBe(true);
    expect(nodeState(g, 'investors')).not.toBe('locked');
    expect(vm.found).toBe(`Found company #${g.profile.runs + 1} in Nordic Fjord`);
    expect(vm.locations.find((l) => l.id === 'nordic')?.picked).toBe(true);
    expect(apply(g, { t: 'company.found', location: 'nordic' }).ok).toBe(true);
    expect(g.world.status).toBe('running');
    expect(g.world.location).toBe('nordic');
  });

  it('lays the tree out a pixel to the unit, square-cornered, every button inside it', () => {
    const vm = treeVM(sold(), null, 'hometown');
    for (const l of vm.links) expect(l.d, l.id).toMatch(/^M\d+,\d+ V\d+ H\d+ V\d+$/);
    for (const n of [...vm.nodes, vm.root]) {
      expect(n.x - NODE / 2, `${n.x}`).toBeGreaterThanOrEqual(0);
      expect(n.x + NODE / 2).toBeLessThanOrEqual(TREE_W);
      expect(n.y - NODE / 2).toBeGreaterThanOrEqual(0);
      expect(n.y + NODE).toBeLessThanOrEqual(TREE_H);
      expect(Number.isInteger(n.x) && Number.isInteger(n.y)).toBe(true);
    }
    const g = sold();
    g.profile.founderPoints = 1_000;
    expect(apply(g, { t: 'perk.buy', id: 'seed' }).ok).toBe(true);
    const seed = treeVM(g, null, 'hometown').nodes.find((n) => n.id === 'seed');
    expect(seed).toMatchObject({ bought: true, state: 'afford' });
  });

  it('refuses skills while a company runs, with the reason on the button', () => {
    const vm = treeVM(played(), 'seed', 'hometown');
    expect(vm.card.buy).toMatchObject({ off: true, title: 'Skills are bought between companies' });
  });
});
