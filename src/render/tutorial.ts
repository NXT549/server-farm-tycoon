// Coach overlay (DESIGN §20 first-run tutorial; decision TU1): a spotlight that glides between the
// real controls, an animated hand, and a step card. Step logic is the pure src/tutorial.ts. The dim
// layer ignores the pointer, so the player clicks the real buttons underneath. v2.0: the feature
// guides that shared this overlay are retired (decision RT2).
import { completeTutorial, placementError, restartTutorial, setTutorialStep, skipTutorial } from '../actions';
import { BALANCE } from '../balance';
import { formatMoney } from '../format';
import type { Game } from '../game';
import { priceOf } from '../sim/modifiers';
import type { GameState } from '../state';
import { actionDone, resolveStep, stepId, TUTORIAL_STEPS, type TutorialStepId } from '../tutorial';
import { hash2 } from './art';
import { flagshipTitle } from '../sim/studio';
import { el, first, rackRect, selectRack, tileRect, type CoachStep, type Rect } from './coach';
import { activeScreen } from './screens';
import { byId, esc } from './ui';

const PAD = 6;
const MARGIN = 12;
const CARD_GAP = 16;
const ASSIGN = '#panel [data-act="set-task"]';
const ADD_TOWER = '#panel [data-act="add-server"][data-kind="tower"]';
const RELEASE = '#panel [data-act="release-project"]';
/** Space the hand needs beside its target. */
const HAND_ROOM = 40;

/** A free tile near the room's centre for the first shelf. */
function suggestedTile(s: GameState): { x: number; y: number } | null {
  const cx = Math.floor((s.roomCols - 1) / 2);
  const cy = Math.floor((s.roomRows - 1) / 2);
  for (let r = 0; r < Math.max(s.roomCols, s.roomRows); r++) {
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x >= 0 && y >= 0 && x < s.roomCols && y < s.roomRows && placementError(s, 'shelf', x, y) === null) return { x, y };
      }
  }
  return null;
}

const mmoName = (s: GameState) => esc(flagshipTitle(s) ?? 'your game');

// v2.0 the Basement (DESIGN §25.4, §25.8): the tutorial is the opening scene, in the Basement's voice.
const STEPS: Record<TutorialStepId, CoachStep> = {
  welcome: {
    title: "Mum's basement",
    body: (s) => `You've spent two years coding <b>${mmoName(s)}</b>, a little online world, in your bedroom. Now it needs somewhere to live. You have $${s.cash.toLocaleString('en-US')}, a basement, and one house circuit. Let's get it running.`,
    next: "Let's go",
  },
  pickShelf: {
    title: 'A shelf for the machines',
    body: () => 'Your servers are second-hand tower PCs, and they need somewhere to stand. Click <b>Shelf</b> in the dock at the bottom, or press <kbd>Q</kbd>.',
    target: () => el('[data-act="build"][data-kind="shelf"]'),
    hand: true,
  },
  placeShelf: {
    title: 'Put it down',
    body: (s) => `Click the glowing tile to place the shelf (${formatMoney(priceOf(s, 'shelf'))}). Right-click or <kbd>Esc</kbd> cancels.`,
    target: (game) => {
      const t = suggestedTile(game.state);
      return t ? tileRect(game, t.x, t.y) : null;
    },
    hand: true,
  },
  addTower: {
    title: 'Your first server',
    body: () => `A tower PC gives ${BALANCE.servers.tower.compute} compute. Click <b>+ Tower</b> on the shelf.`,
    target: (game) => first(() => el(ADD_TOWER), () => rackRect(game)),
    scrollTo: ADD_TOWER,
    hand: true,
    enter: (game) => selectRack(game),
  },
  buildMmo: {
    title: 'Finish the game',
    body: (s) => `${mmoName(s)} is most of the way there. Put this shelf to work on it: every compute-hour the towers run is an hour of work on the game.`,
    target: () => first(() => el(ASSIGN), () => el('[data-act="tab"][data-tab="studio"]')),
    scrollTo: ASSIGN,
    hand: true,
    enter: (game) => {
      game.ui.tab = 'studio';
      game.ui.selectedId = null;
    },
  },
  unpause: {
    title: 'Start the clock',
    body: () => 'The game starts paused. Press <kbd>Space</kbd> or <b>1×</b>. One hour in the game is one second.',
    target: () => el('#topbar .speeds'),
    hand: true,
  },
  launch: {
    title: 'Launch day',
    body: (s) => `When ${mmoName(s)} reaches 100%, press <b>🚀 Release</b> in the Studio tab. It goes live on the towers that built it, and people start playing.`,
    target: () => first(() => el(RELEASE), () => el('[data-act="tab"][data-tab="studio"]')),
    next: 'Next',
  },
  players: {
    title: 'Players are load',
    body: () => 'Every player needs a little compute, every hour. The <b>👥</b> count up top is how many are online. Too few servers and the game lags, players leave and reviews drop. More players need more towers.',
    target: () => el('#topbar .tb-players'),
    next: 'Next',
  },
  fuse: {
    title: 'The fuse',
    body: () => `The house runs on one circuit: <b>${BALANCE.progression.eras[0].mainsW.toLocaleString('en-US')}W</b>. Go over it and the fuse blows: every machine goes dark for a few hours. Watch the <b>⚡</b> meter. Spare towers can do <b>side gigs</b> (🤝 tab) for local businesses to pay the bills.`,
    target: () => el('#topbar .power'),
    next: 'Next',
  },
  progress: {
    title: 'Outgrow the basement',
    body: () => 'The card in the top left is your next step: enough players and releases, then the money to <b>move into a garage</b> with a real power feed. Each new place brings new problems and new tools.',
    target: () => el('#objective'),
    next: 'Next',
  },
  done: {
    title: 'Good luck',
    body: () => 'New tech comes from living through its problems, not from a shop: the 💡 in the dock shows what you are close to learning. The <b>📖 Handbook</b> (<kbd>B</kbd>) explains everything.',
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
  /** Key of the card on screen ("t3" for tutorial step 3). */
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
    show(`t${at}`, def, () => tutorialCard(game, at), Boolean(def.hand) && actionDone(id, game.state, view) === false, id === 'placeShelf');
    return true;
  }

  return {
    update() {
      if (!updateTutorial()) hide();
    },
  };
}
