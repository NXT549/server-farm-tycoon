// What happened, as data (docs/ARCHITECTURE.md §2.5). The sim never writes prose: the app turns an
// event into a feed line, a sound, a flash. The union grows as systems are ported (Phase 3);
// docs/rebuild/codes.md maps each event to the legacy toast it replaces.
import type { AchievementId, Course, EraId, FinanceId, Genre, HolidayId, InfraId, LocationId, TechId } from '../../content/index';
import type { Award } from './world';
import type { BuildEvent } from '../commands/build';
import type { ServersEvent } from '../commands/servers';
import type { CablesEvent } from '../commands/cables';
import type { ContractsEvent } from '../commands/contracts';
import type { StudioEvent } from '../commands/studio';
import type { ProgressionEvent } from '../commands/progression';
import type { SitesEvent } from '../commands/sites';
import type { CompanyEvent } from '../commands/company';
import type { ResearchEvent } from '../commands/research';
import type { InfraEvent } from '../commands/infra';

export type GameEvent =
  // What commands report: each group's events, in its file under core/commands/.
  | BuildEvent
  | ServersEvent
  | CablesEvent
  | ContractsEvent
  | StudioEvent
  | ProgressionEvent
  | SitesEvent
  | CompanyEvent
  | ResearchEvent
  | InfraEvent
  // What the tick reports.
  /** The Basement's fuse blew: every server tripped and nothing restarts for a while. */
  | { t: 'power.fuse' }
  /** Draw went over capacity and servers tripped (at most once every few ticks). */
  | { t: 'power.overload' }
  /** A rack tile is above critical: its servers may fail (at most once every few ticks). */
  | { t: 'heat.critical'; rack: number; x: number; y: number }
  /** A server failed, from heat (above critical) or from wear. */
  | { t: 'server.failed'; rack: number; cause: 'heat' | 'wear'; x: number; y: number }
  /** A server's wear crossed the point where it can fail. */
  | { t: 'server.worn'; rack: number }
  /** Servers became worn this tick (at most once every few ticks). */
  | { t: 'wear.warning'; count: number }
  /** A share of this tick's income, per earning rack (the floating "+$"). */
  | { t: 'income'; rack: number; amount: number }
  /** A contract's satisfaction fell to the unhappy line. */
  | { t: 'contract.unhappy'; contract: number; client: string }
  /** Satisfaction hit zero: the client left, with a penalty and a reputation loss. */
  | { t: 'contract.cancelled'; contract: number; client: string; penalty: number; rep: number }
  /** A contract ran its full term: a bonus and reputation. */
  | { t: 'contract.completed'; contract: number; client: string; bonus: number; rep: number }
  /** Threat intel: an attack of this (filtered) strength starts in inTicks. */
  | { t: 'ddos.warned'; strength: number; defence: number; inTicks: number }
  | { t: 'ddos.started'; strength: number; defence: number }
  /** repelled: nothing got through (+rep). missed: it leaked but nothing public was running. leaked: worst = largest share knocked out. */
  | { t: 'ddos.ended'; outcome: 'repelled' | 'missed' | 'leaked'; worst: number; rep: number }
  /** A holiday starts in inDays: every game's audience × mult while it runs. */
  | { t: 'holiday.soon'; id: HolidayId; inDays: number; mult: number }
  | { t: 'holiday.started'; id: HolidayId; days: number }
  /** A new genre is trending: quality + bonus at release. */
  | { t: 'trend'; genre: Genre; bonus: number }
  /** A project reached 100%: it can ship (more polish, more quality). */
  | { t: 'project.ready'; project: number; title: string }
  /** mine: you have a game (or one in development) in that genre. studio indexes the rival list. */
  | { t: 'rival.announced'; studio: number; title: string; genre: Genre; quality: number; inDays: number; mine: boolean }
  /** steal: the share of audience your games in that genre lose while it is hot. */
  | { t: 'rival.launched'; studio: number; title: string; genre: Genre; quality: number; mine: boolean; steal: number; days: number }
  /** The year's Game of the Year, with what it brought (fans, rep and prize are 0 unless won or nominated). */
  | { t: 'award'; award: Award; fans: number; rep: number; prize: number }
  | { t: 'game.released'; game: number; title: string; quality: number; players: number }
  /** The launch fell short of the hype: players expected `expected`, the rating lost `penalty`. */
  | { t: 'game.overhyped'; game: number; title: string; expected: number; penalty: number }
  | { t: 'game.hypeDelivered'; game: number; title: string; fans: number }
  /** title is the DLC's or update's own. */
  | { t: 'dlc.released'; game: number; title: string; sales: number }
  | { t: 'update.released'; game: number; title: string }
  | { t: 'liveEvent.ended'; game: number; title: string; players: number }
  | { t: 'game.viral'; game: number; title: string; mult: number }
  /** The loan is paid off: the bank will lend again. */
  | { t: 'loan.repaid' }
  /** Every tick of the day served, with a contract at some point: reputation (decision R1). */
  | { t: 'uptime.perfect'; rep: number }
  /** A tech was learned from experience. */
  | { t: 'breakthrough'; tech: TechId }
  | { t: 'achievement'; id: AchievementId }
  /** Too long below $0: the company is over; the profile lives on. */
  | { t: 'bankrupt' }
  /** $1M lifetime earnings in this company. first: the profile's first (the win screen); day: 1-based; record: the fastest yet. */
  | { t: 'won'; first: boolean; day: number; record: boolean }
  /** A random event (spec §8). */
  | { t: 'event.heatwave'; mult: number; ticks: number }
  /** absorbed: a UPS took it; otherwise every server tripped. */
  | { t: 'event.flicker'; absorbed: boolean }
  | { t: 'event.spike'; contract: number; client: string; mult: number; ticks: number }
  /**
   * A story beat in the era's voice, with what its words need as it was when it happened: the first
   * player's handle ('' on old saves), the MMO's title (null once it is gone), the first site's
   * location, whether the last Game Awards were won, and the Course.
   */
  | { t: 'moment'; id: string; firstPlayer: string; mmo: string | null; site: LocationId | null; awardWon: boolean; course: Course | null }
  /** A finance study is done (DESIGN §27.8.2; a tech that research completes reports `breakthrough` as ever). */
  | { t: 'research.done'; study: FinanceId }
  /** A project on the globe is built (DESIGN §27.8.4): its reach counts from now on. */
  | { t: 'infra.done'; id: InfraId }
  /** A Founder's Call wants an answer. */
  | { t: 'call.opened'; id: string }
  /** Nobody answered in time: the default stood. era picks who decided (you never answered / the board). */
  | { t: 'call.defaulted'; id: string; choice: 0 | 1; era: EraId };

export type GameEventType = GameEvent['t'];
