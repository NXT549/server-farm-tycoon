// English wording for everything the core reports (rebuild step 7.2, docs/ARCHITECTURE.md §2.4, §2.5).
// The core never writes prose: a refusal is a `Reason` (a code and its numbers) and a happening is a
// `GameEvent`; these two functions turn them into the legacy sentences, verbatim (docs/rebuild/strings.md,
// docs/rebuild/codes.md). Both switches are exhaustive: adding a code or an event type without wording
// fails the typecheck. Numbers are rounded as the legacy toasts rounded them.
import { BALANCE, type ClientType, type EraId, type HolidayId, type InfraId, type ScriptId, type ServerKind, type StudyId, type TechId } from '../../content/index';
import type { Command, GameEvent, Reason } from '../../core/index';
import { ACHIEVEMENT_TEXT } from './achievements';
import { arrivalText, eraLabel, eraName, GOAL_LABEL, lockText, techHint, type GoalKind } from './era';
import { formatMoney, formatPlain, midSentence } from './format';
import { BUILD_DEFS, CLIENT_LABEL, HOLIDAY_LABEL, LOCATION_LABEL, PERK_LABEL, SCRIPT_TEXT, SERVER_LABEL, TECH_LABEL, FINANCE_TEXT, INFRA_TEXT, studyLabel } from './labels';
import { CALL_TEXT, finaleText, MOMENT_TEXT, type MomentContext } from './story';
import type { IconId } from '../icons/index';

const PERCENT = 100;
const asEra = (n: unknown): EraId => n as EraId;
const num = (n: unknown): number => n as number;
const str = (n: unknown): string => n as string;
const needText = (r: Reason): string => `Not enough cash (${formatMoney(num(r.need))} needed)`;
const lowerLabel = (s: string): string => s.toLowerCase();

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
    case 'badCount':
      return 'Buy at least one';
    case 'sameKind':
      return 'Pick a different server to upgrade to';
    case 'nothingToSwap':
      return `No ${SERVER_LABEL[str(r.kind) as ServerKind]} to upgrade here`;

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

    // ---- contracts ----
    case 'offerExpired':
      return 'That offer has expired';
    case 'offerNeedsUps':
      return 'Fintech clients need a UPS in your room';
    case 'contractSlotsFull':
      return `No free contract slots (${num(r.used)} / ${num(r.slots)})`;
    case 'noSuchContract':
      return 'No such contract';
    case 'anchorStays':
      return "Your friend's MMO stays: you can't cancel it";
    case 'noSuchHost':
      return 'Host it on a rack, a shelf or a remote site';
    case 'hostNeedsGpu':
      return `${CLIENT_LABEL[str(r.clientType) as ClientType]} needs a GPU rack in the cluster (no remote site has one)`;
    case 'sameHost':
      return 'It already runs there';
    case 'nothingToHost':
      return 'Every client already has a host, or nothing can run the rest';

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
    case 'noSuchScript':
      return 'No such script';
    case 'scriptNotLearned':
      return `${SCRIPT_TEXT[str(r.script) as ScriptId].name} isn't learned yet`;
    case 'scriptsStayOn':
      return 'The company runs itself now: scripts stay on';
    case 'scriptMaxLevel':
      return `${SCRIPT_TEXT[str(r.script) as ScriptId].name} is at its last level`;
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

const holidayName = (id: HolidayId): string => HOLIDAY_LABEL[id];

/** "a server", "3 servers". */
const count = (n: number, one: string, many = `${one}s`): string => `${n === 1 ? 'a' : n} ${n === 1 ? one : many}`;
/** A Log line names at most this many clients before "and n more". */
const NAMES_SHOWN = 2;

/** "Acme", "Acme and Bolt", "Acme, Bolt and 2 more". */
function namesText(names: readonly string[]): string {
  if (names.length <= NAMES_SHOWN) return names.join(' and ');
  return `${names.slice(0, NAMES_SHOWN).join(', ')} and ${names.length - NAMES_SHOWN} more`;
}

type Placed = Extract<GameEvent, { t: 'client.placed' }>;
const placedIn = (events: readonly GameEvent[]): Placed[] => events.filter((x): x is Placed => x.t === 'client.placed');
const whereText = (p: Placed): string => (p.site ? `to your ${LOCATION_LABEL[p.site]} site` : `to cluster #${p.host}`);

/**
 * What a script did in one run, as its own line in the Log (V22, M106). `chores` are the events its jobs reported
 * (a client placed, a rack tuned): the Log tells them here instead of as lines of their own.
 */
export function scriptRanText(e: Extract<GameEvent, { t: 'script.ran' }>, chores: readonly GameEvent[]): string {
  const n = e.jobs;
  const placed = placedIn(chores);
  const names = namesText(placed.map((p) => p.client));
  switch (e.script) {
    case 'autoRepair':
      return `Repaired ${count(n, 'failed server')}`;
    case 'autoService': {
      const tuned = chores.find((x): x is Extract<GameEvent, { t: 'rack.tuned' }> => x.t === 'rack.tuned');
      return `Gave ${count(n, 'worn rack')} a Quick tune${tuned ? `: +${Math.round(tuned.bonus * PERCENT)}% compute for ${tuned.ticks}h` : ''}`;
    }
    case 'salesDesk':
      return placed.length ? `Took on ${names}` : `Took on ${count(n, 'client')}`;
    case 'accountManager':
      return placed.length ? `Renewed ${names}` : `Renewed ${count(n, 'client')}`;
    case 'scheduler': {
      const one = placed.length === 1 ? placed[0] : undefined;
      if (one) return `Moved ${one.client} ${whereText(one)}`;
      return placed.length ? `Moved ${names}` : `Moved ${count(n, 'client')}`;
    }
    case 'provisioner':
      return `Added ${count(n, 'server')} where a cluster was nearly full`;
    case 'siteOps':
      return placed.length ? `Looked after your sites (${count(n, 'job')}), and moved ${names} out to them` : `Looked after your sites: ${count(n, 'job')}`;
    case 'orchestrator':
      return 'Ran the other scripts';
  }
}

/**
 * What the player is told about an event, or null when it is only shown (a flash, a floating "+$", a screen). The
 * first-player and MMO facts a moment quotes come with the event itself.
 */
export function eventText(e: GameEvent): EventLine | null {
  switch (e.t) {
    // ---- what commands report ----
    case 'place.overloaded':
      return { level: 'warn', text: 'Power draw is now over capacity: servers will trip' };
    case 'server.waitingPower':
      return { level: 'warn', text: 'Not enough power: the server is waiting for capacity (add a PDU)' };
    case 'servers.waitingPower':
      return { level: 'warn', text: `${e.count} server${e.count > 1 ? 's are' : ' is'} waiting for power (add a PDU)` };
    case 'milestone':
      return { level: 'info', icon: 'star', text: `Milestone: ${e.count} ${SERVER_LABEL[e.kind]}s. Every one now runs at ×${formatPlain(e.mult)} compute` };
    case 'rack.refitOverload':
      return { level: 'warn', text: 'The new parts push power draw over capacity: servers will trip' };
    case 'repairAll.partial':
      return { level: 'warn', text: `Repaired ${e.repaired} of ${e.failed}: not enough cash for the rest` };
    case 'rack.tuned':
      return { level: 'info', icon: 'drive', text: `${e.racks === 1 ? 'Tuned up' : `${e.racks} racks tuned up`}: +${Math.round(e.bonus * PERCENT)}% compute for ${e.ticks}h` };
    case 'serviceAll.partial':
      return { level: 'warn', text: `Serviced ${e.serviced} of ${e.racks} racks: not enough cash for the rest` };
    case 'client.placed':
      if (e.host === null) return { level: 'warn', icon: 'briefcase', text: `Nothing can run ${e.client} yet: add servers, then host it in Clients` };
      return { level: 'info', icon: 'briefcase', text: `${e.client} now runs ${e.site ? `at your ${LOCATION_LABEL[e.site]} site` : `on cluster #${e.host}`}` };
    case 'clients.unhosted':
      return { level: 'warn', icon: 'briefcase', text: `${e.count === 1 ? 'A client has' : `${e.count} clients have`} nowhere to run: host ${e.count === 1 ? 'it' : 'them'} in Clients` };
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
    case 'contract.renewal':
      return { level: 'info', icon: 'briefcase', text: `${e.client} would like to renew, bigger: the offer is in Clients` };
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
      return { level: 'warn', text: `${holidayName(e.id)} in ${e.inDays} days: web and streaming clients will need ×${e.mult} compute. Make room on their clusters` };
    case 'holiday.started':
      return { level: 'info', text: `${holidayName(e.id)} begin: traffic floods in for ${e.days} days` };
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
    // ---- scripts (V22, DESIGN §28.3) ----
    case 'script.learned':
      return { level: 'info', icon: 'robot', text: `Script learned: ${SCRIPT_TEXT[e.script].name}. ${SCRIPT_TEXT[e.script].lesson} Switch it on in Automation.` };
    case 'script.levelled':
      return { level: 'info', icon: 'robot', text: `${SCRIPT_TEXT[e.script].name} is now level ${e.level}` };
    case 'script.ran':
      return null; // the Log tells it as the script's own line (app/view/log.ts, scriptRanText)
    case 'lights.out':
      // The finale when the company has already won; otherwise the $1M screen tells it (FI1).
      return { level: 'card', title: 'Lights out', text: e.won ? finaleText(e) : 'Every script runs at its last level. Nobody needs to be in the building any more: the data centre runs itself.' };
    case 'research.boosted':
      return { level: 'info', icon: 'flask', text: `All-nighter! Research runs at double speed for ${e.ticks}h` };
    case 'staff.hired':
      return { level: 'info', icon: 'people', text: `${e.name} joins the research team (skill ${e.skill}, ${formatMoney(e.salary, 2)}/h)` };
    case 'staff.left':
      return { level: 'info', text: `${e.name} has left the research team` };
    case 'achievement': {
      const a = ACHIEVEMENT_TEXT[e.id];
      return { level: 'info', icon: 'trophy', text: `Achievement: ${a.name} (${midSentence(a.goal)})` };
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
      const ctx: MomentContext = { firstPlayer: e.firstPlayer, mmo: e.mmo, site: e.site, course: e.course };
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
