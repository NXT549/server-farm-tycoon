// Full-screen overlays (spec §10, §11; DESIGN §13.5, §13.8): main menu, old-save prompt, game over,
// win, Rebirth and Perk shop. Also the bankruptcy countdown banner.
import { BALANCE } from '../balance';
import {
  abandonCompany,
  buyPerk,
  buyPerkError,
  foundCompany,
  founderPointsFor,
  keepPlaying,
  sellCompany,
  sellCompanyError,
} from '../actions';
import { PERK_LABEL } from '../entities';
import { dayOf, formatMoney } from '../format';
import type { Game } from '../game';
import { perkPrice } from '../sim/modifiers';
import { deleteSave, hasSave, loadGame } from '../save';
import { createInitialState, PERK_IDS, type GameState, type MetaState, type PerkId } from '../state';
import { byId, esc, setHTML } from './ui';

export type Screen = 'menu' | 'oldsave' | 'rebirth' | 'perks' | null;

export interface Screens {
  update(): void;
}

/** Which overlay is showing: an explicit screen, or one derived from game state. */
export function activeScreen(game: Game): Screen | 'gameover' | 'won' {
  if (game.ui.screen) return game.ui.screen;
  if (game.state.flags.betweenRuns) return 'perks';
  if (game.state.flags.gameOver) return 'gameover';
  if (game.state.flags.won && !game.state.flags.keepPlaying) return 'won';
  return null;
}

/** The profile in the saved game (menu line "Run 3 · ◆ 4"), read once per menu visit. */
interface SavedProfile {
  meta: MetaState;
  state: GameState;
}

export function createScreens(game: Game, newSeed: () => number): Screens {
  const el = byId('screen');
  const banner = byId('banner');
  let saved: SavedProfile | null | undefined;

  const readSave = (): SavedProfile | null => {
    if (saved === undefined) {
      const r = loadGame();
      saved = r.ok ? { meta: r.state.meta, state: r.state } : null;
    }
    return saved;
  };

  const begin = (state: GameState) => {
    game.reset(state);
    game.ui.screen = null;
    game.ui.confirmNew = false;
    game.sessionActive = true;
    saved = undefined;
    game.saveNow();
  };

  /** Fresh profile: no save, or an unreadable old one. */
  const startFresh = () => {
    deleteSave();
    begin(createInitialState(newSeed()));
  };

  // New game keeps the profile (RB2); only "Delete save" wipes it. Two-step when a company exists.
  game.acts['menu-new'] = () => {
    const profile = game.sessionActive ? game.state : readSave()?.state;
    if (!profile) return startFresh();
    game.ui.confirmNew = true;
  };
  game.acts['menu-new-confirm'] = () => {
    const profile = game.sessionActive ? game.state : readSave()?.state;
    begin(profile ? abandonCompany(profile, newSeed()) : createInitialState(newSeed()));
  };
  game.acts['menu-new-keep'] = () => {
    game.ui.confirmNew = false;
  };
  game.acts['menu-fresh'] = startFresh;
  game.acts['menu-continue'] = () => {
    const r = loadGame();
    if (r.ok) {
      game.reset(r.state);
      game.ui.screen = null;
      game.sessionActive = true;
      saved = undefined;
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
    saved = undefined;
    game.ui.confirmDeleteSave = false;
    if (game.sessionActive) {
      // The running company belonged to the deleted profile: start over completely.
      game.sessionActive = false;
      game.reset(createInitialState(newSeed()));
      game.ui.screen = 'menu';
    }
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
    saved = undefined;
    game.ui.screen = 'menu';
    game.ui.confirmDeleteSave = false;
    game.ui.confirmNew = false;
  };
  game.acts['menu-resume'] = () => {
    game.ui.screen = null;
  };
  game.acts['keep-playing'] = () => game.dispatch(keepPlaying(game.state));

  // Rebirth (RB1): Progress tab → Rebirth screen → two-step confirm → Perk shop.
  game.acts['open-rebirth'] = () => {
    const err = sellCompanyError(game.state);
    if (err) return game.toast('warn', err);
    game.ui.screen = 'rebirth';
    game.ui.confirmSale = false;
  };
  game.acts['sale-arm'] = () => {
    game.ui.confirmSale = true;
  };
  game.acts['sale-confirm'] = () => {
    game.ui.confirmSale = false;
    if (game.dispatch(sellCompany(game.state))) {
      game.ui.screen = null; // betweenRuns now derives the Perk shop
      game.saveNow();
    }
  };
  game.acts['sale-back'] = () => {
    game.ui.screen = null;
    game.ui.confirmSale = false;
  };
  // Bankruptcy (RB2): game over → Perk shop → new company.
  game.acts['open-perks'] = () => {
    game.ui.screen = 'perks';
  };
  game.acts['buy-perk'] = (data) => {
    if (game.dispatch(buyPerk(game.state, data.id as PerkId))) game.saveNow();
  };
  game.acts['found-company'] = () => {
    const r = foundCompany(game.state);
    if (!r.ok) return game.toast('warn', r.reason);
    begin(r.state);
    game.toast('info', `Company #${r.state.meta.runs} founded. Good luck!`);
  };

  return {
    update() {
      const screen = activeScreen(game);
      el.hidden = screen === null;
      setHTML(el, screen ? renderScreen(game, screen, readSave) : '');

      const s = game.state;
      const left = BALANCE.economy.bankruptTicks - s.negativeCashTicks;
      setHTML(
        banner,
        s.cash < 0 && !s.flags.gameOver && !s.flags.betweenRuns
          ? `<div class="bankrupt">Cash is negative: bankrupt in ${left}h unless you get back above $0</div>`
          : '',
      );
    },
  };
}

function stats(s: GameState): string {
  return `<div class="kv screen-stats">
    <div class="k">Days survived</div><div>${dayOf(s.tick)}</div>
    <div class="k">Lifetime earnings</div><div>${formatMoney(s.lifetimeEarnings)}</div>
    <div class="k">Contracts completed</div><div>${s.contractsCompleted}</div>
    <div class="k">Reputation</div><div>${Math.round(s.reputation)}</div></div>`;
}

function pctText(x: number): string {
  return `${Math.round(x * 100)}%`;
}

/** What a perk gives at `level` (0 = nothing yet). */
function perkEffect(id: PerkId, level: number): string {
  const per = BALANCE.perks[id].perLevel;
  switch (id) {
    case 'seed':
      return `+${formatMoney(per * level)} starting cash`;
    case 'grid':
      return `+${(per * level).toLocaleString('en-US')}W mains`;
    case 'brand':
      return `+${per * level} starting reputation`;
    case 'investors':
      return `contract pay +${pctText(per * level)}`;
    case 'fastTrack':
      return `tier goals −${pctText(per * level)}`;
    case 'bulkDeals':
      return `upgrade prices −${pctText(per * level)}`;
    case 'patents':
      return level > 0 ? 'licences carry over to the next company' : 'licences reset with each company';
    case 'office':
      return `+${per * level} contract slot${per * level === 1 ? '' : 's'}`;
  }
}

function renderPerkShop(s: GameState, fromGameOver: boolean): string {
  const earned = fromGameOver ? 0 : founderPointsFor(s.lifetimeEarnings);
  const rows = PERK_IDS.map((id) => {
    const def = BALANCE.perks[id];
    const level = s.meta.perks[id];
    const maxed = level >= def.max;
    const pips = Array.from({ length: def.max }, (_, i) => (i < level ? '●' : '○')).join('');
    const effect = maxed ? perkEffect(id, level) : `${perkEffect(id, level)} → ${perkEffect(id, level + 1)}`;
    let action: string;
    if (maxed) action = '<span class="pos">Max</span>';
    else {
      const err = buyPerkError(s, id);
      action = `<button class="small ${err ? 'disabled' : ''}" data-act="buy-perk" data-id="${id}" title="${esc(err ?? `Level ${level + 1}`)}">◆ ${perkPrice(s, id)}</button>`;
    }
    return `<div class="slot"><span class="grow">${PERK_LABEL[id]} <span class="mono meta-text">${pips}</span><br>
      <span class="muted" style="font-size:12px">${esc(effect)}</span></span>${action}</div>`;
  }).join('');
  const head = fromGameOver
    ? `<h1 class="neg">Founder Perks</h1><p class="muted center-text">Bankruptcy earns no Founder Points, but your perks and unspent ◆ are safe.</p>`
    : `<h1 class="meta-text">Company sold</h1><p class="muted center-text">You sold it for <b class="meta-text">◆ ${earned}</b> after ${formatMoney(s.lifetimeEarnings)} in earnings.</p>`;
  return `<div class="panel-screen wide">${head}
    <div class="center-text">Founder Points</div><div class="big-points center-text">◆ ${s.meta.founderPoints}</div>
    <div class="muted center-text" style="font-size:12px">Perks last for every company you found from now on. Unspent ◆ carry over.</div>
    <div class="card" style="margin-top:8px">${rows}</div>
    <button class="primary" data-act="found-company">Found company #${s.meta.runs + 1}</button></div>`;
}

function renderRebirth(game: Game): string {
  const s = game.state;
  const points = founderPointsFor(s.lifetimeEarnings);
  const keepLicences = s.meta.perks.patents > 0;
  const confirm = game.ui.confirmSale
    ? `<button class="primary danger" data-act="sale-confirm">Confirm sale: start over for ◆ ${points}</button>`
    : `<button class="primary" data-act="sale-arm">Sell company</button>`;
  return `<div class="panel-screen wide"><h1>Sell the company?</h1>
    <p class="muted center-text">You'd earn</p><div class="big-points center-text">◆ ${points}</div>
    <div class="keep-lose">
      <div><b class="pos">You keep</b><ul><li>Founder Points (◆ ${s.meta.founderPoints} + ${points})</li><li>Founder Perks</li><li>Profile stats</li><li>Dismissed hints</li>${keepLicences ? '<li>Licences (Patents)</li>' : ''}</ul></div>
      <div><b class="neg">You lose</b><ul><li>Cash (${formatMoney(Math.floor(s.cash))})</li><li>The room, every rack and server</li>${keepLicences ? '' : '<li>Licences</li>'}<li>Upgrades</li><li>Tier, reputation and contracts</li></ul></div>
    </div>
    ${confirm}
    <button data-act="sale-back">Keep running it</button></div>`;
}

function renderScreen(game: Game, screen: Exclude<Screen, null> | 'gameover' | 'won', readSave: () => SavedProfile | null): string {
  const s = game.state;
  switch (screen) {
    case 'menu': {
      const save = hasSave();
      const profile = game.sessionActive ? s.meta : readSave()?.meta;
      const runLine =
        profile && (profile.runs > 1 || profile.founderPoints > 0)
          ? `<div class="muted" style="font-size:12px">Company #${profile.runs} · <span class="meta-text">◆ ${profile.founderPoints}</span></div>`
          : '';
      const del = !save
        ? ''
        : game.ui.confirmDeleteSave
          ? `<div class="row center"><button class="danger" data-act="menu-delete-confirm">Delete everything, perks and ◆ too?</button>
             <button data-act="menu-delete-keep">Keep it</button></div>`
          : `<button class="link danger" data-act="menu-delete">Delete save</button>`;
      const newGame = game.ui.confirmNew
        ? `<div class="row center"><button class="danger" data-act="menu-new-confirm">Abandon this company? (perks and ◆ kept)</button>
           <button data-act="menu-new-keep">Back</button></div>`
        : `<button class="${save || game.sessionActive ? '' : 'primary'}" data-act="menu-new">New game</button>`;
      return `<div class="panel-screen"><h1>Server Farm Tycoon</h1>
        <p class="muted">Build racks, keep them powered and cool, and serve your clients.</p>
        ${game.sessionActive ? '<button class="primary" data-act="menu-resume">Resume</button>' : ''}
        ${save && !game.sessionActive ? `<button class="primary" data-act="menu-continue">Continue saved game</button>` : ''}
        ${runLine}
        ${newGame}
        ${del}</div>`;
    }
    case 'oldsave':
      return `<div class="panel-screen"><h1>Old save</h1>
        <p>Save from an older version — start new game?</p>
        <button class="primary" data-act="menu-fresh">Start new game</button>
        <button data-act="menu-back">Back</button></div>`;
    case 'gameover':
      return `<div class="panel-screen"><h1 class="neg">Bankrupt</h1>
        <p class="muted">Cash stayed below $0 for ${BALANCE.economy.bankruptTicks} hours.</p>
        ${stats(s)}
        <button class="primary" data-act="open-perks">Found new company (perks kept)</button></div>`;
    case 'won': {
      const canSell = sellCompanyError(s) === null;
      return `<div class="panel-screen"><h1 class="pos">You did it!</h1>
        <p>${formatMoney(BALANCE.economy.winLifetime)} in lifetime earnings. Your server farm is a success.</p>
        ${stats(s)}
        <button class="primary" data-act="keep-playing">Keep playing</button>
        ${canSell ? `<button data-act="open-rebirth">Sell the company for ◆ ${founderPointsFor(s.lifetimeEarnings)}…</button>` : ''}</div>`;
    }
    case 'rebirth':
      return renderRebirth(game);
    case 'perks':
      return renderPerkShop(s, s.flags.gameOver && !s.flags.betweenRuns);
  }
}
