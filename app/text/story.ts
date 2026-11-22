// Story wording (rebuild step 7.2): the titles and text of moments and Founder's Calls, in the voice of each era
// (DESIGN §25.7, §25.8). The rules (when each fires, what each answer does) live in core/systems/story.ts; this
// file is only words. Moved from src/sim/story.ts; each text is a function of the few facts it quotes.
import { BALANCE, type Course, type LocationId } from '../../content/index';
import { formatMoney } from './format';
import { LOCATION_LABEL } from './labels';

const PERCENT = 100;

/** What a moment's words need, as the event carries it. */
export interface MomentContext {
  /** The first player's handle ('' on old saves). */
  firstPlayer: string;
  /** The MMO's title, or null once it is gone. */
  mmo: string | null;
  site: LocationId | null;
  awardWon: boolean;
  course: Course | null;
}

/** What a call's words and button summaries need. */
export interface CallContext {
  firstPlayer: string;
  mmo: string | null;
  /** What a publisher would pay for the MMO. */
  offer: number;
  /** The title of the first project still being built. */
  building: string | null;
  /** The first rival studio's name. */
  rival: string | null;
}

const mmoOf = (c: { mmo: string | null }): string => c.mmo ?? 'your game';
const firstOf = (c: { firstPlayer: string }): string => c.firstPlayer || 'your first player';

export interface MomentText {
  title: string;
  text: (c: MomentContext) => string;
}

export const MOMENT_TEXT: Readonly<Record<string, MomentText>> = {
  // ---- The Basement: domestic, funny, small ----
  firstLogin: { title: 'First login', text: (c) => `${firstOf(c)} logged in to ${mmoOf(c)}. You watch them walk out of the starting village and forget to breathe.` },
  fuse: { title: 'The fuse', text: (c) => `Upstairs, the TV goes dark. Mum is not happy. ${mmoOf(c)} goes dark with it.` },
  hot: { title: 'Hot in here', text: () => 'You prop the basement door open with a shoe. It helps a bit.' },
  rent: { title: 'Rent money', text: () => "The dental clinic's website loads in under a second now. They pay on time. You buy a better fan." },
  hundred: { title: 'A hundred players', text: (c) => `A hundred people are in ${mmoOf(c)} right now. ${firstOf(c)} has started a guild.` },
  outgrown: { title: 'Outgrown', text: () => "There's a lock-up for rent across town. A roller door and a real power feed. You've done the maths three times." },
  // ---- The Garage: scrappy, proud, tired ----
  firstAttack: { title: 'Somebody hates your game', text: (c) => `${firstOf(c)}: "is it down?? i was mid-raid". It's a DDoS. Somebody is paying to knock you offline.` },
  twoRacks: { title: 'Two racks, one world', text: () => 'You cable the second rack in and the lag graph goes flat. Now you get why people talk about networks.' },
  firstExpansion: { title: 'The first expansion', text: (c) => `The patch notes run to four pages. ${firstOf(c)} posts them on the forum with forty exclamation marks.` },
  thousand: { title: 'A thousand', text: () => 'A thousand people online at once. The roller door rattles in the wind and none of them know.' },
  lease: { title: 'The lease', text: () => 'An industrial estate, a loading bay, a utility feed. The agent calls it a data hall. You call it next month.' },
  // ---- The Data Hall: confident, professional ----
  secondWorld: { title: 'Two worlds', text: () => 'Two games live at once. You catch yourself checking both before breakfast.' },
  theSea: { title: 'The sound of the sea', text: () => 'Five thousand people online. The air handlers sound like the sea if you close your eyes.' },
  awardNight: {
    title: 'Award night',
    text: (c) =>
      c.awardWon
        ? 'You watch the Game Awards stream on the wall of the data hall. They say your name. You make them say it again on replay.'
        : 'You watch the Game Awards stream on the wall of the data hall. Not this year. You are already planning the next one.',
  },
  listing: { title: 'The listing', text: () => "There's a site for sale near the fjords. Cold air, cheap hydro, nobody around for miles. You read the listing twice." },
  // ---- The Network: sweeping, a little awed ----
  farAway: { title: 'Far away', text: (c) => `Somewhere in ${c.site ? LOCATION_LABEL[c.site] : 'the dark'}, a building you've never set foot in is running your games.` },
  goodPing: { title: 'Good ping', text: (c) => `${firstOf(c)} messages you: "my cousin plays now, from the other side of the world. says the ping is great."` },
  twoLights: { title: 'Two lights', text: () => 'Two lights on the map that you will probably never visit. They blink in time with yours.' },
  goGlobal: { title: 'Every time zone', text: () => 'It is always evening somewhere for one of your games. You need people awake at every hour. Or something like people.' },
  // ---- Global: busy, distant ----
  fourAM: { title: '4am', text: () => 'A rack fails at four in the morning in a time zone you have never been to. You find out at breakfast, from a report.' },
  byHand: { title: 'By hand', text: () => 'Everything you do by hand, the company could do. You know it. It knows it.' },
  // ---- Autonomy: quiet, reflective ----
  threeAM: { title: '3am', text: () => 'At three in the morning a rack fails in a city you have never seen. By two minutes past it is fixed. You were asleep.' },
  theCourse: {
    title: 'What it is for',
    text: (c) =>
      `You tell the company what matters. It listens. ${
        c.course === 'community' ? 'The forums are kinder this week.' : c.course === 'craft' ? 'The next release slips a month. It is better for it.' : c.course === 'harvest' ? 'The numbers go up. The forums go quiet.' : 'It builds, and builds, and builds.'
      }`,
  },
  stillThere: { title: 'Still there', text: (c) => `${firstOf(c)} still logs in to ${mmoOf(c)} every night. Their character stands in the starting village, where you first watched them walk out.` },
  quietRoom: { title: 'The quiet room', text: () => 'You walk through the data hall at night. Nothing needs you. The fans hum. It is the first time in years the building feels like yours again.' },
};

// ---- Founder's Calls ----

const C = BALANCE.story.calls;
/** "+$800" / "−$400". */
const cashText = (n: number): string => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n))}`;
/** "+15% fans" / "−30% fans" for a fan multiplier. */
const fansText = (k: number): string => `${k < 1 ? '−' : '+'}${Math.round(Math.abs(k - 1) * PERCENT)}% fans`;
/** "+3 reputation" / "−2 reputation". */
const repText = (n: number): string => `${n < 0 ? '−' : '+'}${Math.abs(n)} reputation`;
const ratingText = (n: number): string => `your MMO’s rating ${n < 0 ? '−' : '+'}${Math.abs(n)}`;
const NOTHING = 'Nothing changes';

export interface CallOptionText {
  label: string;
  /** What it does, in plain words, shown under the button. */
  summary: (c: CallContext) => string;
}

export interface CallText {
  title: string;
  text: (c: CallContext) => string;
  options: readonly [CallOptionText, CallOptionText];
}

export const CALL_TEXT: Readonly<Record<string, CallText>> = {
  guild: {
    title: 'A server of their own',
    text: (c) => `${firstOf(c)}'s guild has forty members now. They want their own server, with their own rules.`,
    options: [
      { label: 'Host it for free', summary: () => `${cashText(-C.guild.hostCost)} · +${C.guild.hostFans} fans · ${ratingText(C.guild.hostRating)}` },
      { label: 'Charge them for it', summary: () => `${cashText(C.guild.chargeCash)} · ${ratingText(C.guild.chargeRating)}` },
    ],
  },
  streamer: {
    title: 'Going live',
    text: (c) => `A streamer with forty thousand followers wants to play ${mmoOf(c)} live tonight. Your servers are what they are.`,
    options: [
      { label: 'Say yes', summary: () => `+${C.streamer.fans} fans · ${repText(C.streamer.rep)} · a viral crowd for ${BALANCE.story.streamTicks} hours: make room` },
      { label: 'Not tonight', summary: () => NOTHING },
    ],
  },
  publisher: {
    title: 'An offer',
    text: (c) => `A publisher offers ${formatMoney(c.offer)} for ${mmoOf(c)}. They would move it to their servers and its players would go with it.`,
    options: [
      { label: 'Sell it', summary: (c) => `+${formatMoney(c.offer)} · the game leaves your studio · ${fansText(C.publisher.sellFans)}` },
      { label: "It's not for sale", summary: () => `${fansText(C.publisher.keepFans)} · ${repText(C.publisher.keepRep)}` },
    ],
  },
  crunch: {
    title: 'Crunch',
    text: (c) => `${c.building ?? 'The next release'} could ship a week early if everyone works nights. Everyone is mostly you.`,
    options: [
      { label: 'Crunch', summary: () => `+${Math.round(BALANCE.story.crunchShare * PERCENT)}% of its work now · ${repText(C.crunch.rep)}` },
      { label: 'Ship when it’s ready', summary: () => NOTHING },
    ],
  },
  oldTower: {
    title: 'The first tower',
    text: (c) => `The tower from the basement still runs in a cupboard at HQ, hosting nothing. The fan rattles. It was the first machine ${mmoOf(c)} ever ran on.`,
    options: [
      { label: 'Keep it running, forever', summary: () => `${fansText(C.oldTower.keepFans)} · ${repText(C.oldTower.keepRep)} · it stays on` },
      { label: 'Recycle it', summary: () => cashText(C.oldTower.recycleCash) },
    ],
  },
  pledge: {
    title: 'A green pledge',
    text: () => 'A climate group asks you to commit every site to renewable power. It costs. It also matters.',
    options: [
      { label: 'Pledge it', summary: () => `${cashText(-BALANCE.story.pledgeCost)} now · ${repText(C.pledge.rep)} · sites run ${Math.round((1 - BALANCE.story.pledgeMult) * PERCENT)}% cheaper for good` },
      { label: 'Not now', summary: () => repText(C.pledge.declineRep) },
    ],
  },
  tour: {
    title: 'A school visit',
    text: () => 'A school asks to bring thirty kids round the data hall. One of them wants to make games when she grows up.',
    options: [
      { label: 'Show them round', summary: () => `${cashText(-C.tour.cost)} · +${C.tour.fans} fans · ${repText(C.tour.rep)}` },
      { label: 'Too busy', summary: () => NOTHING },
    ],
  },
  merger: {
    title: 'A merger',
    text: (c) => `${c.rival ?? 'A rival'} proposes a merger: their marketing, your servers, one company.`,
    options: [
      { label: 'Merge', summary: () => `+${formatMoney(BALANCE.story.mergerCash)} · ${fansText(C.merger.fans)} · ${repText(C.merger.rep)}` },
      { label: 'Stay independent', summary: () => repText(C.merger.refuseRep) },
    ],
  },
  openSource: {
    title: 'Let it live forever',
    text: (c) => `Players ask you to open-source the original ${mmoOf(c)}, so it can never be switched off.`,
    options: [
      { label: 'Open it', summary: () => `${cashText(-C.openSource.cost)} in legal fees · ${fansText(C.openSource.fans)} · ${repText(C.openSource.rep)}` },
      { label: 'Keep it ours', summary: () => NOTHING },
    ],
  },
  sunset: {
    title: 'Switch it off?',
    text: (c) => `The company proposes switching off ${mmoOf(c)}: it costs more to run than it earns. It has written a very polite report.`,
    options: [
      { label: 'It stays on', summary: () => `${cashText(-BALANCE.story.sunsetCost)} to keep it running · ${fansText(C.sunset.keepFans)} · ${repText(C.sunset.keepRep)}` },
      { label: 'Let it go', summary: () => `It goes offline for good · ${cashText(BALANCE.story.sunsetCost)} saved · ${fansText(C.sunset.dropFans)}` },
    ],
  },
  ipo: {
    title: 'Go public?',
    text: () => 'Bankers want to take the company public. Shareholders would want growth, every quarter, for ever.',
    options: [
      { label: 'Ring the bell', summary: () => `+${formatMoney(BALANCE.story.ipoCash)} · the Course is set to Grow` },
      { label: 'Stay private', summary: () => repText(C.ipo.refuseRep) },
    ],
  },
  museum: {
    title: 'A museum',
    text: () => 'A computing museum asks for the wire shelf from the basement, towers and all, for an exhibit about how games got made.',
    options: [
      { label: 'Give it to them', summary: () => `${fansText(C.museum.fans)} · ${repText(C.museum.rep)}` },
      { label: 'Keep it', summary: () => 'Nothing changes. Some things are yours.' },
    ],
  },
};
