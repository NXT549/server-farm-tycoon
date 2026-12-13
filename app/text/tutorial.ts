// The first-run tutorial's words (DESIGN §20, §25.4, §27.7, §28.7): the opening scene in the Basement's voice, told in
// balloon tips over the Windows 98 desktop. From the legacy render/tutorial.ts, reworded for the desktop (the
// toolbar, the Selected column, Statistics, the tray, Help) and without emoji; V22 hosts your friend's MMO instead
// of building your own, and shows where scripts come from (DESIGN §28.7). Light markup as in the Handbook: **bold** and `keys`.
import type { TutorialStepId } from '../../content/index';

/** What the words need from the game, worded already. */
export interface TutorialFacts {
  /** Your friend's MMO's title, or "your friend's game". */
  mmo: string;
  cash: string;
  shelfPrice: string;
  towerCompute: number;
  mainsW: string;
  /** The next era's name ("Garage"). */
  nextEra: string;
  /** Repairs that teach Auto-repair, and its name. */
  repairs: number;
  script: string;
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
    body: `Your best friend has spent two years coding **${f.mmo}**, a little online world. Now it needs somewhere to live, and you said you would host it. You have ${f.cash}, a basement, and one house circuit. Let's get it running.`,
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
  hostMmo: (f) => ({
    title: 'Host the game',
    body: `${f.mmo} needs a home. Click **Host ${f.mmo} here** in the shelf's cluster: its towers run the game for your friend's players from now on.`,
  }),
  unpause: () => ({
    title: 'Start the clock',
    body: 'The game starts paused. Press `Space`, or the play button down here. One hour in the game is one second.',
  }),
  players: (f) => ({
    title: 'Players are load',
    body: `Every player in ${f.mmo} needs a little compute, every hour. **Load** here is the compute your clients use. Too few servers and the game lags and your friend gets unhappy. A game that runs well grows: more players need more towers.`,
    next: 'Next >',
  }),
  scripts: (f) => ({
    title: 'Chores become scripts',
    body: `Towers fail now and then. When one does, select its shelf and press **Repair**. Every chore you do by hand teaches you to **script** it: repair ${f.repairs} servers and you learn **${f.script}**, which then repairs for you, for a small fee an hour. The **Automation** program shows every script and how close you are. The long game is a data centre that runs itself.`,
    next: 'Next >',
  }),
  fuse: (f) => ({
    title: 'The fuse',
    body: `The house runs on one circuit: **${f.mainsW}**. Go over it and the fuse blows: every machine goes dark for a few hours. Watch this bar. Spare towers can take **side gigs** from local businesses (the **Clients** program) to pay the bills.`,
    next: 'Next >',
  }),
  progress: (f) => ({
    title: 'Outgrow the basement',
    body: `These are your next steps: enough load, a few clients seen through to the end, and your first script, then the money to move into the **${f.nextEra}**, with a real power feed. Each new place brings new problems, new tools and new chores to script.`,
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
