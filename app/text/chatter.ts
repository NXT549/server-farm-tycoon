// The living Log's words (M97, DESIGN §27.8.5): what players of your friend's MMO, clients, staff, sites and your
// running scripts (V22, DESIGN §28.6) say. Text
// only: which line, when and about whom is app/view/chatter.ts, from the state and a seeded hash, which fills in
// `{game}`, `{item}` and `{weather}` (a site speaks under its own name). Early eras talk like a basement, later
// ones like a company.
import type { LocationId } from '../../content/index';

export type ChatterKind = 'lag' | 'praise' | 'chat' | 'happy' | 'unhappy' | 'staff' | 'allnighter' | 'weather' | 'first' | 'script';

/** Each kind's lines: the first list until the Data Hall, the second from it on. */
export const CHATTER: Record<ChatterKind, readonly [readonly string[], readonly string[]]> = {
  lag: [
    ['is {game} down again? my ping is in the thousands', 'lag in {game} tonight, rubber-banding everywhere', 'cant even log in to {game}, queue says 40 min'],
    ['{game} servers are struggling: queues at peak time', 'Frame drops and timeouts in {game} this evening', 'Anyone else stuck on the {game} loading screen?'],
  ],
  praise: [
    ['{game} is the best thing i played all year', 'stayed up till 4 playing {game} again', 'my whole guild moved to {game}'],
    ['{game} keeps getting better with every patch', 'Ten hours into {game} and still finding new things', '{game} is why I renewed my subscription'],
  ],
  chat: [
    ['anyone up for a run in {game} tonight?', 'just hit level 30 in {game}', 'lf group in {game}, need a healer', 'who else is on {game} right now?'],
    ['Weekly {game} tournament starts at eight', 'Patch notes for {game} are up', 'Streaming {game} tonight, come say hi', 'Our {game} clan is recruiting'],
  ],
  happy: [
    ['thanks, everything ran smooth this week', 'your boxes kept up, we are happy', 'zero downtime, nice work'],
    ['Uptime has been excellent this quarter. Renewal looks likely', 'Our team noticed the speed. Keep it up', 'Monthly report: no incidents. Good.'],
  ],
  unhappy: [
    ['our stuff keeps timing out, what is going on?', 'we are paying for compute we do not get', 'is anyone even looking at our jobs?'],
    ['We are missing our compute targets. Please advise', 'Third escalation this week. Our board is asking questions', 'If this continues we will review the contract'],
  ],
  staff: [
    ['nearly there with {item}, I can feel it', 'drew {item} on the whiteboard again, it might work', 'coffee number six, {item} is coming along'],
    ['Progress report on {item}: on schedule', 'The {item} prototype passed its first test', 'Peer review on {item} went well'],
  ],
  allnighter: [
    ['pizza ordered, nobody goes home tonight', 'the all-nighter is ON, someone find the good coffee', 'who turned the lights off? we are still here'],
    ['All hands tonight: the lab stays open', 'Night shift running hot, research at double speed', 'Catering has been told: it is a late one'],
  ],
  weather: [
    ['{weather} here, all systems green', 'checking in: {weather}', '{weather} again, the racks do not mind'],
    ['Site report: {weather}, nominal', 'Operations: {weather}, no incidents', '{weather} outside; cooling holding'],
  ],
  script: [
    ['nothing to do this run. back to sleep', 'checked everything twice. all green', 'no tickets tonight. suspicious', 'still here. still bash'],
    ['Run complete: nothing needed doing', 'Health check passed everywhere', 'Queue empty. Standing by', 'All green. See you next run'],
  ],
  first: [
    ['still here, still playing. {game} forever', 'remember when it was just us on {game}?', 'my first character is still logged in on {game}'],
    ['Still on {game}, since the first day', 'Told my kids about the day {game} launched', 'Been playing {game} longer than your company has had a lobby'],
  ],
};

/** A site's weather, by its climate. */
export const WEATHER: Record<LocationId, readonly string[]> = {
  hometown: ['light rain', 'a mild afternoon', 'grey skies', 'a warm evening'],
  nordic: ['snow on the roof', 'the northern lights out', 'minus twelve outside', 'a long dark night'],
  desert: ['a sandstorm on the horizon', 'forty degrees in the shade', 'a cool clear night', 'dust on every filter'],
  metro: ['fog over the river', 'gridlock outside', 'a heatwave in the streets', 'sirens all night'],
};

/** Handles players post under (the first player has one of their own). */
export const HANDLES = ['quietfox', 'lagmaster9', 'Juno_Plays', 'mothwing', 'bitbard', 'ravenwing_88', 'snaxx', 'DrPixel', 'kettle_k', 'orbitalfern', 'pebble', 'Zed_Runs'] as const;
