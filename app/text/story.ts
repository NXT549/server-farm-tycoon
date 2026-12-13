// Story wording (rebuild step 7.2): the titles and text of moments and Founder's Calls, in the voice of each era
// (DESIGN §25.7, §25.8). The rules (when each fires, what each answer does) live in core/systems/story.ts; this
// file is only words. Moved from src/sim/story.ts; each text is a function of the few facts it quotes. V22 (DESIGN
// §28.5.2): the moments follow your friend's MMO, the anchor client, and the calls are a hosting company's.
import { BALANCE, type Course, type LocationId } from '../../content/index';
import { formatMoney } from './format';
import { LOCATION_LABEL } from './labels';

const PERCENT = 100;

/** What a moment's words need, as the event carries it. */
export interface MomentContext {
  /** Your friend's handle ('' on old saves). */
  firstPlayer: string;
  /** Your friend's MMO, or null once you no longer host it. */
  mmo: string | null;
  site: LocationId | null;
  course: Course | null;
}

/** What a call's words and button summaries need. */
export interface CallContext {
  firstPlayer: string;
  mmo: string | null;
  /** What the poacher's goodbye cheque would be worth now. */
  cheque: number;
}

const mmoOf = (c: { mmo: string | null }): string => c.mmo ?? "your friend's game";
const firstOf = (c: { firstPlayer: string }): string => c.firstPlayer || 'your friend';

/** What the finale quotes (decision FI1): your friend, their MMO if you still host it, and how many places you run. */
export interface FinaleContext {
  firstPlayer: string;
  mmo: string | null;
  /** HQ and the remote sites. */
  places: number;
}

/**
 * The finale (DESIGN §25.6, §28.3; decision FI1): where you started, where you are, who is still there. Told by
 * whichever comes second, lights out or the $1M screen, so everyone hears it once.
 */
export function finaleText(c: FinaleContext): string {
  return `You started in a basement with one tower and a friend's game nobody had heard of. Now the data centre runs itself${c.places > 1 ? ` in ${c.places} places` : ''}, and nobody needs to be awake for it.${c.mmo && c.firstPlayer ? ` ${c.firstPlayer} still logs in to ${c.mmo} every night.` : ''}`;
}

export interface MomentText {
  title: string;
  text: (c: MomentContext) => string;
}

const COURSE_LINE: Record<Course, string> = {
  growth: 'It builds, and builds, and builds.',
  efficiency: 'The power bill falls a little every week.',
  reliability: 'Nothing has gone down in a month. Nobody notices. That is the point.',
  margin: 'The numbers go up. The clients grumble.',
};

export const MOMENT_TEXT: Readonly<Record<string, MomentText>> = {
  // ---- The Basement: domestic, funny, small ----
  firstLogin: { title: 'First login', text: (c) => `${firstOf(c)} logged in to ${mmoOf(c)}, on a tower in your basement. You watch them walk out of the starting village and forget to breathe.` },
  fuse: { title: 'The fuse', text: (c) => `Upstairs, the TV goes dark. Mum is not happy. ${mmoOf(c)} goes dark with it.` },
  hot: { title: 'Hot in here', text: () => 'You prop the basement door open with a shoe. It helps a bit.' },
  rent: { title: 'Rent money', text: () => "The dental clinic's website loads in under a second now. They pay on time. You buy a better fan." },
  firstScript: { title: 'While you made tea', text: () => 'You come back down with a cup of tea, and the Log says a script did a chore without you. You check its work twice. It is fine. It is better than fine.' },
  hundred: { title: 'A hundred players', text: (c) => `A hundred people are in ${mmoOf(c)} right now. ${firstOf(c)} has started a guild.` },
  outgrown: { title: 'Outgrown', text: () => "There's a lock-up for rent across town. A roller door and a real power feed. You've done the maths three times." },
  // ---- The Garage: scrappy, proud, tired ----
  firstAttack: { title: 'Somebody hates us', text: (c) => `${firstOf(c)}: "is it down?? i was mid-raid". It's a DDoS. Somebody is paying to knock you offline.` },
  twoRacks: { title: 'Two racks, one cluster', text: () => 'You cable the second rack in and the lag graph goes flat. Now you get why people talk about networks.' },
  thousand: { title: 'A thousand', text: () => 'A thousand people online at once. The roller door rattles in the wind and none of them know.' },
  lease: { title: 'The lease', text: () => 'An industrial estate, a loading bay, a utility feed. The agent calls it a data hall. You call it next month.' },
  // ---- The Data Hall: confident, professional ----
  theSea: { title: 'The sound of the sea', text: () => 'Five thousand people online. The air handlers sound like the sea if you close your eyes.' },
  listing: { title: 'The listing', text: () => "There's a site for sale near the fjords. Cold air, cheap hydro, nobody around for miles. You read the listing twice." },
  // ---- The Network: sweeping, a little awed ----
  farAway: { title: 'Far away', text: (c) => `Somewhere in ${c.site ? LOCATION_LABEL[c.site] : 'the dark'}, a building you've never set foot in is keeping your clients online.` },
  goodPing: { title: 'Good ping', text: (c) => `${firstOf(c)} messages you: "my cousin plays now, from the other side of the world. says the ping is great."` },
  twoLights: { title: 'Two lights', text: () => 'Two lights on the map that you will probably never visit. They blink in time with yours.' },
  goGlobal: { title: 'Every time zone', text: () => 'It is always evening somewhere for one of your clients. You need people awake at every hour. Or something like people.' },
  // ---- Global: busy, distant ----
  fourAM: { title: '4am', text: () => 'A rack fails at four in the morning in a time zone you have never been to. You find out at breakfast, from a line in the Log a script wrote.' },
  byHand: { title: 'By hand', text: () => 'Everything you do by hand, the company could do. You know it. It knows it.' },
  // ---- Autonomy: quiet, reflective ----
  threeAM: { title: '3am', text: () => 'At three in the morning a rack fails in a city you have never seen. By two minutes past it is fixed. You were asleep.' },
  theCourse: { title: 'What it is for', text: (c) => `You tell the company what matters. It listens. ${c.course ? COURSE_LINE[c.course] : COURSE_LINE.growth}` },
  stillThere: { title: 'Still there', text: (c) => `${firstOf(c)} still logs in to ${mmoOf(c)} every night. Their character stands in the starting village, where you first watched them walk out.` },
  quietRoom: { title: 'The quiet room', text: () => 'You walk through the data hall at night. Nothing needs you. The fans hum. It is the first time in years the building feels like yours again.' },
};

// ---- Founder's Calls ----

const C = BALANCE.story.calls;
/** "+$800" / "−$400". */
const cashText = (n: number): string => `${n < 0 ? '−' : '+'}${formatMoney(Math.abs(n))}`;
/** "+3 reputation" / "−2 reputation". */
const repText = (n: number): string => `${n < 0 ? '−' : '+'}${Math.abs(n)} reputation`;
/** A multiplier as a whole percent of change: 1.2 → "20%". */
const pctOf = (k: number): string => `${Math.round(Math.abs(k - 1) * PERCENT)}%`;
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
    text: (c) => `${firstOf(c)}'s guild has forty members now. They want their own server inside ${mmoOf(c)}, with their own rules.`,
    options: [
      { label: 'Host it for free', summary: (c) => `${cashText(-C.guild.hostCost)} · ${mmoOf(c)} grows ${pctOf(C.guild.hostGrowth)} bigger, for good` },
      { label: 'Charge them for it', summary: (c) => `${cashText(C.guild.chargeCash)} · ${mmoOf(c)}'s happiness −${Math.abs(C.guild.chargeSatisfaction)}` },
    ],
  },
  streamer: {
    title: 'Going live',
    text: (c) => `A streamer with forty thousand followers will play ${mmoOf(c)} live tonight. Your servers are what they are.`,
    options: [
      { label: 'Get ready', summary: (c) => `${cashText(-C.streamer.cost)} · ${mmoOf(c)} grows ${pctOf(C.streamer.growth)} bigger, for good · ${repText(C.streamer.rep)}` },
      { label: 'Let it happen', summary: () => NOTHING },
    ],
  },
  cryptoMiner: {
    title: 'The whole floor',
    text: () => 'A crypto miner wants every spare rack you have for a month, and pays up front. Your other clients would hear about it.',
    options: [
      { label: 'Take the money', summary: () => `${cashText(C.cryptoMiner.cash)} · ${repText(C.cryptoMiner.rep)}` },
      { label: 'Refuse', summary: () => repText(C.cryptoMiner.refuseRep) },
    ],
  },
  poacher: {
    title: 'A better offer',
    text: (c) => `A big host offers ${firstOf(c)} a cheaper home for ${mmoOf(c)}. Your friend asks, a little awkwardly, whether you can match it.`,
    options: [
      { label: 'Match their price', summary: (c) => `${mmoOf(c)} pays ${pctOf(C.poacher.pay)} less, for good · ${repText(C.poacher.rep)}` },
      { label: 'Let it go', summary: (c) => `${mmoOf(c)} moves out · a goodbye cheque of ${formatMoney(c.cheque)}` },
    ],
  },
  oldTower: {
    title: 'The first tower',
    text: (c) => `The tower from the basement still runs in a cupboard at HQ, hosting nothing. The fan rattles. It was the first machine ${mmoOf(c)} ever ran on.`,
    options: [
      { label: 'Keep it running, forever', summary: () => `${repText(C.oldTower.keepRep)} · it stays on` },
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
  nightShift: {
    title: 'The night shift',
    text: () => 'The night shift watches the dashboards until morning. Most nights now, nothing happens that the company could not handle on its own.',
    options: [
      { label: 'Retrain them', summary: () => `${cashText(-C.nightShift.retrainCost)} · ${repText(C.nightShift.retrainRep)}` },
      { label: 'Let them go', summary: () => `${cashText(C.nightShift.letGoCash)} · ${repText(C.nightShift.letGoRep)}` },
    ],
  },
  audit: {
    title: 'An audit',
    text: () => 'A bank wants to read your runbooks before it trusts you with its money. All of them.',
    options: [
      { label: 'Open the books', summary: () => `${cashText(-C.audit.cost)} · fintech clients pay ${pctOf(C.audit.fintechPay)} more, for good` },
      { label: 'Decline', summary: () => NOTHING },
    ],
  },
  merger: {
    title: 'A merger',
    text: () => 'A bigger host proposes a merger: their sales team, your servers, one company.',
    options: [
      { label: 'Merge', summary: () => `+${formatMoney(BALANCE.story.mergerCash)} · ${repText(C.merger.rep)}` },
      { label: 'Stay independent', summary: () => repText(C.merger.refuseRep) },
    ],
  },
  openSource: {
    title: 'Publish the runbooks?',
    text: () => 'Engineers ask you to open-source the scripts that run your data centre, so that anyone can run one.',
    options: [
      { label: 'Publish them', summary: () => `${cashText(-C.openSource.cost)} · ${repText(C.openSource.rep)} · script levels cost ${pctOf(C.openSource.scriptPrices)} less, for good` },
      { label: 'Keep them ours', summary: () => NOTHING },
    ],
  },
  sunset: {
    title: 'The last players',
    text: (c) => `${firstOf(c)} is retiring ${mmoOf(c)}. A few hundred players still log in every night.`,
    options: [
      { label: 'Keep it running for them', summary: () => `${cashText(-BALANCE.story.sunsetCost)} · ${repText(C.sunset.keepRep)}` },
      { label: 'Let it go', summary: (c) => `${mmoOf(c)} goes offline for good · ${cashText(BALANCE.story.sunsetCost)} from its hardware` },
    ],
  },
  ipo: {
    title: 'Go public?',
    text: () => 'Bankers want to take the company public. Shareholders would want growth, every quarter, for ever.',
    options: [
      { label: 'Ring the bell', summary: () => `+${formatMoney(BALANCE.story.ipoCash)} · the Course is set to Growth` },
      { label: 'Stay private', summary: () => repText(C.ipo.refuseRep) },
    ],
  },
  museum: {
    title: 'A museum',
    text: () => 'A computing museum asks for the wire shelf from the basement, towers and all, for an exhibit about how the internet got built.',
    options: [
      { label: 'Give it to them', summary: () => repText(C.museum.rep) },
      { label: 'Keep it', summary: () => 'Nothing changes. Some things are yours.' },
    ],
  },
};
