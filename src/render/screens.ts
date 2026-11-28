// Full-screen overlays (spec §10, §11; DESIGN §13.5, §13.8, §17.2): main menu, old-save prompt, game
// over, win, Rebirth and the Founder Skill Tree. Also the bankruptcy countdown banner.
import { BALANCE } from '../balance';
import type { AudioChannel } from './audio';
import { attachHandbook, renderHandbook } from './handbook';
import {
  abandonCompany,
  markBriefingSeen,
  startNewCompany,
  buyPerk,
  buyPerkError,
  foundCompany,
  keepPlaying,
  locationError,
  salePoints,
  sellCompany,
  sellCompanyError,
} from '../actions';
import { ERA_COPY, LOCATION_BLURB, LOCATION_ICON, LOCATION_LABEL, PERK_LABEL, TECH_LABEL, locationEffects, perkEffect } from '../entities';
import { dayOf, formatMoney } from '../format';
import type { Game } from '../game';
import { perkPrice } from '../sim/modifiers';
import { deleteSave, hasSave, loadGame } from '../save';
import { LOCATION_IDS, PERK_IDS, type GameState, type LocationId, type MetaState, type PerkId, type Tier } from '../state';
import { MAX_TIER, effectiveTier, tierDef } from '../sim/modifiers';
import { nextTier, techHint, techOpenedAt, tierGoals } from '../sim/progression';
import { flagshipTitle } from '../sim/studio';
import { hash2 } from './art';
import { cinematicMs, motionScale } from './motion';
import { TREE, perkParent, perkReachable, type Branch } from '../sim/skilltree';
import { byId, esc, setHTML } from './ui';

export type Screen = 'menu' | 'oldsave' | 'rebirth' | 'perks' | 'handbook' | 'briefing' | null;


export interface Screens {
  update(): void;
}

/** Which overlay is showing: a cinematic, an explicit screen, or one derived from game state. */
export function activeScreen(game: Game): Screen | 'gameover' | 'won' | 'cinematic' {
  if (game.ui.cinematic) return 'cinematic';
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
  attachHandbook(game);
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
    begin(startNewCompany(newSeed()));
  };

  // New game keeps the profile (RB2); only "Delete save" wipes it. Two-step when a company exists.
  game.acts['menu-new'] = () => {
    const profile = game.sessionActive ? game.state : readSave()?.state;
    if (!profile) return startFresh();
    game.ui.confirmNew = true;
  };
  game.acts['menu-new-confirm'] = () => {
    const profile = game.sessionActive ? game.state : readSave()?.state;
    begin(profile ? abandonCompany(profile, newSeed()) : startNewCompany(newSeed()));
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
      game.reset(startNewCompany(newSeed()));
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

  // Rebirth (RB1): Progress tab → Rebirth screen → two-step confirm → Founder Skill Tree.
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
    const points = salePoints(game.state);
    if (game.dispatch(sellCompany(game.state))) {
      game.ui.screen = null; // betweenRuns derives the skill tree once the cinematic ends
      game.ui.cinematic = { kind: 'sale', start: performance.now(), points };
      saleSounds(game);
      game.saveNow();
    }
  };
  game.acts['skip-cinematic'] = () => {
    game.audio.cancelScheduled();
    endCinematic(game, performance.now());
  };
  game.acts['sale-back'] = () => {
    game.ui.screen = null;
    game.ui.confirmSale = false;
  };
  // Bankruptcy (RB2): game over → skill tree → new company.
  game.acts['open-perks'] = () => {
    game.ui.screen = 'perks';
  };
  game.acts['buy-perk'] = (data) => {
    const id = data.id as PerkId;
    const cost = perkPrice(game.state, id);
    if (game.dispatch(buyPerk(game.state, id))) {
      game.ui.perkBurst = { id, at: performance.now(), cost };
      game.audio.play('achievement');
      game.saveNow();
    }
  };
  game.acts['select-perk'] = (data) => {
    game.ui.selectedPerk = data.id as PerkId;
  };
  game.acts['pick-location'] = (data) => {
    game.ui.foundLocation = data.id as LocationId;
  };
  game.acts['found-company'] = () => {
    const location = game.ui.foundLocation;
    const r = foundCompany(game.state, location);
    if (!r.ok) return game.toast('warn', r.reason);
    begin(r.state);
    const skills = PERK_IDS.filter((id) => r.state.meta.perks[id] > 0).length;
    game.ui.cinematic = { kind: 'found', start: performance.now(), company: r.state.meta.runs, tier: r.state.tier, skills, location };
    game.audio.play('swell');
    game.audio.play('chime', cinematicMs('found') * 0.45);
  };
  // Sound settings in the menu (DESIGN §18.4): mute and three volume steps.
  game.acts['audio-mute'] = () => game.audio.setSettings({ muted: !game.audio.settings.muted });
  game.acts['audio-step'] = (data) => {
    const ch = data.ch as AudioChannel;
    const step = BALANCE.audio.volumeStep * (data.dir === 'up' ? 1 : -1);
    game.audio.setSettings({ [ch]: Math.round((game.audio.settings[ch] + step) * 10) / 10, muted: false });
    game.audio.play('ding');
  };

  game.acts['briefing-done'] = () => {
    game.dispatch(markBriefingSeen(game.state, effectiveTier(game.state)));
    game.ui.screen = null;
  };

  return {
    update() {
      const now = performance.now();
      const cine = game.ui.cinematic;
      if (cine && now >= cine.start + cinematicMs(cine.kind)) endCinematic(game, now);
      // v2.0: a new era opens with its briefing, once per profile (DESIGN §25.7). Not over another
      // screen, and not while the first-run tutorial is talking.
      const st = game.state;
      if (game.sessionActive && activeScreen(game) === null && st.flags.tutorialStep === null && !st.flags.guidesSeen.includes(`era${effectiveTier(st)}`)) game.ui.screen = 'briefing';
      const screen = activeScreen(game);
      el.hidden = screen === null;
      el.classList.toggle('cine-mode', screen === 'cinematic');
      setHTML(el, screen ? renderScreen(game, screen, readSave, now) : '');
      // The count-up changes every frame, so it's written straight into the static markup.
      const c = game.ui.cinematic;
      if (c?.kind === 'sale') {
        const count = el.querySelector('.cine .count');
        const k = Math.min(1, Math.max(0, (now - c.start - 0.5 * cinematicMs('sale')) / (0.32 * cinematicMs('sale'))));
        if (count) count.textContent = `◆ +${Math.round(c.points * (1 - (1 - k) ** 3))}`;
      }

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

/** The sale's sound track, timed to the CSS timeline in style.css (stamp at 30%, gems land from 72%). */
function saleSounds(game: Game): void {
  const dur = cinematicMs('sale');
  game.audio.play('powerDown');
  game.audio.play('stamp', dur * 0.36);
  for (let i = 0; i < BALANCE.audio.gemTicks; i++) game.audio.play('gem', dur * 0.72 + i * 90);
  game.audio.play('chime', dur * 0.92);
}

/** Menu rows for sound: mute toggle and − / + per channel. */
function soundSettings(game: Game): string {
  const a = game.audio.settings;
  const row = (ch: AudioChannel, label: string) =>
    `<div class="sound-row"><span class="muted">${label}</span><button class="small" data-act="audio-step" data-ch="${ch}" data-dir="down" title="Quieter">−</button><span class="mono">${Math.round(a[ch] * 100)}%</span><button class="small" data-act="audio-step" data-ch="${ch}" data-dir="up" title="Louder">+</button></div>`;
  return `<div class="sound-settings"><div class="row center"><span class="title">Sound</span><button class="small" data-act="audio-mute" title="Mute or unmute (M)">${a.muted ? '🔇 Off' : '🔊 On'}</button></div>
    ${row('master', 'Master')}${row('effects', 'Effects')}${row('ambience', 'Room hum')}</div>`;
}

/** Ends the cinematic now; after a sale the tree reveals itself. */
function endCinematic(game: Game, now: number): void {
  const c = game.ui.cinematic;
  if (!c) return;
  game.ui.cinematic = null;
  if (c.kind === 'sale') game.ui.treeRevealUntil = now + BALANCE.ui.treeRevealMs * motionScale();
}

/** Static markup: CSS runs the timeline from the durations set inline (DESIGN §17.3). */
function renderCinematic(game: Game): string {
  const c = game.ui.cinematic;
  if (!c) return '';
  const skip = '<div class="cine-skip">Click, Space or Esc to skip</div>';
  if (c.kind === 'sale') {
    // ◆ gems fly from around the screen into the counter; positions come from a fixed hash, not Math.random.
    const gems = Array.from({ length: 18 }, (_, i) => {
      const a = (i / 18) * Math.PI * 2 + ((hash2(i, 7) % 100) / 100) * 0.6;
      const dist = 240 + (hash2(i, 11) % 180);
      return `<span class="gem" style="--dx:${Math.round(Math.cos(a) * dist)}px;--dy:${Math.round(Math.sin(a) * dist * 0.7)}px;--i:${i}">◆</span>`;
    }).join('');
    return `<div class="cine cine-sale" data-act="skip-cinematic" style="--dur:${cinematicMs('sale')}ms">
      <div class="cine-dim"></div>
      <div class="cine-center"><div class="stamp">SOLD</div>
        <div class="cine-points"><div class="label">Founder Points</div><div class="count">◆ +0</div></div>${gems}</div>
      ${skip}</div>`;
  }
  const tierName = tierDef(c.tier as Tier).name;
  return `<div class="cine cine-found" data-act="skip-cinematic" style="--dur:${cinematicMs('found')}ms">
    <div class="title-card"><div class="kicker">Founded</div><div class="company">Company #${c.company}</div>
      <div class="sub">${LOCATION_ICON[c.location]} ${esc(LOCATION_LABEL[c.location])} · Era ${c.tier} · ${esc(tierName)}${c.skills ? ` · ${c.skills} skill${c.skills > 1 ? 's' : ''} active` : ''}</div></div>
    ${skip}</div>`;
}

function stats(s: GameState): string {
  return `<div class="kv screen-stats">
    <div class="k">Days</div><div>${dayOf(s.tick)}</div>
    <div class="k">Era</div><div>${esc(tierDef(effectiveTier(s)).name)}</div>
    <div class="k">Lifetime earnings</div><div>${formatMoney(s.lifetimeEarnings)}</div>
    <div class="k">Games released</div><div>${s.studio.releases}</div>
    <div class="k">Most players at once</div><div>${Math.round(s.exp.peakPlayers).toLocaleString('en-US')}</div>
    <div class="k">Reputation</div><div>${Math.round(s.reputation)}</div></div>`;
}


// ---- Founder Skill Tree (DESIGN §17.2) ----

/** Tree layout in grid units: four branches of two columns under the root. */
const POS: Record<PerkId, [number, number]> = {
  seed: [0.5, 1], investors: [0, 2], bulkDeals: [1, 2], ventureFund: [0, 3], goldenParachute: [0, 4],
  grid: [2.5, 1], greenEnergy: [2, 2], prefab: [3, 2], siliconPartners: [2, 3], coolingResearch: [3, 3],
  brand: [4.5, 1], fastTrack: [4, 2], office: [5, 2], patents: [4, 3], slaGrace: [5, 3],
  autoMaint: [6.5, 1], hardened: [6, 2], insurance: [7, 2], headStart: [6, 3],
};
const ROOT: [number, number] = [3.5, 0];
const ICON: Record<PerkId, string> = {
  seed: '💰', investors: '📈', bulkDeals: '📦', ventureFund: '🚀', goldenParachute: '🪂',
  grid: '⚡', greenEnergy: '☀️', prefab: '🏗️', siliconPartners: '🧩', coolingResearch: '❄️',
  brand: '⭐', fastTrack: '⏩', office: '🏢', patents: '📜', slaGrace: '🤝',
  autoMaint: '🔧', hardened: '🛡️', insurance: '☂️', headStart: '🏁',
};
export const BRANCH_LABEL: Record<Branch, string> = { capital: 'Capital', infra: 'Infrastructure', reputation: 'Reputation', ops: 'Operations' };
const TREE_W = 800;
const TREE_H = 530;
const px = (x: number) => 52 + x * 99.4;
const py = (y: number) => 52 + y * 104;

export type NodeState = 'locked' | 'open' | 'afford' | 'owned' | 'maxed';

export function nodeState(s: GameState, id: PerkId, canBuy: boolean): NodeState {
  const level = s.meta.perks[id];
  if (level >= BALANCE.perks[id].max) return 'maxed';
  if (canBuy && buyPerkError(s, id) === null) return 'afford';
  if (level > 0) return 'owned';
  return perkReachable(s, id) ? 'open' : 'locked';
}

/** Depth below the root (root children = 1), for the reveal order. */
function depthOf(id: PerkId): number {
  let d = 1;
  for (let p = perkParent(id); p !== null; p = perkParent(p)) d++;
  return d;
}

function treeSvg(game: Game, canBuy: boolean, now: number): string {
  const s = game.state;
  const sel = game.ui.selectedPerk;
  const reveal = now < game.ui.treeRevealUntil;
  const burst = game.ui.perkBurst && now < game.ui.perkBurst.at + BALANCE.ui.perkBurstMs * motionScale() ? game.ui.perkBurst : null;
  const links = PERK_IDS.map((id) => {
    const parent = perkParent(id);
    const [x1, y1] = parent ? POS[parent] : ROOT;
    const [x2, y2] = POS[id];
    const a = { x: px(x1), y: py(y1) };
    const b = { x: px(x2), y: py(y2) };
    const lit = parent === null || s.meta.perks[parent] > 0;
    const mid = (a.y + b.y) / 2;
    const fresh = burst !== null && parent === burst.id;
    const anim = reveal ? ` draw" style="animation-delay:${(depthOf(id) - 1) * 180}ms` : fresh ? ' fresh' : '';
    return `<path class="link b-${TREE[id].branch} ${lit ? 'lit' : ''}${anim}" pathLength="1" d="M${a.x},${a.y} C${a.x},${mid} ${b.x},${mid} ${b.x},${b.y}" />`;
  }).join('');
  const nodes = PERK_IDS.map((id) => {
    const [x, y] = POS[id];
    const level = s.meta.perks[id];
    const max = BALANCE.perks[id].max;
    const st = nodeState(s, id, canBuy);
    const fx = reveal ? ' pop' : burst?.id === id ? ' burst' : burst !== null && perkParent(id) === burst.id ? ' newly' : '';
    const delay = reveal ? ` style="animation-delay:${depthOf(id) * 180 + (POS[id][0] % 2) * 40}ms"` : '';
    const float = burst?.id === id ? `<text class="cost-float" y="-34">−◆ ${burst.cost}</text><circle class="burst-ring" r="26" />` : '';
    return `<g class="node ${st} b-${TREE[id].branch} ${sel === id ? 'selected' : ''}${fx}" data-act="select-perk" data-id="${id}" transform="translate(${px(x)},${py(y)})"><g class="node-body"${delay}>
      <title>${esc(PERK_LABEL[id])}: ${esc(perkEffect(id, Math.max(1, level)))}</title>
      <circle class="halo" r="31" /><circle class="ring" r="26" /><circle class="core" r="22" />
      <text class="icon" y="7">${ICON[id]}</text>
      <text class="lvl" y="42">${level}/${max}</text></g>${float}</g>`;
  }).join('');
  const [rx, ry] = ROOT;
  const root = `<g class="node root" transform="translate(${px(rx)},${py(ry)})"><circle class="ring" r="26" /><circle class="core" r="22" /><text class="icon" y="7">◆</text></g>`;
  const heads = (['capital', 'infra', 'reputation', 'ops'] as const)
    .map((b, i) => `<text class="branch-label b-${b}" x="${px(i * 2 + 0.5)}" y="${py(1) - 40}">${BRANCH_LABEL[b]}</text>`)
    .join('');
  return `<svg class="tree" viewBox="0 0 ${TREE_W} ${TREE_H}" preserveAspectRatio="xMidYMid meet">${links}${heads}${root}${nodes}</svg>`;
}

function nodeCard(game: Game, canBuy: boolean): string {
  const s = game.state;
  const id = game.ui.selectedPerk ?? PERK_IDS.find((p) => buyPerkError(s, p) === null) ?? 'seed';
  const def = BALANCE.perks[id];
  const level = s.meta.perks[id];
  const maxed = level >= def.max;
  const parent = perkParent(id);
  const pips = Array.from({ length: def.max }, (_, i) => (i < level ? '●' : '○')).join('');
  const err = canBuy ? buyPerkError(s, id) : 'Skills are bought between companies';
  const need = parent && !perkReachable(s, id) ? `<div class="warn-text">Needs ${esc(PERK_LABEL[parent])} first</div>` : '';
  const action = maxed
    ? '<div class="pos">Maxed</div>'
    : `<button class="primary ${err ? 'disabled' : ''}" data-act="buy-perk" data-id="${id}" title="${esc(err ?? 'Buy the next level')}">Buy level ${level + 1} · ◆ ${perkPrice(s, id)}</button>`;
  return `<div class="node-card b-${TREE[id].branch}"><div class="muted">${BRANCH_LABEL[TREE[id].branch]}</div>
    <div class="node-title">${ICON[id]} ${esc(PERK_LABEL[id])}</div><div class="mono meta-text">${pips}</div>
    <div class="kv"><div class="k">Now</div><div>${esc(level ? perkEffect(id, level) : 'not bought')}</div>
    ${maxed ? '' : `<div class="k">Next</div><div>${esc(perkEffect(id, level + 1))}</div>`}</div>
    ${need}${action}</div>`;
}

function renderSkillTree(game: Game, fromGameOver: boolean, now: number): string {
  const s = game.state;
  const earned = fromGameOver ? 0 : salePoints(s);
  const head = fromGameOver
    ? `<h1 class="neg">Founder Skill Tree</h1><p class="muted center-text">Bankruptcy earns no Founder Points, but your skills and unspent ◆ are safe.</p>`
    : `<h1 class="meta-text">Company sold</h1><p class="muted center-text">You sold it for <b class="meta-text">◆ ${earned}</b> after ${formatMoney(s.lifetimeEarnings)} in earnings.</p>`;
  return `<div class="panel-screen tree-screen">${head}
    <div class="tree-top"><span class="muted">Skills last for every company you found. Unspent ◆ carry over.</span><span class="big-points">◆ ${s.meta.founderPoints}</span></div>
    <div class="tree-wrap">${treeSvg(game, true, now)}${nodeCard(game, true)}</div>
    ${locationPicker(game)}
    <button class="primary" data-act="found-company">Found company #${s.meta.runs + 1} in ${esc(LOCATION_LABEL[game.ui.foundLocation])}</button></div>`;
}

/** Where to found the next company (DESIGN §19.1): one card per location. */
function locationPicker(game: Game): string {
  const s = game.state;
  const cards = LOCATION_IDS.map((id) => {
    const err = locationError(id);
    const picked = game.ui.foundLocation === id;
    const visited = s.meta.locations.includes(id) ? '<span class="muted"> · been here</span>' : '';
    return `<button class="location-card ${picked ? 'active' : ''} ${err ? 'disabled' : ''}" data-act="pick-location" data-id="${id}" title="${esc(err ?? LOCATION_BLURB[id])}">
      <div class="loc-name">${LOCATION_ICON[id]} ${esc(LOCATION_LABEL[id])}${visited}</div>
      <div class="loc-effects mono">${locationEffects(id).map(esc).join(' · ')}</div>
      <div class="loc-blurb muted">${esc(err ?? LOCATION_BLURB[id])}</div></button>`;
  }).join('');
  return `<div class="location-picker"><div class="title">Where to?</div><div class="location-cards">${cards}</div></div>`;
}

function renderRebirth(game: Game): string {
  const s = game.state;
  const points = salePoints(s);
  const keepLicences = s.meta.perks.patents > 0;
  const confirm = game.ui.confirmSale
    ? `<button class="primary danger" data-act="sale-confirm">Confirm sale: start over for ◆ ${points}</button>`
    : `<button class="primary" data-act="sale-arm">Sell company</button>`;
  return `<div class="panel-screen wide"><h1>Sell the company?</h1>
    <p class="muted center-text">You'd earn</p><div class="big-points center-text">◆ ${points}</div>
    <div class="keep-lose">
      <div><b class="pos">You keep</b><ul><li>Founder Points (◆ ${s.meta.founderPoints} + ${points})</li><li>Founder Skill Tree</li><li>Profile stats</li><li>Era briefings read</li>${keepLicences ? '<li>Learned buildings and servers, each from its era (Patents)</li>' : ''}</ul></div>
      <div><b class="neg">You lose</b><ul><li>Cash (${formatMoney(Math.floor(s.cash))})</li><li>Every room, site, rack and server</li>${keepLicences ? '' : '<li>Learned tech</li>'}<li>Improvements</li><li>The era, reputation and clients: you start again in a basement</li></ul></div>
    </div>
    ${confirm}
    <button data-act="sale-back">Keep running it</button></div>`;
}

/**
 * v2.0 era briefing (DESIGN §25.7): the place, the problem, the new verb and the new tech, in the
 * era's voice. Shown once per profile per era; it pauses the game like any screen. Replaces the
 * retired feature guides (decision RT2).
 */
/**
 * v2.0 the finale (DESIGN §25.6; decision FI1): where you started, where you are, who is still there.
 * Told by whichever comes second, the $1M screen or the Autonomy briefing, so everyone hears it once.
 */
function finaleStory(s: GameState): string {
  const mmo = flagshipTitle(s);
  const fp = s.company.firstPlayer;
  return `You started in a basement with one tower and a game nobody had heard of. Now the company runs itself${s.sites.length ? ` in ${s.sites.length + 1} places` : ''}, and nobody needs to be awake for it.${mmo && fp ? ` ${esc(fp)} still logs in to ${esc(mmo)} every night.` : ''}`;
}

function renderBriefing(game: Game): string {
  const s = game.state;
  const tier = effectiveTier(s);
  const def = tierDef(tier);
  const copy = ERA_COPY[tier - 1];
  const kit = techOpenedAt(tier).filter((id) => BALANCE.tech[id].exp === 'kit').map((id) => TECH_LABEL[id]);
  const learn = techOpenedAt(tier).filter((id) => BALANCE.tech[id].exp !== 'kit');
  const next = nextTier(s);
  const nextLine = next ? `To move on: ${tierGoals(s, next).map((g) => `${g.label.toLowerCase()} ${g.need.toLocaleString('en-US')}`).join(', ')}, then <b>${esc(tierDef(next).act)}</b>.` : s.flags.won ? 'You have already won. What is left is deciding what the company is for.' : `The finish line: ${formatMoney(BALANCE.economy.winLifetime)} in lifetime earnings.`;
  return `<div class="panel-screen briefing"><div class="brief-icon">${def.icon}</div>
    <div class="brief-kicker">Era ${tier} of ${MAX_TIER}</div><h1>${esc(def.name)}</h1>
    ${copy ? `<p class="voice">${esc(copy.line)}</p>
    <div class="brief-grid"><div><small>Where</small>${esc(copy.place)}</div><div><small>The problem</small>${esc(copy.problem)}</div><div><small>What's new</small>${esc(copy.verb)}</div></div>` : ''}
    ${kit.length ? `<div class="brief-tech"><small>Comes with the place</small>${kit.map((k) => `<span class="chip era">${esc(k)}</span>`).join(' ')}</div>` : ''}
    ${learn.length ? `<div class="brief-tech"><small>You can learn here</small>${learn.map((id) => `<span class="chip" title="${esc(techHint(id))}">💡 ${esc(TECH_LABEL[id])}</span>`).join(' ')}</div>` : ''}
    ${!next && s.flags.won ? `<p class="voice">${finaleStory(s)}</p>` : ''}
    <p class="muted" style="font-size:12.5px">${nextLine}</p>
    <button class="primary" data-act="briefing-done">Let's go</button></div>`;
}

function renderScreen(game: Game, screen: Exclude<Screen, null> | 'gameover' | 'won' | 'cinematic', readSave: () => SavedProfile | null, now: number): string {
  const s = game.state;
  switch (screen) {
    case 'cinematic':
      return renderCinematic(game);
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
          ? `<div class="row center"><button class="danger" data-act="menu-delete-confirm">Delete everything, skills and ◆ too?</button>
             <button data-act="menu-delete-keep">Keep it</button></div>`
          : `<button class="link danger" data-act="menu-delete">Delete save</button>`;
      const newGame = game.ui.confirmNew
        ? `<div class="row center"><button class="danger" data-act="menu-new-confirm">Abandon this company? (skills and ◆ kept)</button>
           <button data-act="menu-new-keep">Back</button></div>`
        : `<button class="${save || game.sessionActive ? '' : 'primary'}" data-act="menu-new">New game</button>`;
      return `<div class="panel-screen"><h1>Server Farm Tycoon</h1>
        <p class="muted">From a tower PC in the basement to a company that runs itself. Keep your players online.</p>
        ${game.sessionActive ? '<button class="primary" data-act="menu-resume">Resume</button>' : ''}
        ${save && !game.sessionActive ? `<button class="primary" data-act="menu-continue">Continue saved game</button>` : ''}
        ${runLine}
        ${newGame}
        <button data-act="open-handbook" title="Every system explained (B)">📖 Handbook</button>
        ${game.sessionActive && !s.flags.betweenRuns && !s.flags.gameOver ? '<button data-act="tut-replay" title="Walk through the basics again">Replay tutorial</button>' : ''}
        ${del}
        ${soundSettings(game)}</div>`;
    }
    case 'handbook':
      return renderHandbook(game);
    case 'oldsave':
      return `<div class="panel-screen"><h1>Old save</h1>
        <p>Save from an older version — start new game?</p>
        <button class="primary" data-act="menu-fresh">Start new game</button>
        <button data-act="menu-back">Back</button></div>`;
    case 'gameover':
      return `<div class="panel-screen"><h1 class="neg">Bankrupt</h1>
        <p class="muted">Cash stayed below $0 for ${BALANCE.economy.bankruptTicks} hours.</p>
        ${stats(s)}
        <button class="primary" data-act="open-perks">Found new company (skills kept)</button></div>`;
    case 'won': {
      const canSell = sellCompanyError(s) === null;
      // The finale, if Autonomy came first; otherwise the Autonomy briefing tells it later (FI1).
      const hands = effectiveTier(s) >= BALANCE.automation.alwaysOnEra;
      const story = hands
        ? finaleStory(s)
        : `You started in a basement with one tower. ${formatMoney(BALANCE.economy.winLifetime)} later, the company is still growing, and it could use a few more of you.`;
      return `<div class="panel-screen briefing"><div class="brief-icon">${tierDef(effectiveTier(s)).icon}</div><h1>${formatMoney(BALANCE.economy.winLifetime)}</h1>
        <p class="voice">${story}</p>
        ${stats(s)}
        <button class="primary" data-act="keep-playing">Keep playing</button>
        ${canSell ? `<button data-act="open-rebirth">Sell the company for ◆ ${salePoints(s)}…</button>` : ''}</div>`;
    }
    case 'briefing':
      return renderBriefing(game);
    case 'rebirth':
      return renderRebirth(game);
    case 'perks':
      return renderSkillTree(game, s.flags.gameOver && !s.flags.betweenRuns, now);
  }
}
