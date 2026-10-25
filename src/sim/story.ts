// v2.0 moments (DESIGN §25.7, §25.8): short story beats in the voice of each era, each once per
// company. A moment only fires in its own era, so a save that arrives late (or skips ahead) never gets
// a flood of old beats. Runs in the events step (decision TK1). Pure: text only, no randomness.
import type { GameState } from '../state';
import { contractSlots } from './contracts';
import { effectiveTier } from './modifiers';
import { goalsMet, nextTier } from './progression';
import { flagshipTitle } from './studio';
import type { TickCtx } from './tick';

export interface MomentDef {
  id: string;
  era: number;
  title: string;
  /** The beat itself, in the era's voice. */
  text: (s: GameState) => string;
  when: (s: GameState) => boolean;
}

/** "Emberfall Online", or "your game" when the MMO is gone (sold, retired, or an old save). */
function mmo(s: GameState): string {
  return flagshipTitle(s) ?? 'your game';
}

/** Your first player's handle, or "your first player" for saves from before v2.0. */
function first(s: GameState): string {
  return s.company.firstPlayer || 'your first player';
}

const players = (s: GameState) => s.studio.games.reduce((a, g) => a + g.players, 0);
const flagshipLive = (s: GameState) => s.studio.games.some((g) => g.id === s.company.flagship);
const readyToMove = (s: GameState) => {
  const next = nextTier(s);
  return next !== null && goalsMet(s, next);
};

export const MOMENTS: readonly MomentDef[] = [
  // ---- The Basement: domestic, funny, small ----
  {
    id: 'firstLogin',
    era: 1,
    title: 'First login',
    text: (s) => `${first(s)} logged in to ${mmo(s)}. You watch them walk out of the starting village and forget to breathe.`,
    when: flagshipLive,
  },
  {
    id: 'fuse',
    era: 1,
    title: 'The fuse',
    text: (s) => `Upstairs, the TV goes dark. Mum is not happy. ${mmo(s)} goes dark with it.`,
    when: (s) => s.power.fuseTicks > 0,
  },
  {
    id: 'hot',
    era: 1,
    title: 'Hot in here',
    text: () => 'You prop the basement door open with a shoe. It helps a bit.',
    when: (s) => s.exp.hotHours > 0,
  },
  {
    id: 'rent',
    era: 1,
    title: 'Rent money',
    text: () => "The dental clinic's website loads in under a second now. They pay on time. You buy a better fan.",
    when: (s) => s.contractsCompleted >= 1 || (s.contracts.length >= contractSlots(s) && s.contracts.length > 0),
  },
  {
    id: 'hundred',
    era: 1,
    title: 'A hundred players',
    text: (s) => `A hundred people are in ${mmo(s)} right now. ${first(s)} has started a guild.`,
    when: (s) => players(s) >= 100,
  },
  {
    id: 'outgrown',
    era: 1,
    title: 'Outgrown',
    text: () => "There's a lock-up for rent across town. A roller door and a real power feed. You've done the maths three times.",
    when: readyToMove,
  },
  // ---- The Garage: scrappy, proud, tired ----
  {
    id: 'firstAttack',
    era: 2,
    title: 'Somebody hates your game',
    text: (s) => `${first(s)}: "is it down?? i was mid-raid". It's a DDoS. Somebody is paying to knock you offline.`,
    when: (s) => s.ddos.active !== null,
  },
  {
    id: 'twoRacks',
    era: 2,
    title: 'Two racks, one world',
    text: () => 'You cable the second rack in and the lag graph goes flat. Now you get why people talk about networks.',
    when: (s) => s.cables.length > 0,
  },
  {
    id: 'firstExpansion',
    era: 2,
    title: 'The first expansion',
    text: (s) => `The patch notes run to four pages. ${first(s)} posts them on the forum with forty exclamation marks.`,
    when: (s) => s.studio.games.some((g) => g.dlcs > 0),
  },
  {
    id: 'thousand',
    era: 2,
    title: 'A thousand',
    text: () => 'A thousand people online at once. The roller door rattles in the wind and none of them know.',
    when: (s) => players(s) >= 1000,
  },
  {
    id: 'lease',
    era: 2,
    title: 'The lease',
    text: () => 'An industrial estate, a loading bay, a utility feed. The agent calls it a data hall. You call it next month.',
    when: readyToMove,
  },
];

/**
 * Runs in stepEvents: at most one new moment a tick, the first in list order whose era is now and
 * whose trigger holds. The UI shows it as a moment card in the feed.
 */
export function stepStory(d: GameState, ctx: TickCtx): void {
  const era = effectiveTier(d);
  for (const m of MOMENTS) {
    if (m.era !== era || d.story.moments.includes(m.id) || !m.when(d)) continue;
    d.story.moments.push(m.id);
    ctx.events.push({ type: 'moment', id: m.id, title: m.title, text: m.text(d) });
    return;
  }
}
