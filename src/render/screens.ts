// Full-screen overlays (spec §10, §11): main menu, old-save prompt, game over, win.
// Also the bankruptcy countdown banner.
import { BALANCE } from '../balance';
import { keepPlaying } from '../actions';
import { dayOf, formatMoney } from '../format';
import type { Game } from '../game';
import { deleteSave, hasSave, loadGame } from '../save';
import { createInitialState } from '../state';
import { byId, setHTML } from './ui';

export type Screen = 'menu' | 'oldsave' | null;

export interface Screens {
  update(): void;
}

/** Which overlay is showing: an explicit screen, or one derived from game state. */
export function activeScreen(game: Game): Screen | 'gameover' | 'won' {
  if (game.ui.screen) return game.ui.screen;
  if (game.state.flags.gameOver) return 'gameover';
  if (game.state.flags.won && !game.state.flags.keepPlaying) return 'won';
  return null;
}

export function createScreens(game: Game, newSeed: () => number): Screens {
  const el = byId('screen');
  const banner = byId('banner');

  const startNew = () => {
    deleteSave();
    game.reset(createInitialState(newSeed()));
    game.ui.screen = null;
    game.sessionActive = true;
  };

  game.acts['menu-new'] = startNew;
  game.acts['menu-continue'] = () => {
    const r = loadGame();
    if (r.ok) {
      game.reset(r.state);
      game.ui.screen = null;
      game.sessionActive = true;
    } else if (r.reason === 'missing') {
      game.toast('warn', 'No saved game found');
    } else {
      game.ui.screen = 'oldsave';
    }
  };
  game.acts['menu-delete'] = () => {
    game.ui.confirmDeleteSave = true;
  };
  game.acts['menu-delete-confirm'] = () => {
    deleteSave();
    game.ui.confirmDeleteSave = false;
    game.toast('info', 'Save deleted');
  };
  game.acts['menu-delete-keep'] = () => {
    game.ui.confirmDeleteSave = false;
  };
  game.acts['menu-back'] = () => {
    game.ui.screen = 'menu';
  };
  game.acts['open-menu'] = () => {
    game.saveNow();
    game.ui.screen = 'menu';
    game.ui.confirmDeleteSave = false;
  };
  game.acts['menu-resume'] = () => {
    game.ui.screen = null;
  };
  game.acts['restart'] = startNew;
  game.acts['keep-playing'] = () => game.dispatch(keepPlaying(game.state));

  return {
    update() {
      const screen = activeScreen(game);
      el.hidden = screen === null;
      setHTML(el, screen ? renderScreen(game, screen) : '');

      const s = game.state;
      const left = BALANCE.economy.bankruptTicks - s.negativeCashTicks;
      setHTML(
        banner,
        s.cash < 0 && !s.flags.gameOver
          ? `<div class="bankrupt">Cash is negative: bankrupt in ${left}h unless you get back above $0</div>`
          : '',
      );
    },
  };
}

function stats(game: Game): string {
  const s = game.state;
  return `<div class="kv screen-stats">
    <div class="k">Days survived</div><div>${dayOf(s.tick)}</div>
    <div class="k">Lifetime earnings</div><div>${formatMoney(s.lifetimeEarnings)}</div>
    <div class="k">Contracts completed</div><div>${s.contractsCompleted}</div>
    <div class="k">Reputation</div><div>${Math.round(s.reputation)}</div></div>`;
}

function renderScreen(game: Game, screen: Exclude<Screen, null> | 'gameover' | 'won'): string {
  switch (screen) {
    case 'menu': {
      const save = hasSave();
      const del = !save
        ? ''
        : game.ui.confirmDeleteSave
          ? `<div class="row center"><button class="danger" data-act="menu-delete-confirm">Really delete the save?</button>
             <button data-act="menu-delete-keep">Keep it</button></div>`
          : `<button class="link danger" data-act="menu-delete">Delete save</button>`;
      return `<div class="panel-screen"><h1>Server Farm Tycoon</h1>
        <p class="muted">Build racks, keep them powered and cool, and serve your clients.</p>
        ${game.sessionActive ? '<button class="primary" data-act="menu-resume">Resume</button>' : ''}
        ${save ? `<button class="${game.sessionActive ? '' : 'primary'}" data-act="menu-continue">Continue saved game</button>` : ''}
        <button class="${save || game.sessionActive ? '' : 'primary'}" data-act="menu-new">New game</button>
        ${del}</div>`;
    }
    case 'oldsave':
      return `<div class="panel-screen"><h1>Old save</h1>
        <p>Save from an older version — start new game?</p>
        <button class="primary" data-act="menu-new">Start new game</button>
        <button data-act="menu-back">Back</button></div>`;
    case 'gameover':
      return `<div class="panel-screen"><h1 class="neg">Bankrupt</h1>
        <p class="muted">Cash stayed below $0 for ${BALANCE.economy.bankruptTicks} hours.</p>
        ${stats(game)}
        <button class="primary" data-act="restart">Restart</button></div>`;
    case 'won':
      return `<div class="panel-screen"><h1 class="pos">You did it!</h1>
        <p>${formatMoney(BALANCE.economy.winLifetime)} in lifetime earnings. Your server farm is a success.</p>
        ${stats(game)}
        <button class="primary" data-act="keep-playing">Keep playing</button>
        <button data-act="restart">New game</button></div>`;
  }
}
