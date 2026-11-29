// English wording for everything the core reports (rebuild step 7.2, docs/ARCHITECTURE.md §2.4, §2.5).
// The core never writes prose: a refusal is a `Reason` (a code and its numbers) and a happening is a
// `GameEvent`; these two functions turn them into the legacy sentences, verbatim (docs/rebuild/strings.md,
// docs/rebuild/codes.md). Both switches are exhaustive: adding a code or an event type without wording
// fails the typecheck. Numbers are rounded as the legacy toasts rounded them.
import { BALANCE, NAMES, type CampaignId, type EraId, type Genre, type HolidayId, type InfraId, type ServerKind, type StudyId, type TechId } from '../../content/index';
import type { Command, GameEvent, Reason } from '../../core/index';
import { ACHIEVEMENT_TEXT } from './achievements';
import { arrivalText, eraLabel, eraName, GOAL_LABEL, lockText, techHint, type GoalKind } from './era';
import { formatMoney, formatPlain, stars } from './format';
import {
  BUILD_DEFS, CAMPAIGN_LABEL, EVENT_NAME, GENRE_LABEL, HOLIDAY_LABEL, PERK_LABEL,
  SERVER_LABEL, SIZE_LABEL, TECH_LABEL, FINANCE_TEXT, INFRA_TEXT, reviewQuote, studyLabel,
} from './labels';
import { CALL_TEXT, MOMENT_TEXT, type MomentContext } from './story';
import type { IconId } from '../icons/index';

const PERCENT = 100;
const asEra = (n: unknown): EraId => n as EraId;
const num = (n: unknown): number => n as number;
const str = (n: unknown): string => n as string;
const needText = (r: Reason): string => `Not enough cash (${formatMoney(num(r.need))} needed)`;
const lowerLabel = (s: string): string => s.toLowerCase();
/** A hot rival's bite, as a whole percent, in the legacy's order of operations (100 × steal × quality/100): from the
 * event's own product a share that lands on .5 rounds the other way (bot-location-desert-s1, a 4★ Shooter: 23, not 22). */
const SCORE_MAX = 100;
const rivalHitPct = (quality: number): number => Math.round(PERCENT * BALANCE.studio.rivals.steal * (quality / SCORE_MAX));

/**
 * Why a command was refused, in words. `cmd` is the command type that was refused, for the few codes two
 * commands share with different wording (a worn-out site and a worn-out rack both have "nothing to service").
 */
export function reasonText(r: Reason, cmd?: Command['t']): string {
  switch (r.code) {
    case 'companyBankrupt':
      return 'Game over';
    case 'companySold':
      return 'The company has been sold';

    // ---- build ----
    case 'locked':
      return `${BUILD_DEFS[str(r.item) as keyof typeof BUILD_DEFS].label}: ${lockText(r.era === null ? null : asEra(r.era), (r.tech as TechId | null) ?? null)}`;
    case 'outOfRoom':
      return "Can't build there";
    case 'occupied':
      return 'Tile is occupied';
    case 'noCash':
      return needText(r);
    case 'nothingToSell':
      return 'Nothing to sell';
    case 'roomNeedsEra':
      return `Reach ${eraLabel(asEra(r.era))} to expand further`;
    case 'roomAtMax':
      return 'The room is already at its maximum size';

    // ---- servers ----
    case 'noRack':
      return 'Select a rack first';
    case 'serverEraLocked':
      return `${SERVER_LABEL[str(r.kind) as ServerKind]}: Reach ${eraLabel(asEra(r.era))}`;
    case 'serverNotLearned':
      return `${SERVER_LABEL[str(r.kind) as ServerKind]}: Not learned yet · ${techHint(str(r.tech) as TechId)}`;
    case 'wrongHolder':
      return r.holder === 'shelf' ? `A ${SERVER_LABEL[str(r.kind) as ServerKind]} goes on a Wire Shelf` : `A ${SERVER_LABEL[str(r.kind) as ServerKind]} goes in a Server Rack`;
    case 'holderFull':
      return `This ${lowerLabel(BUILD_DEFS[str(r.holder) as keyof typeof BUILD_DEFS].label)} is full`;
    case 'slotTaken':
      return 'That slot is taken';
    case 'slotEmpty':
      return 'That slot is empty';
    case 'rackMaxSize':
      return 'This rack is at its largest size';
    case 'rackSizeLocked':
      return `Reach ${eraLabel(asEra(r.era))} for ${num(r.slots)}-slot racks`;
    case 'partsRackOnly':
      return 'Parts fit rack servers only';
    case 'sameBuild':
      return 'The rack already has that build';
    case 'partLocked':
      return `Reach ${eraLabel(asEra(r.era))} first`;
    case 'notFailed':
      return 'Only failed servers can be repaired';
    case 'noFailed':
      return 'No failed servers';
    case 'nothingToService':
      return cmd === 'site.service' ? 'Nothing to service' : 'Nothing to service: no worn servers';
    case 'noWornRacks':
      return 'No worn racks';

    // ---- cables ----
    case 'cablesLocked':
      return `Network cables come with the ${eraName(asEra(r.era))}`;
    case 'notNode':
      return 'Cables connect racks and Network Switches';
    case 'sameNode':
      return 'Pick a second rack or switch';
    case 'alreadyLinked':
      return 'Already linked';
    case 'tooFar':
      return `Too far: cables reach ${num(r.max)} tiles`;
    case 'noPort':
      return `No free port (${num(r.ports)} max${r.kind === 'rack' ? ': use a Network Switch' : ''})`;
    case 'noCable':
      return 'No such cable';
    case 'sameTask':
      return 'The cluster already does that';
    case 'noProject':
      return 'No such project';
    case 'noGame':
      return 'No such game';
    case 'taskTaken':
      return `Cluster #${num(r.cluster)} is already on it: link this rack to it with a cable (K)`;

    // ---- contracts ----
    case 'offerExpired':
      return 'That offer has expired';
    case 'offerNeedsUps':
      return 'Fintech clients need a UPS in your room';
    case 'contractSlotsFull':
      return `No free contract slots (${num(r.used)} / ${num(r.slots)})`;
    case 'noSuchContract':
      return 'No such contract';

    // ---- studio ----
    case 'unknownGame':
      return 'Unknown game';
    case 'genreLocked':
      return `${GENRE_LABEL[str(r.genre) as Genre]} games open at ${eraLabel(asEra(r.era))}`;
    case 'sizeLocked':
      return `${SIZE_LABEL[str(r.size) as keyof typeof SIZE_LABEL]} games open at ${eraLabel(asEra(r.era))}`;
    case 'projectsFull':
      return `The studio can run ${num(r.max)} projects at once`;
    case 'oneGameAtATime':
      return `One game at a time until the ${eraName(asEra(r.era))}: keep your MMO alive`;
    case 'noSequelSource':
      return 'No such game to follow up';
    case 'unknownCampaign':
      return 'Unknown campaign';
    case 'notMarketable':
      return 'Only new games can be marketed';
    case 'campaignLocked':
      return `${CAMPAIGN_LABEL[str(r.campaign) as CampaignId]} opens at ${eraLabel(asEra(r.era))}`;
    case 'campaignRan':
      return `Already ran a ${lowerLabel(CAMPAIGN_LABEL[str(r.campaign) as CampaignId])} for it`;
    case 'notReady':
      return `Not ready: at least ${num(r.percent)}% done`;
    case 'gameGone':
      return 'Its game is no longer live';
    case 'contentInWorks':
      return `${r.kind === 'dlc' ? 'A DLC' : 'An update'} for it is already in the works`;
    case 'eventsLocked':
      return `Live events open at ${eraLabel(asEra(r.era))}`;
    case 'eventRunning':
      return 'An event is already running';
    case 'eventCooldown':
      return `The next event can start in ${num(r.days)}d`;

    // ---- progression ----
    case 'upgradeEraLocked':
      return `Reach ${eraLabel(asEra(r.era))} first`;
    case 'upgradeTechLocked':
      return `Learn ${TECH_LABEL[str(r.tech) as TechId]} first`;
    case 'upgradeMaxed':
    case 'perkMaxed':
      return 'Already at max level';
    case 'lastEra':
      return 'Already in the last era';
    case 'noCompanyRunning':
      return 'No company running';
    case 'goalShort':
      return `${GOAL_LABEL[str(r.goal) as GoalKind]}: ${formatPlain(num(r.have))} / ${formatPlain(num(r.need))}`;
    case 'pickSite':
      return 'Pick where to open your second site (the Network program)';
    case 'loanActive':
      return 'Repay your current loan first';
    case 'noLoanOffer':
      return 'No loan available';
    case 'noLoan':
      return 'No loan to repay';

    // ---- sites ----
    case 'sitesLocked':
      return `Remote sites open in the ${eraName(asEra(r.era))}`;
    case 'hqThere':
      return 'Your HQ is already there';
    case 'siteThere':
      return 'You already have a site there';
    case 'noSuchSite':
      return 'No such site';
    case 'noSuchGame':
      return 'No such game';
    case 'noSuchAutopilot':
      return 'No such autopilot';
    case 'autopilotNotLearned':
      return `${TECH_LABEL[str(r.tech) as TechId]} isn't learned yet`;
    case 'autopilotsStayOn':
      return 'The company runs itself now: autopilots stay on';
    case 'noSuchCourse':
      return 'No such course';
    case 'courseLocked':
      return `The Course comes with ${eraName(asEra(r.era))}`;
    case 'alreadyCourse':
      return 'Already the course';
    case 'courseTurning':
      return `The company is still turning: ${num(r.wait)}h`;
    case 'noCall':
      return 'No decision is waiting';
    case 'noSuchAnswer':
      return 'No such answer';

    // ---- projects on the globe (M96) ----
    case 'noSuchProject':
      return 'No such project';
    case 'projectLocked':
      return `This project opens in ${eraLabel(asEra(r.era))}`;
    case 'projectBuilt':
      return 'Built already';
    case 'projectBusy':
      return `${INFRA_TEXT[str(r.id) as InfraId].label} is being built: ${Math.ceil(Number(r.left) / BALANCE.time.ticksPerDay)} days to go`;

    // ---- research (M94) ----
    case 'staffLocked':
      return `You can hire from ${eraLabel(asEra(r.era))}`;
    case 'noSuchCandidate':
      return 'That candidate has gone';
    case 'staffFull':
      return `Your team is full: ${num(r.cap)} in this era`;
    case 'noSuchStaff':
      return 'No such researcher';
    case 'noSuchQueue':
      return 'No such queue';
    case 'alreadyOnQueue':
      return 'Already on that queue';
    case 'notInQueue':
      return `${studyLabel(str(r.item) as StudyId)} belongs to another queue`;
    case 'alreadyStudied':
      return `${studyLabel(str(r.item) as StudyId)} is learned already`;
    case 'repeatedItem':
      return `${studyLabel(str(r.item) as StudyId)} is listed twice`;
    case 'boostRunning':
      return `The all-nighter is on: ${num(r.left)}h left`;
    case 'boostResting':
      return `The team needs sleep: ${num(r.wait)}h until the next all-nighter`;

    // ---- company ----
    case 'alreadySold':
      return 'Already sold';
    case 'sellNeedsEra':
      return `Reach ${eraLabel(asEra(r.era))} to sell the company`;
    case 'sellFirst':
      return 'Sell the company first';
    case 'unknownLocation':
      return 'Unknown location';
    case 'perksBetweenCompanies':
      return 'Skills are bought between companies';
    case 'perkNeedsParent':
      return `Needs ${PERK_LABEL[str(r.parent) as keyof typeof PERK_LABEL]} first`;
    case 'noFounderPoints':
      return `Not enough Founder Points (◆ ${num(r.need)} needed)`;
    case 'noTutorialStep':
      return 'No such tutorial step';
    case 'debugNotRunning':
      return 'Not in a running company';
  }
}

/** How a line is shown: the feed's colour or a story card. */
export type EventLevel = 'info' | 'warn' | 'bad';

/** A line for the Log: its level, its words and, for some, the pixel icon that leads it; a story moment is a card. */
export type EventLine = { level: EventLevel; text: string; icon?: IconId } | { level: 'card'; title: string; text: string };

const grouped = (n: number): string => Math.round(n).toLocaleString('en-US');
const holidayName = (id: HolidayId): string => HOLIDAY_LABEL[id];
const lowerFirst = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/**
 * What the player is told about an event, or null when it is only shown (a flash, a floating "+$", a
 * screen). `ctx.rival` names rival studios by index; the first-player and MMO facts a moment quotes come
 * with the event itself.
 */
export function eventText(e: GameEvent): EventLine | null {
  switch (e.t) {
    // ---- what commands report ----
    case 'place.overloaded':
      return { level: 'warn', text: 'Power draw is now over capacity: servers will trip' };
    case 'server.waitingPower':
      return { level: 'warn', text: 'Not enough power: the server is waiting for capacity (add a PDU)' };
    case 'rack.waitingPower':
      return { level: 'warn', text: `${e.count} server${e.count > 1 ? 's are' : ' is'} waiting for power (add a PDU)` };
    case 'rack.refitOverload':
      return { level: 'warn', text: 'The new parts push power draw over capacity: servers will trip' };
    case 'repairAll.partial':
      return { level: 'warn', text: `Repaired ${e.repaired} of ${e.failed}: not enough cash for the rest` };
    case 'rack.tuned':
      return { level: 'info', icon: 'drive', text: `${e.racks === 1 ? 'Tuned up' : `${e.racks} racks tuned up`}: +${Math.round(e.bonus * PERCENT)}% compute for ${e.ticks}h` };
    case 'serviceAll.partial':
      return { level: 'warn', text: `Serviced ${e.serviced} of ${e.racks} racks: not enough cash for the rest` };
    case 'liveEvent.started': {
      const name = e.holiday ? `${EVENT_NAME[e.genre]} (${HOLIDAY_LABEL[e.holiday]} edition)` : EVENT_NAME[e.genre];
      return { level: 'info', icon: 'party', text: `${name} starts in ${e.title}: ×${e.mult} players for ${e.days} days. Make room on its cluster` };
    }
    case 'era':
      return { level: 'info', text: arrivalText(e.era) };

    // ---- what the tick reports ----
    case 'power.fuse':
      return { level: 'bad', icon: 'boom', text: 'The fuse blew! Everything is off. Fewer machines, or a bigger feed: the house circuit only takes so much' };
    case 'power.overload':
      return { level: 'bad', text: 'Power overload: servers tripped' };
    case 'heat.critical':
      return { level: 'bad', text: 'A rack is overheating: servers may fail. Add cooling (F).' };
    case 'server.failed':
      return e.cause === 'heat'
        ? { level: 'bad', text: `A server overheated and failed at (${e.x}, ${e.y})` }
        : { level: 'bad', text: `A worn-out server failed at (${e.x}, ${e.y}). Service racks before they wear out.` };
    case 'server.worn':
    case 'income':
      return null;
    case 'wear.warning':
      return { level: 'warn', text: `${e.count === 1 ? 'A server is' : `${e.count} servers are`} worn and may fail. Select the rack and Service it.` };
    case 'contract.unhappy':
      return { level: 'warn', text: `${e.client} is unhappy: their contract isn't being fully served` };
    case 'contract.cancelled':
      return { level: 'bad', text: `${e.client} cancelled: −${formatMoney(e.penalty)}, −${e.rep} rep` };
    case 'contract.completed':
      return { level: 'info', text: `${e.client} contract complete: +${formatMoney(e.bonus)} bonus, +${e.rep} rep` };
    case 'ddos.warned':
      return { level: e.defence >= e.strength ? 'info' : 'warn', text: `Threat intel: a DDoS attack of ${e.strength} hits in ${e.inTicks}h. Your defence: ${e.defence}${e.defence >= e.strength ? '' : ' (add Firewalls)'}` };
    case 'ddos.started':
      return e.defence >= e.strength
        ? { level: 'info', text: `DDoS attack (${e.strength}) underway: your defence (${e.defence}) is holding` }
        : { level: 'bad', text: `DDoS attack! ${e.strength} against your defence of ${e.defence}: public services are slowing down` };
    case 'ddos.ended':
      if (e.outcome === 'repelled') return { level: 'info', text: `DDoS attack repelled: +${e.rep} rep` };
      if (e.outcome === 'missed') return { level: 'info', text: 'DDoS attack over. You had no public services running, so it hit nothing' };
      return { level: 'warn', text: `DDoS attack over. At its worst it knocked out ${Math.round(e.worst * PERCENT)}% of your public compute` };
    case 'holiday.soon':
      return { level: 'warn', text: `${holidayName(e.id)} in ${e.inDays} days: ×${e.mult} players on every game. Make room on your clusters` };
    case 'holiday.started':
      return { level: 'info', text: `${holidayName(e.id)} begin: players flood in for ${e.days} days` };
    case 'trend':
      return { level: 'info', icon: 'trendUp', text: `Trending now: ${GENRE_LABEL[e.genre]} games (quality +${e.bonus} at release)` };
    case 'project.ready':
      return { level: 'info', icon: 'gamepad', text: `${e.title} is ready to release (keep polishing for more quality)` };
    case 'rival.announced':
      return {
        level: e.mine ? 'warn' : 'info',
        icon: 'news', text: `${NAMES.RIVAL_STUDIOS[e.studio] ?? 'A rival studio'} announce ${e.title} (${GENRE_LABEL[e.genre]}, ${stars(e.quality)}): out in ${e.inDays} days${e.mine ? `. It will pull players from your ${GENRE_LABEL[e.genre]} games` : ''}`,
      };
    case 'rival.launched':
      return {
        level: e.mine ? 'warn' : 'info',
        icon: 'news', text: `${e.title} by ${NAMES.RIVAL_STUDIOS[e.studio] ?? 'a rival studio'} is out (${stars(e.quality)})${e.mine ? `: your ${GENRE_LABEL[e.genre]} games lose ${rivalHitPct(e.quality)}% of their audience for ${e.days} days` : ''}`,
      };
    case 'award': {
      const a = e.award;
      const title = a.title ?? '';
      const rival = a.rivalTitle !== undefined ? `${a.rivalTitle} by ${NAMES.RIVAL_STUDIOS[a.rivalStudio ?? 0] ?? 'a rival studio'}` : '';
      if (a.result === 'won') return { level: 'info', icon: 'trophy', text: `Game of the Year ${a.year}: ${title}! +${grouped(e.fans)} fans, +${e.rep} reputation and a ${formatMoney(e.prize)} prize` };
      if (a.result === 'nominated') return { level: 'info', icon: 'medal', text: `${title} was nominated for Game of the Year ${a.year} (${rival} won): +${grouped(e.fans)} fans` };
      if (a.result === 'lost') return { level: 'info', icon: 'trophy', text: `Game of the Year ${a.year} goes to ${rival}. Your best, ${title}, wasn't nominated` };
      return { level: 'info', icon: 'trophy', text: `Game of the Year ${a.year} goes to ${rival || 'a rival'}. You released no new game this year` };
    }
    case 'game.released':
      return { level: 'info', icon: 'rocket', text: `${e.title} is out! Quality ${e.quality} (${stars(e.quality)}), ${grouped(e.players)} players on day one. ${reviewQuote(e.quality, e.game)}` };
    case 'game.overhyped':
      return { level: 'warn', icon: 'trendDown', text: `Reviews call ${e.title} overhyped: players expected ${Math.round(e.expected)}, rating −${Math.round(e.penalty)}` };
    case 'game.hypeDelivered':
      return { level: 'info', icon: 'megaphone', text: `${e.title} lived up to the hype: +${grouped(e.fans)} fans` };
    case 'dlc.released':
      return { level: 'info', icon: 'gift', text: `${e.title} is out: ${formatMoney(e.sales)} in DLC sales, and players are coming back` };
    case 'update.released':
      return { level: 'info', icon: 'wrench', text: `${e.title} is out: reviews pick up` };
    case 'liveEvent.ended':
      return { level: 'info', icon: 'party', text: `${e.title}'s event is over: ${grouped(e.players)} players stay on` };
    case 'game.viral':
      return { level: 'info', icon: 'fire', text: `${e.title} is going viral! Expect ×${e.mult} players for a while: make room on its cluster` };
    case 'loan.repaid':
      return { level: 'info', text: 'Loan repaid: the bank is happy to lend again' };
    case 'uptime.perfect':
      return { level: 'info', text: `Perfect uptime today: +${e.rep} rep` };
    case 'breakthrough':
      return { level: 'info', icon: 'idea', text: `Breakthrough: ${TECH_LABEL[e.tech]}` };
    case 'infra.started':
      return { level: 'info', icon: 'crane', text: `${INFRA_TEXT[e.id].label}: work has started, ${e.days} days to build` };
    case 'infra.done':
      return { level: 'info', icon: 'globe', text: `${INFRA_TEXT[e.id].label} is built. ${INFRA_TEXT[e.id].effect}` };
    case 'research.done':
      return { level: 'info', icon: 'flask', text: `Research done: ${FINANCE_TEXT[e.study].label}. ${FINANCE_TEXT[e.study].effect}` };
    case 'research.boosted':
      return { level: 'info', icon: 'flask', text: `All-nighter! Research runs at double speed for ${e.ticks}h` };
    case 'staff.hired':
      return { level: 'info', icon: 'people', text: `${e.name} joins the research team (skill ${e.skill}, ${formatMoney(e.salary, 2)}/h)` };
    case 'staff.left':
      return { level: 'info', text: `${e.name} has left the research team` };
    case 'achievement': {
      const a = ACHIEVEMENT_TEXT[e.id];
      return { level: 'info', icon: 'trophy', text: `Achievement: ${a.name} (${lowerFirst(a.goal)})` };
    }
    case 'bankrupt':
      return null;
    case 'won':
      return e.first ? null : { level: 'info', text: `Another ${formatMoney(BALANCE.economy.winLifetime)} company, on Day ${e.day}${e.record ? ' (a new record)' : ''}` };
    case 'event.heatwave':
      return { level: 'warn', text: `Heatwave! Server heat ×${e.mult} for ${e.ticks}h` };
    case 'event.flicker':
      return e.absorbed ? { level: 'info', text: 'UPS absorbed a power flicker' } : { level: 'bad', text: 'Power flicker! All servers tripped (a UPS prevents this)' };
    case 'event.spike':
      return { level: 'warn', text: `Traffic spike: ${e.client} needs ×${e.mult} compute for ${e.ticks}h` };
    case 'moment': {
      const m = MOMENT_TEXT[e.id];
      if (!m) return null;
      const ctx: MomentContext = { firstPlayer: e.firstPlayer, mmo: e.mmo, site: e.site, awardWon: e.awardWon, course: e.course };
      return { level: 'card', title: m.title, text: m.text(ctx) };
    }
    case 'call.opened': {
      const c = CALL_TEXT[e.id];
      return c ? { level: 'info', icon: 'scroll', text: `A decision for you: ${c.title}` } : null;
    }
    case 'call.defaulted': {
      const c = CALL_TEXT[e.id];
      if (!c) return null;
      return { level: 'info', icon: 'scroll', text: `${e.era <= 2 ? 'You never answered' : 'The board decided for you'}: ${c.title.toLowerCase()}. ${c.options[e.choice].label}.` };
    }
  }
}
