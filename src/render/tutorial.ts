// Coach overlay (DESIGN §20 first-run tutorial, §21.2 feature guides; decisions TU1, GD1): a
// spotlight that glides between the real controls, an animated hand, and a step card. Step logic
// is the pure src/tutorial.ts; guide text is render/guides.ts. The dim layer ignores the pointer,
// so the player clicks the real buttons underneath. Feature guides pause the game while they show.
import { completeTutorial, markGuideSeen, placementError, resetGuides, restartTutorial, setGuidesOff, setSpeed, setTutorialStep, skipTutorial } from '../actions';
import { BALANCE } from '../balance';
import { formatMoney } from '../format';
import type { Game } from '../game';
import { priceOf } from '../sim/modifiers';
import type { GameState } from '../state';
import { actionDone, GUIDE_CHAPTER, nextGuide, resolveStep, stepId, TUTORIAL_STEPS, type TutorialStepId } from '../tutorial';
import { hash2 } from './art';
import { el, first, rackRect, selectRack, tileRect, type CoachStep, type Rect } from './coach';
import { GUIDES } from './guides';
import { activeScreen } from './screens';
import { byId, esc } from './ui';

const PAD = 6;
const MARGIN = 12;
const CARD_GAP = 16;
const START_GAME = '#panel [data-act="start-game"]';
const ASSIGN = '#panel [data-act="set-task"]';
const ADD_BASIC = '#panel [data-act="add-server"][data-kind="basic"]';
/** Space the hand needs beside its target. */
const HAND_ROOM = 40;

/** A free tile near the room's centre for the first rack. */
function suggestedTile(s: GameState): { x: number; y: number } | null {
  const cx = Math.floor((s.roomCols - 1) / 2);
  const cy = Math.floor((s.roomRows - 1) / 2);
  for (let r = 0; r < Math.max(s.roomCols, s.roomRows); r++) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && y >= 0 && x < s.roomCols && y < s.roomRows && placementError(s, 'rack', x, y) === null) return { x, y };
      }
  }
  return null;
}

const STEPS: Record<TutorialStepId, CoachStep> = {
  welcome: {
    title: 'Welcome to Server Farm Tycoon',
    body: () => "You run a game studio from your garage, and your own servers build and host your games. Let's get your first game started: it takes about a minute.",
    next: "Let's go",
  },
  pickRack: {
    title: 'Build a rack',
    body: () => 'Servers live in racks. Click <b>Server Rack</b>, or press <kbd>R</kbd>.',
    target: () => el('[data-act="build"][data-kind="rack"]'),
    hand: true,
  },
  placeRack: {
    title: 'Place it',
    body: (s) => `Click the glowing floor tile to place your rack (${formatMoney(priceOf(s, 'rack'))}). Right-click or <kbd>Esc</kbd> cancels.`,
    target: (game) => {
      const t = suggestedTile(game.state);
      return t ? tileRect(game, t.x, t.y) : null;
    },
    hand: true,
  },
  addServer: {
    title: 'Add a server',
    body: () => `A Basic server gives ${BALANCE.servers.basic.compute} compute: enough to build a small game. Click <b>+ Basic</b>.`,
    target: (game) => first(() => el(ADD_BASIC), () => rackRect(game)),
    scrollTo: ADD_BASIC,
    hand: true,
    enter: (game) => selectRack(game),
  },
  startGame: {
    title: 'Start your first game',
    body: () => `In the <b>🎮 Studio</b> tab, a small <b>Puzzle</b> game is ready to go (and puzzles are trending). Press <b>Start</b> to pay its ${formatMoney(BALANCE.studio.sizes.small.cost)} budget.`,
    target: () => first(() => el(START_GAME), () => el('[data-act="tab"][data-tab="studio"]')),
    scrollTo: START_GAME,
    hand: true,
    enter: (game) => {
      game.ui.tab = 'studio';
    },
  },
  devCluster: {
    title: 'Put your servers on it',
    body: () => 'Your rack is a <b>cluster</b> of one. Click it here to make it build the game: every compute-hour it runs is a compute-hour of work.',
    target: () => el(ASSIGN),
    scrollTo: ASSIGN,
    hand: true,
    enter: (game) => {
      game.ui.tab = 'studio';
    },
  },
  unpause: {
    title: 'Start the clock',
    body: () => 'The game starts paused. Press <kbd>Space</kbd> or <b>1×</b> to let time run.',
    target: () => el('#topbar .speeds'),
    hand: true,
  },
  money: {
    title: 'Ship it, then keep it fresh',
    body: () => 'When the game is ready, <b>Release</b> it: it goes live on the servers that built it, and players pay you every hour. Keep enough compute for them, and ship DLC and updates as it ages. Short on cash meanwhile? Racks with no game rent their compute to clients in the <b>Contracts</b> tab.',
    target: () => el('#topbar .stat.cash'),
    next: 'Next',
  },
  power: {
    title: 'Mind the power',
    body: () => `Every server draws watts. Go over capacity and the newest servers trip offline. A <b>PDU</b> (<kbd>E</kbd>) adds ${BALANCE.entities.pdu.capacityW.toLocaleString('en-US')}W.`,
    target: () => el('#topbar .power-stat'),
    next: 'Next',
  },
  heat: {
    title: 'Keep it cool',
    body: () =>
      `Servers make heat (<kbd>H</kbd> shows it). Above ${BALANCE.heat.warn}°C they wear out faster, above ${BALANCE.heat.crit}°C they fail. Put a <b>Fan Wall</b> (<kbd>F</kbd>) next to busy racks.`,
    target: () => el('[data-act="build"][data-kind="fanWall"]'),
    next: 'Next',
  },
  progress: {
    title: 'Grow your company',
    body: () => 'Earn money and reputation and ship releases to climb six tiers. Each one unlocks new genres, bigger games and new kit. The <b>Progress</b> tab shows your next goals. Link racks with cables (<kbd>K</kbd>) to build and host bigger games.',
    target: () => el('[data-act="tab"][data-tab="progress"]'),
    next: 'Next',
  },
  done: {
    title: "You're all set!",
    body: () => 'Short guides will pop up as new features appear, and the <b>📖 Handbook</b> (<kbd>B</kbd>) explains everything in detail. Good luck!',
    next: 'Start playing',
  },
};

/** A tiny animated rack for the welcome card: blinking LEDs and a spinning fan, pure CSS. */
function heroRack(): string {
  const bays = Array.from({ length: 4 }, (_, i) => `<div class="tut-bay"><i style="--d:${i * 0.37}s"></i><i style="--d:${i * 0.23 + 0.5}s"></i><span></span></div>`).join('');
  return `<div class="tut-hero"><div class="tut-rack">${bays}</div><div class="tut-fan"><div class="blades"></div></div></div>`;
}

/** Confetti for the last card; positions come from a fixed hash (no Math.random, rule 2). */
function confetti(): string {
  const colors = ['var(--accent)', 'var(--meta)', 'var(--warn)', 'var(--ok)', 'var(--cool)', 'var(--bad)'];
  return `<div class="tut-confetti">${Array.from({ length: 28 }, (_, i) => {
    const angle = (i / 28) * Math.PI * 2 + ((hash2(i, 3) % 100) / 100) * 0.4;
    const dist = 90 + (hash2(i, 5) % 120);
    return `<span style="--x:${Math.round(Math.cos(angle) * dist)}px;--y:${Math.round(Math.sin(angle) * dist * 0.8 - 40)}px;--r:${hash2(i, 9) % 360}deg;--c:${colors[i % colors.length]};--d:${(hash2(i, 13) % 200) / 1000}s"></span>`;
  }).join('')}</div>`;
}

function dots(n: number, of: number): string {
  return `<div class="tut-dots">${Array.from({ length: of }, (_, i) => `<i class="${i + 1 < n ? 'done' : i + 1 === n ? 'now' : ''}"></i>`).join('')}<span class="muted">${n} / ${of}</span></div>`;
}

function tutorialCard(game: Game, step: number): string {
  const id = stepId(step);
  const def = STEPS[id];
  const counted = TUTORIAL_STEPS.length - 2; // welcome and done aren't counted
  const waiting = def.next ? `<button class="primary" data-act="tut-next">${esc(def.next)}</button>` : '<span class="tut-wait"><i></i>Do it to continue</span>';
  const skip = id === 'done' ? '' : '<button class="link" data-act="tut-skip">Skip tutorial</button>';
  return `<div class="tut-card ${id}">
    ${id === 'welcome' ? heroRack() : ''}${id === 'done' ? confetti() : ''}
    ${id === 'welcome' || id === 'done' ? '' : dots(step, counted)}<div class="tut-title">${esc(def.title)}</div><div class="tut-body">${def.body(game.state)}</div>
    <div class="tut-actions">${waiting}${skip}</div></div>`;
}

function guideCard(game: Game, guide: NonNullable<Game['ui']['guide']>): string {
  const def = GUIDES[guide.id];
  const step = def.steps[guide.step];
  if (!step) return '';
  const last = guide.step === def.steps.length - 1;
  return `<div class="tut-card guide">
    <div class="tut-kicker">💡 New${def.steps.length > 1 ? ` · ${guide.step + 1} / ${def.steps.length}` : ''}</div>
    <div class="tut-title">${esc(step.title)}</div><div class="tut-body">${step.body(game.state)}</div>
    <div class="tut-actions"><button class="primary" data-act="guide-next">${last ? 'Got it' : 'Next'}</button>
      <button class="small" data-act="open-handbook" data-chapter="${GUIDE_CHAPTER[guide.id]}" title="Open the Handbook chapter">📖 Read more</button></div>
    <button class="link tut-off" data-act="guide-off" title="You can turn them back on in ☰ Menu">Turn off guides</button></div>`;
}

export interface TutorialOverlay {
  update(): void;
}

export function createTutorial(game: Game): TutorialOverlay {
  const root = byId('tutorial');
  root.innerHTML = '<div class="tut-spot"></div><div class="tut-hand">👆</div><div class="tut-card-wrap"></div>';
  const spot = root.querySelector<HTMLElement>('.tut-spot');
  const hand = root.querySelector<HTMLElement>('.tut-hand');
  const wrap = root.querySelector<HTMLElement>('.tut-card-wrap');
  if (!spot || !hand || !wrap) throw new Error('tutorial markup');
  /** Key of the card on screen ("t3" for tutorial step 3, "g:heat:1" for a guide step). */
  let shown: string | null = null;
  /** The card whose panel target has been scrolled into view (once, so the player can scroll away). */
  let scrolledFor: string | null = null;

  game.acts['tut-next'] = () => {
    const step = game.state.flags.tutorialStep;
    if (step === null) return;
    if (stepId(step) === 'done') game.dispatch(completeTutorial(game.state));
    else game.dispatch(setTutorialStep(game.state, step + 1));
  };
  game.acts['tut-skip'] = () => game.dispatch(skipTutorial(game.state));
  game.acts['tut-replay'] = () => {
    if (game.dispatch(restartTutorial(game.state))) game.ui.screen = null;
  };

  /** Ends the guide on screen: marks it seen, resumes the clock, and waits a moment before the next. */
  function finishGuide(): void {
    const g = game.ui.guide;
    if (!g) return;
    game.dispatch(markGuideSeen(game.state, g.id));
    game.ui.guide = null;
    game.ui.guideCooldownUntil = performance.now() + BALANCE.guides.cooldownMs;
    if (g.resume > 0 && game.state.speed === 0 && !game.state.flags.betweenRuns) game.dispatch(setSpeed(game.state, g.resume));
  }
  game.acts['guide-next'] = () => {
    const g = game.ui.guide;
    if (!g) return;
    if (g.step + 1 < GUIDES[g.id].steps.length) game.ui.guide = { ...g, step: g.step + 1 };
    else finishGuide();
  };
  game.acts['guide-off'] = () => {
    game.dispatch(setGuidesOff(game.state, true));
    finishGuide();
    game.toast('info', 'Feature guides are off. Turn them back on in ☰ Menu; the 📖 Handbook (B) has everything.');
  };
  game.acts['guides-toggle'] = () => game.dispatch(setGuidesOff(game.state, !game.state.flags.guidesOff));
  game.acts['guides-reset'] = () => {
    if (game.dispatch(resetGuides(game.state))) game.toast('info', 'Feature guides will show again as each feature comes up');
  };

  function place(r: Rect | null, withHand: boolean, isTile: boolean): void {
    if (!spot || !hand || !wrap) return;
    const card = wrap.firstElementChild as HTMLElement | null;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    if (!r) {
      // No target: the spotlight shrinks to the centre, so the whole screen dims behind the card.
      Object.assign(spot.style, { left: `${vw / 2}px`, top: `${vh / 2}px`, width: '0px', height: '0px' });
      spot.classList.add('none');
      hand.style.display = 'none';
      if (card) Object.assign(wrap.style, { left: `${Math.max(MARGIN, (vw - card.offsetWidth) / 2)}px`, top: `${Math.max(MARGIN, (vh - card.offsetHeight) / 2)}px` });
      return;
    }
    spot.classList.remove('none');
    Object.assign(spot.style, { left: `${r.x - PAD}px`, top: `${r.y - PAD}px`, width: `${r.w + PAD * 2}px`, height: `${r.h + PAD * 2}px` });
    hand.style.display = withHand ? '' : 'none';
    hand.classList.toggle('tap', isTile);
    // Point up from below; near the bottom edge, point down from above instead.
    const flip = !isTile && r.y + r.h + HAND_ROOM > vh;
    hand.classList.toggle('down', flip);
    hand.textContent = flip ? '👇' : '👆';
    hand.style.left = `${r.x + r.w / 2}px`;
    hand.style.top = `${isTile ? r.y + r.h / 2 : flip ? r.y - HAND_ROOM : r.y + r.h + 2}px`;
    if (!card) return;
    const cw = card.offsetWidth;
    const ch = card.offsetHeight;
    const clampX = (x: number) => Math.min(vw - cw - MARGIN, Math.max(MARGIN, x));
    const clampY = (y: number) => Math.min(vh - ch - MARGIN, Math.max(MARGIN, y));
    const below = r.y + r.h + PAD + CARD_GAP + (withHand ? HAND_ROOM : 0);
    let x: number;
    let y: number;
    if (below + ch <= vh - MARGIN) [x, y] = [clampX(r.x + r.w / 2 - cw / 2), below];
    else if (r.y - PAD - CARD_GAP - ch >= MARGIN) [x, y] = [clampX(r.x + r.w / 2 - cw / 2), r.y - PAD - CARD_GAP - ch];
    else if (r.x - PAD - CARD_GAP - cw >= MARGIN) [x, y] = [r.x - PAD - CARD_GAP - cw, clampY(r.y + r.h / 2 - ch / 2)];
    else [x, y] = [clampX(r.x + r.w + PAD + CARD_GAP), clampY(r.y + r.h / 2 - ch / 2)];
    Object.assign(wrap.style, { left: `${x}px`, top: `${y}px` });
  }

  /** Shows `step` under `key`: runs its enter hook and builds the card once, then places it every frame. */
  function show(key: string, step: CoachStep, html: () => string, withHand: boolean, isTile: boolean): void {
    if (!wrap) return;
    if (shown !== key) {
      shown = key;
      step.enter?.(game);
      wrap.innerHTML = html();
    }
    // A target inside the scrolling side panel appears a frame or two after a tab switch:
    // centre it once, as soon as it exists.
    if (step.scrollTo && scrolledFor !== key) {
      const node = document.querySelector(step.scrollTo);
      if (node) {
        node.scrollIntoView({ block: 'center' });
        scrolledFor = key;
      }
    }
    place(step.target?.(game) ?? null, withHand, isTile);
  }

  function hide(): void {
    root.hidden = true;
    shown = null;
  }

  /** First-run tutorial; returns false when it isn't running. */
  function updateTutorial(): boolean {
    let step = game.state.flags.tutorialStep;
    if (step === null) return false;
    if (!game.sessionActive || activeScreen(game) !== null) {
      hide();
      return true;
    }
    root.hidden = false;
    // Action steps finish when the player does the thing (also when done out of order).
    const view = { buildKind: game.ui.buildKind };
    const resolved = resolveStep(step, game.state, view);
    if (resolved !== step && game.dispatch(setTutorialStep(game.state, resolved))) {
      game.audio.play(stepId(resolved) === 'done' ? 'fanfare' : 'ding');
      step = resolved;
    }
    const id = stepId(step);
    const def = STEPS[id];
    if (shown !== `t${step}` && id === 'done') game.audio.play('fanfare');
    const at = step;
    show(`t${at}`, def, () => tutorialCard(game, at), Boolean(def.hand) && actionDone(id, game.state, view) === false, id === 'placeRack');
    return true;
  }

  /** Feature guides: one at a time, after a short cooldown, pausing the game while shown. */
  function updateGuides(): void {
    const screen = activeScreen(game);
    if (!game.sessionActive || game.ui.cinematic) return hide();
    if (!game.ui.guide) {
      const id = performance.now() >= game.ui.guideCooldownUntil ? nextGuide(game.state) : null;
      const canShow = id !== null && (id === 'skillTree' ? screen === 'perks' : screen === null);
      if (!id || !canShow) return hide();
      game.ui.guide = { id, step: 0, resume: game.state.speed };
      if (game.state.speed > 0) game.dispatch(setSpeed(game.state, 0));
      game.audio.play('ding');
    }
    const g = game.ui.guide;
    const visible = g.id === 'skillTree' ? screen === 'perks' : screen === null;
    if (!visible) return hide();
    const step = GUIDES[g.id].steps[g.step];
    if (!step) return finishGuide();
    root.hidden = false;
    show(`g:${g.id}:${g.step}`, step, () => guideCard(game, g), Boolean(step.hand), false);
  }

  return {
    update() {
      root.classList.toggle('over-screen', game.ui.guide?.id === 'skillTree');
      if (!updateTutorial()) updateGuides();
    },
  };
}
