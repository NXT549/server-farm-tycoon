// The first-run tutorial's words (DESIGN §20, §25.4, §27.7): the opening scene in the Basement's voice, told in
// balloon tips over the Windows 98 desktop. From the legacy render/tutorial.ts, reworded for the desktop (the
// toolbar, the Selected column, Statistics, the tray, Help) and without emoji. Light markup as in the Handbook:
// **bold** and `keys`.
import type { TutorialStepId } from '../../content/index';

/** What the words need from the game, worded already. */
export interface TutorialFacts {
  /** The founding MMO's title, or "your game". */
  mmo: string;
  cash: string;
  shelfPrice: string;
  towerCompute: number;
  mainsW: string;
  /** The next era's name ("Garage"). */
  nextEra: string;
}

export interface TutorialText {
  title: string;
  body: string;
  /** The button that moves on; absent on a step you finish by doing it. */
  next?: string;
}

export const TUTORIAL_TEXT: Readonly<Record<TutorialStepId, (f: TutorialFacts) => TutorialText>> = {
  welcome: (f) => ({
    title: "Mum's basement",
    body: `You've spent two years coding **${f.mmo}**, a little online world, in your bedroom. Now it needs somewhere to live. You have ${f.cash}, a basement, and one house circuit. Let's get it running.`,
    next: "Let's go >",
  }),
  pickShelf: () => ({
    title: 'A shelf for the machines',
    body: 'Your servers are second-hand tower PCs, and they need somewhere to stand. Click **Shelf** in the toolbar, or press `Q`.',
  }),
  placeShelf: (f) => ({
    title: 'Put it down',
    body: `Click the tile in the dotted box to place the shelf (${f.shelfPrice}). Right-click or \`Esc\` puts the tool away.`,
  }),
  addTower: (f) => ({
    title: 'Your first server',
    body: `A tower PC gives ${f.towerCompute} compute. Click **+ Tower** on one of the shelf's empty slots.`,
  }),
  buildMmo: (f) => ({
    title: 'Finish the game',
    body: `${f.mmo} is most of the way there. Put this shelf to work on it: click **Develop ${f.mmo}**. Every compute-hour the towers run is an hour of work on the game.`,
  }),
  unpause: () => ({
    title: 'Start the clock',
    body: 'The game starts paused. Press `Space`, or the play button down here. One hour in the game is one second.',
  }),
  launch: (f) => ({
    title: 'Launch day',
    body: `When ${f.mmo} reaches 100%, press **Release** in the Studio. It goes live on the towers that built it, and people start playing.`,
    next: 'Next >',
  }),
  players: () => ({
    title: 'Players are load',
    body: 'Every player needs a little compute, every hour. **Players** here is how many are online. Too few servers and the game lags, players leave and reviews drop. More players need more towers.',
    next: 'Next >',
  }),
  fuse: (f) => ({
    title: 'The fuse',
    body: `The house runs on one circuit: **${f.mainsW}**. Go over it and the fuse blows: every machine goes dark for a few hours. Watch this bar. Spare towers can do **side gigs** for local businesses to pay the bills.`,
    next: 'Next >',
  }),
  progress: (f) => ({
    title: 'Outgrow the basement',
    body: `These are your next steps: enough players and releases, then the money to move into the **${f.nextEra}**, with a real power feed. Each new place brings new problems and new tools.`,
    next: 'Next >',
  }),
  done: () => ({
    title: 'Good luck',
    body: "New tech comes from living through its problems, not from a shop: the last button in the toolbar shows what you are close to learning. **Help** (`F1`) explains everything, and **Replay tutorial** in the Start menu runs this again.",
    next: 'Start playing',
  }),
};

/** The hint on a step you finish by doing it. */
export const TUTORIAL_DO_IT = 'Do it to carry on.';
export const TUTORIAL_SKIP = 'Skip tutorial';
