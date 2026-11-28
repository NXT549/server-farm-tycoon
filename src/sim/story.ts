// v2.0 moments and Founder's Calls (DESIGN §25.7, §25.8): story beats and decisions in the voice of
// each era, each once per company. A moment only fires in its own era, so a save that arrives late
// (or skips ahead) never gets a flood of old beats. Calls are scheduled on the story's own RNG stream.
// Both run in the events step (decision TK1). Pure.
import { BALANCE } from '../balance';
import { LOCATION_LABEL, RIVAL_STUDIOS } from '../entities';
import { formatMoney } from '../format';
import { rngInt, rngPick } from '../rng';
import type { GameState, LiveGame } from '../state';
import { clampRep, contractSlots } from './contracts';
import { effectiveTier } from './modifiers';
import { goalsMet, nextTier } from './progression';
import { flagshipTitle } from './studio';
import { retireOnDraft } from '../actions';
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

function flagship(s: GameState): LiveGame | undefined {
  return s.studio.games.find((g) => g.id === s.company.flagship);
}

const players = (s: GameState) => s.studio.games.reduce((a, g) => a + g.players, 0);
const flagshipLive = (s: GameState) => flagship(s) !== undefined;
const readyToMove = (s: GameState) => {
  const next = nextTier(s);
  return next !== null && goalsMet(s, next);
};
const firstSite = (s: GameState) => s.sites[0];
const M = BALANCE.story.moments;

export const MOMENTS: readonly MomentDef[] = [
  // ---- The Basement: domestic, funny, small ----
  { id: 'firstLogin', era: 1, title: 'First login', text: (s) => `${first(s)} logged in to ${mmo(s)}. You watch them walk out of the starting village and forget to breathe.`, when: flagshipLive },
  { id: 'fuse', era: 1, title: 'The fuse', text: (s) => `Upstairs, the TV goes dark. Mum is not happy. ${mmo(s)} goes dark with it.`, when: (s) => s.power.fuseTicks > 0 },
  { id: 'hot', era: 1, title: 'Hot in here', text: () => 'You prop the basement door open with a shoe. It helps a bit.', when: (s) => s.exp.hotHours > 0 },
  {
    id: 'rent',
    era: 1,
    title: 'Rent money',
    text: () => "The dental clinic's website loads in under a second now. They pay on time. You buy a better fan.",
    when: (s) => s.contractsCompleted >= 1 || (s.contracts.length >= contractSlots(s) && s.contracts.length > 0),
  },
  { id: 'hundred', era: 1, title: 'A hundred players', text: (s) => `A hundred people are in ${mmo(s)} right now. ${first(s)} has started a guild.`, when: (s) => players(s) >= M.hundred },
  { id: 'outgrown', era: 1, title: 'Outgrown', text: () => "There's a lock-up for rent across town. A roller door and a real power feed. You've done the maths three times.", when: readyToMove },
  // ---- The Garage: scrappy, proud, tired ----
  { id: 'firstAttack', era: 2, title: 'Somebody hates your game', text: (s) => `${first(s)}: "is it down?? i was mid-raid". It's a DDoS. Somebody is paying to knock you offline.`, when: (s) => s.ddos.active !== null },
  { id: 'twoRacks', era: 2, title: 'Two racks, one world', text: () => 'You cable the second rack in and the lag graph goes flat. Now you get why people talk about networks.', when: (s) => s.cables.length > 0 },
  { id: 'firstExpansion', era: 2, title: 'The first expansion', text: (s) => `The patch notes run to four pages. ${first(s)} posts them on the forum with forty exclamation marks.`, when: (s) => s.studio.games.some((g) => g.dlcs > 0) },
  { id: 'thousand', era: 2, title: 'A thousand', text: () => 'A thousand people online at once. The roller door rattles in the wind and none of them know.', when: (s) => players(s) >= M.thousand },
  { id: 'lease', era: 2, title: 'The lease', text: () => 'An industrial estate, a loading bay, a utility feed. The agent calls it a data hall. You call it next month.', when: readyToMove },
  // ---- The Data Hall: confident, professional ----
  { id: 'secondWorld', era: 3, title: 'Two worlds', text: () => 'Two games live at once. You catch yourself checking both before breakfast.', when: (s) => s.studio.games.length >= M.twoWorlds },
  { id: 'theSea', era: 3, title: 'The sound of the sea', text: () => 'Five thousand people online. The air handlers sound like the sea if you close your eyes.', when: (s) => players(s) >= M.theSea },
  {
    id: 'awardNight',
    era: 3,
    title: 'Award night',
    text: (s) => {
      const last = s.studio.awards[s.studio.awards.length - 1];
      return last?.result === 'won' ? 'You watch the Game Awards stream on the wall of the data hall. They say your name. You make them say it again on replay.' : 'You watch the Game Awards stream on the wall of the data hall. Not this year. You are already planning the next one.';
    },
    when: (s) => s.studio.awards.length > 0,
  },
  { id: 'listing', era: 3, title: 'The listing', text: () => "There's a site for sale near the fjords. Cold air, cheap hydro, nobody around for miles. You read the listing twice.", when: readyToMove },
  // ---- The Network: sweeping, a little awed ----
  {
    id: 'farAway',
    era: 4,
    title: 'Far away',
    text: (s) => {
      const site = firstSite(s);
      return `Somewhere in ${site ? LOCATION_LABEL[site.location] : 'the dark'}, a building you've never set foot in is running your games.`;
    },
    when: (s) => s.sites.length > 0,
  },
  { id: 'goodPing', era: 4, title: 'Good ping', text: (s) => `${first(s)} messages you: "my cousin plays now, from the other side of the world. says the ping is great."`, when: (s) => players(s) >= M.goodPing },
  { id: 'twoLights', era: 4, title: 'Two lights', text: () => 'Two lights on the map that you will probably never visit. They blink in time with yours.', when: (s) => s.sites.length >= M.twoLights },
  { id: 'goGlobal', era: 4, title: 'Every time zone', text: () => 'It is always evening somewhere for one of your games. You need people awake at every hour. Or something like people.', when: readyToMove },
  // ---- Global: busy, distant ----
  { id: 'fourAM', era: 5, title: '4am', text: () => 'A rack fails at four in the morning in a time zone you have never been to. You find out at breakfast, from a report.', when: (s) => s.sites.length >= M.twoLights && s.exp.fixes > 0 },
  { id: 'byHand', era: 5, title: 'By hand', text: () => 'Everything you do by hand, the company could do. You know it. It knows it.', when: readyToMove },
  // ---- Autonomy: quiet, reflective ----
  { id: 'threeAM', era: 6, title: '3am', text: () => 'At three in the morning a rack fails in a city you have never seen. By two minutes past it is fixed. You were asleep.', when: (s) => s.tick % BALANCE.time.ticksPerDay === M.threeAmHour },
  { id: 'theCourse', era: 6, title: 'What it is for', text: (s) => `You tell the company what matters. It listens. ${s.company.course === 'community' ? 'The forums are kinder this week.' : s.company.course === 'craft' ? 'The next release slips a month. It is better for it.' : s.company.course === 'harvest' ? 'The numbers go up. The forums go quiet.' : 'It builds, and builds, and builds.'}`, when: (s) => s.company.course !== null },
  { id: 'stillThere', era: 6, title: 'Still there', text: (s) => `${first(s)} still logs in to ${mmo(s)} every night. Their character stands in the starting village, where you first watched them walk out.`, when: flagshipLive },
  { id: 'quietRoom', era: 6, title: 'The quiet room', text: () => 'You walk through the data hall at night. Nothing needs you. The fans hum. It is the first time in years the building feels like yours again.', when: (s) => s.story.moments.includes('theCourse') && s.story.moments.includes('threeAM') },
];

// ---- Founder's Calls (DESIGN §25.7) ----

export interface CallOption {
  label: string;
  /** What it does, in plain words, shown under the button. */
  summary: (s: GameState) => string;
  apply: (d: GameState) => void;
}

export interface CallDef {
  id: string;
  era: number;
  title: string;
  text: (s: GameState) => string;
  when: (s: GameState) => boolean;
  options: readonly [CallOption, CallOption];
  /** The answer taken if the player doesn't choose in time. */
  fallback: 0 | 1;
}

const addFans = (d: GameState, n: number) => (d.studio.fans = Math.max(0, d.studio.fans + n));
const scaleFans = (d: GameState, k: number) => (d.studio.fans = Math.max(0, d.studio.fans * k));
const addRep = (d: GameState, n: number) => (d.reputation = clampRep(d.reputation + n));
const rateFlagship = (d: GameState, n: number) => {
  const g = flagship(d);
  if (g) g.sentiment = Math.max(0, Math.min(100, g.sentiment + n));
};

/** What a publisher would pay for your MMO: a few weeks of what it earns, never less than the floor. */
export function publisherOffer(s: GameState): number {
  const g = flagship(s);
  return Math.round(Math.max(BALANCE.story.offerMin, (g?.lastRevenue ?? 0) * BALANCE.time.ticksPerDay * BALANCE.story.offerDays));
}

/** The first project still being built, for the crunch call. */
const building = (s: GameState) => s.studio.projects.find((p) => p.work < p.need);

const C = BALANCE.story.calls;

/** "+$800" / "−$400". */
const cashText = (n: number) => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n))}`;
/** "+15% fans" / "−30% fans" for a fan multiplier. */
const fansText = (k: number) => `${k < 1 ? '−' : '+'}${Math.round(Math.abs(k - 1) * 100)}% fans`;
/** "+3 reputation" / "−2 reputation". */
const repText = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n)} reputation`;
const ratingText = (n: number) => `your MMO’s rating ${n < 0 ? '−' : '+'}${Math.abs(n)}`;

export const CALLS: readonly CallDef[] = [
  {
    id: 'guild',
    era: 2,
    title: 'A server of their own',
    text: (s) => `${first(s)}'s guild has forty members now. They want their own server, with their own rules.`,
    when: flagshipLive,
    options: [
      { label: 'Host it for free', summary: () => `${cashText(-C.guild.hostCost)} · +${C.guild.hostFans} fans · ${ratingText(C.guild.hostRating)}`, apply: (d) => { d.cash -= C.guild.hostCost; addFans(d, C.guild.hostFans); rateFlagship(d, C.guild.hostRating); } },
      { label: 'Charge them for it', summary: () => `${cashText(C.guild.chargeCash)} · ${ratingText(C.guild.chargeRating)}`, apply: (d) => { d.cash += C.guild.chargeCash; rateFlagship(d, C.guild.chargeRating); } },
    ],
    fallback: 1,
  },
  {
    id: 'streamer',
    era: 2,
    title: 'Going live',
    text: (s) => `A streamer with forty thousand followers wants to play ${mmo(s)} live tonight. Your servers are what they are.`,
    when: flagshipLive,
    options: [
      {
        label: 'Say yes',
        summary: () => `+${C.streamer.fans} fans · ${repText(C.streamer.rep)} · a viral crowd for ${BALANCE.story.streamTicks} hours: make room`,
        apply: (d) => {
          const g = flagship(d);
          if (g) g.viralTicks = Math.max(g.viralTicks, BALANCE.story.streamTicks);
          addFans(d, C.streamer.fans);
          addRep(d, C.streamer.rep);
        },
      },
      { label: 'Not tonight', summary: () => 'Nothing changes', apply: () => {} },
    ],
    fallback: 1,
  },
  {
    id: 'publisher',
    era: 3,
    title: 'An offer',
    text: (s) => `A publisher offers ${formatMoney(publisherOffer(s))} for ${mmo(s)}. They would move it to their servers and its players would go with it.`,
    when: flagshipLive,
    options: [
      {
        label: 'Sell it',
        summary: (s) => `+${formatMoney(publisherOffer(s))} · the game leaves your studio · ${fansText(C.publisher.sellFans)}`,
        apply: (d) => {
          const g = flagship(d);
          if (!g) return;
          d.cash += publisherOffer(d);
          retireOnDraft(d, g.id); // its DLCs in progress go with it; its servers go back to contracts
          scaleFans(d, C.publisher.sellFans);
        },
      },
      { label: "It's not for sale", summary: () => `${fansText(C.publisher.keepFans)} · ${repText(C.publisher.keepRep)}`, apply: (d) => { scaleFans(d, C.publisher.keepFans); addRep(d, C.publisher.keepRep); } },
    ],
    fallback: 1,
  },
  {
    id: 'crunch',
    era: 3,
    title: 'Crunch',
    text: (s) => `${building(s)?.title ?? 'The next release'} could ship a week early if everyone works nights. Everyone is mostly you.`,
    when: (s) => building(s) !== undefined,
    options: [
      {
        label: 'Crunch',
        summary: () => `+${Math.round(BALANCE.story.crunchShare * 100)}% of its work now · ${repText(C.crunch.rep)}`,
        apply: (d) => {
          const p = building(d);
          if (p) p.work = Math.min(p.need, p.work + p.need * BALANCE.story.crunchShare);
          addRep(d, C.crunch.rep);
        },
      },
      { label: 'Ship when it’s ready', summary: () => 'Nothing changes', apply: () => {} },
    ],
    fallback: 1,
  },
  {
    id: 'oldTower',
    era: 4,
    title: 'The first tower',
    text: (s) => `The tower from the basement still runs in a cupboard at HQ, hosting nothing. The fan rattles. It was the first machine ${mmo(s)} ever ran on.`,
    when: () => true,
    options: [
      { label: 'Keep it running, forever', summary: () => `${fansText(C.oldTower.keepFans)} · ${repText(C.oldTower.keepRep)} · it stays on`, apply: (d) => { scaleFans(d, C.oldTower.keepFans); addRep(d, C.oldTower.keepRep); } },
      { label: 'Recycle it', summary: () => cashText(C.oldTower.recycleCash), apply: (d) => { d.cash += C.oldTower.recycleCash; } },
    ],
    fallback: 0,
  },
  {
    id: 'pledge',
    era: 4,
    title: 'A green pledge',
    text: () => 'A climate group asks you to commit every site to renewable power. It costs. It also matters.',
    when: (s) => s.sites.length > 0,
    options: [
      { label: 'Pledge it', summary: () => `${cashText(-BALANCE.story.pledgeCost)} now · ${repText(C.pledge.rep)} · sites run ${Math.round((1 - BALANCE.story.pledgeMult) * 100)}% cheaper for good`, apply: (d) => { d.cash -= BALANCE.story.pledgeCost; addRep(d, C.pledge.rep); } },
      { label: 'Not now', summary: () => repText(C.pledge.declineRep), apply: (d) => addRep(d, C.pledge.declineRep) },
    ],
    fallback: 1,
  },
  {
    id: 'tour',
    era: 5,
    title: 'A school visit',
    text: () => 'A school asks to bring thirty kids round the data hall. One of them wants to make games when she grows up.',
    when: () => true,
    options: [
      { label: 'Show them round', summary: () => `${cashText(-C.tour.cost)} · +${C.tour.fans} fans · ${repText(C.tour.rep)}`, apply: (d) => { d.cash -= C.tour.cost; addFans(d, C.tour.fans); addRep(d, C.tour.rep); } },
      { label: 'Too busy', summary: () => 'Nothing changes', apply: () => {} },
    ],
    fallback: 1,
  },
  {
    id: 'merger',
    era: 5,
    title: 'A merger',
    text: (s) => `${RIVAL_STUDIOS[s.studio.rivals.games[0]?.studio ?? 0] ?? 'A rival'} proposes a merger: their marketing, your servers, one company.`,
    when: () => true,
    options: [
      { label: 'Merge', summary: () => `+${formatMoney(BALANCE.story.mergerCash)} · ${fansText(C.merger.fans)} · ${repText(C.merger.rep)}`, apply: (d) => { d.cash += BALANCE.story.mergerCash; scaleFans(d, C.merger.fans); addRep(d, C.merger.rep); } },
      { label: 'Stay independent', summary: () => repText(C.merger.refuseRep), apply: (d) => addRep(d, C.merger.refuseRep) },
    ],
    fallback: 1,
  },
  {
    id: 'openSource',
    era: 5,
    title: 'Let it live forever',
    text: (s) => `Players ask you to open-source the original ${mmo(s)}, so it can never be switched off.`,
    // Only while you still run it: a sold or switched-off MMO keeps its id in company.flagship.
    when: flagshipLive,
    options: [
      { label: 'Open it', summary: () => `${cashText(-C.openSource.cost)} in legal fees · ${fansText(C.openSource.fans)} · ${repText(C.openSource.rep)}`, apply: (d) => { d.cash -= C.openSource.cost; scaleFans(d, C.openSource.fans); addRep(d, C.openSource.rep); } },
      { label: 'Keep it ours', summary: () => 'Nothing changes', apply: () => {} },
    ],
    fallback: 1,
  },
  {
    id: 'sunset',
    era: 6,
    title: 'Switch it off?',
    text: (s) => `The company proposes switching off ${mmo(s)}: it costs more to run than it earns. It has written a very polite report.`,
    when: flagshipLive,
    options: [
      { label: 'It stays on', summary: () => `${cashText(-BALANCE.story.sunsetCost)} to keep it running · ${fansText(C.sunset.keepFans)} · ${repText(C.sunset.keepRep)}`, apply: (d) => { d.cash -= BALANCE.story.sunsetCost; scaleFans(d, C.sunset.keepFans); addRep(d, C.sunset.keepRep); } },
      {
        label: 'Let it go',
        summary: () => `It goes offline for good · ${cashText(BALANCE.story.sunsetCost)} saved · ${fansText(C.sunset.dropFans)}`,
        apply: (d) => {
          const g = flagship(d);
          if (g) retireOnDraft(d, g.id); // switched off: its players leave and its servers go back to contracts
          d.cash += BALANCE.story.sunsetCost;
          scaleFans(d, C.sunset.dropFans);
        },
      },
    ],
    fallback: 0,
  },
  {
    id: 'ipo',
    era: 6,
    title: 'Go public?',
    text: () => 'Bankers want to take the company public. Shareholders would want growth, every quarter, for ever.',
    when: () => true,
    options: [
      { label: 'Ring the bell', summary: () => `+${formatMoney(BALANCE.story.ipoCash)} · the Course is set to Grow`, apply: (d) => { d.cash += BALANCE.story.ipoCash; d.company.course = 'grow'; d.company.courseSetAt = d.tick; } },
      { label: 'Stay private', summary: () => repText(C.ipo.refuseRep), apply: (d) => addRep(d, C.ipo.refuseRep) },
    ],
    fallback: 1,
  },
  {
    id: 'museum',
    era: 6,
    title: 'A museum',
    text: () => 'A computing museum asks for the wire shelf from the basement, towers and all, for an exhibit about how games got made.',
    when: () => true,
    options: [
      { label: 'Give it to them', summary: () => `${fansText(C.museum.fans)} · ${repText(C.museum.rep)}`, apply: (d) => { scaleFans(d, C.museum.fans); addRep(d, C.museum.rep); } },
      { label: 'Keep it', summary: () => 'Nothing changes. Some things are yours.', apply: () => {} },
    ],
    fallback: 1,
  },
];

export function callDef(id: string): CallDef | undefined {
  return CALLS.find((c) => c.id === id);
}

/** Calls answered this company are kept as "id:choice". */
export function callAnswered(s: GameState, id: string): number | null {
  const hit = s.story.calls.find((x) => x.startsWith(`${id}:`));
  return hit ? Number(hit.slice(id.length + 1)) : null;
}

/** v2.0 the green pledge keeps sites cheaper for good (DESIGN §25.7). */
export function pledgeMult(s: GameState): number {
  return callAnswered(s, 'pledge') === 0 ? BALANCE.story.pledgeMult : 1;
}

/** Applies an answer to a draft and schedules the next call. */
export function resolveCall(d: GameState, choice: 0 | 1, elapsed: number): CallDef | undefined {
  const pending = d.story.call;
  const def = pending ? callDef(pending.id) : undefined;
  if (!pending || !def) return undefined;
  def.options[choice].apply(d);
  d.story.calls.push(`${def.id}:${choice}`);
  d.story.call = null;
  d.story.nextCallAt = elapsed + rngInt(d.story.rng, BALANCE.story.callGapMin, BALANCE.story.callGapMax) * BALANCE.time.ticksPerDay;
  return def;
}

function stepCalls(d: GameState, ctx: TickCtx): void {
  const S = BALANCE.story;
  const era = effectiveTier(d);
  if (era < S.callFromEra) return;
  const elapsed = d.tick + 1;
  const day = BALANCE.time.ticksPerDay;
  const pending = d.story.call;
  if (pending) {
    if (elapsed < pending.until) return;
    // Nobody answered: the default stands, in the voice of whoever decides when you don't.
    const def = resolveCall(d, callDef(pending.id)?.fallback ?? 1, elapsed);
    if (def) ctx.events.push({ type: 'toast', level: 'info', text: `📜 ${era <= 2 ? 'You never answered' : 'The board decided for you'}: ${def.title.toLowerCase()}. ${def.options[def.fallback].label}.` });
    return;
  }
  if (d.story.nextCallAt === 0) {
    d.story.nextCallAt = elapsed + S.callFirstDays * day;
    return;
  }
  if (elapsed < d.story.nextCallAt) return;
  const open = CALLS.filter((c) => c.era <= era && callAnswered(d, c.id) === null && c.when(d));
  if (!open.length) {
    d.story.nextCallAt = elapsed + day;
    return;
  }
  const def = rngPick(d.story.rng, open);
  d.story.call = { id: def.id, until: elapsed + S.callDays * day };
  ctx.events.push({ type: 'toast', level: 'info', text: `📜 A decision for you: ${def.title}` });
}

/**
 * Runs in stepEvents: at most one new moment a tick, the first in list order whose era is now and
 * whose trigger holds; then Founder's Calls. The UI shows moments as cards in the feed.
 */
export function stepStory(d: GameState, ctx: TickCtx): void {
  const era = effectiveTier(d);
  for (const m of MOMENTS) {
    if (m.era !== era || d.story.moments.includes(m.id) || !m.when(d)) continue;
    d.story.moments.push(m.id);
    ctx.events.push({ type: 'moment', id: m.id, title: m.title, text: m.text(d) });
    break;
  }
  stepCalls(d, ctx);
}
