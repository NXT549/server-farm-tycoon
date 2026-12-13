// What happened, as data (docs/ARCHITECTURE.md §2.5). The sim never writes prose: the app turns an
// event into a feed line, a sound, a flash. The union grows as systems are ported (Phase 3);
// docs/rebuild/codes.md maps each event to the legacy toast it replaces.
import type { AchievementId, Course, EraId, FinanceId, HolidayId, InfraId, LocationId, ScriptId, TechId } from '../../content/index';
import type { BuildEvent } from '../commands/build';
import type { ServersEvent } from '../commands/servers';
import type { CablesEvent } from '../commands/cables';
import type { ContractsEvent } from '../commands/contracts';
import type { ProgressionEvent } from '../commands/progression';
import type { SitesEvent } from '../commands/sites';
import type { CompanyEvent } from '../commands/company';
import type { ResearchEvent } from '../commands/research';
import type { InfraEvent } from '../commands/infra';
import type { ScriptsEvent } from '../commands/scripts';

export type GameEvent =
  // What commands report: each group's events, in its file under core/commands/.
  | BuildEvent
  | ServersEvent
  | CablesEvent
  | ContractsEvent
  | ProgressionEvent
  | SitesEvent
  | CompanyEvent
  | ResearchEvent
  | InfraEvent
  | ScriptsEvent
  // What the tick reports.
  /** A script was learned (V22, DESIGN §28.3): level 1, switched off (on in Autonomy). */
  | { t: 'script.learned'; script: ScriptId }
  /**
   * A script ran and did `jobs` jobs: chores, modules added, clients hosted. `at`: the room tiles of the holders its
   * commands worked on, each once, in the order it worked (V23, M112: the room shows the script's icon there). Work
   * on a remote site has no tile.
   */
  | { t: 'script.ran'; script: ScriptId; jobs: number; at: { x: number; y: number }[] }
  /**
   * Lights out: in Autonomy every script is at its last level, and the data centre runs itself (DESIGN §28.3). With
   * the facts the finale quotes, which it tells when the company has already won (decision FI1).
   */
  | { t: 'lights.out'; won: boolean; firstPlayer: string; mmo: string | null; places: number }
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
  /** A client who ended happy offers to renew, bigger (V22, DESIGN §28.2.3): the offer's id on the board. */
  | { t: 'contract.renewal'; offer: number; client: string }
  /** Threat intel: an attack of this (filtered) strength starts in inTicks. */
  | { t: 'ddos.warned'; strength: number; defence: number; inTicks: number }
  | { t: 'ddos.started'; strength: number; defence: number }
  /** repelled: nothing got through (+rep). missed: it leaked but nothing public was running. leaked: worst = largest share knocked out. */
  | { t: 'ddos.ended'; outcome: 'repelled' | 'missed' | 'leaked'; worst: number; rep: number }
  /** A holiday starts in inDays: web and streaming clients need × mult while it runs (V22). */
  | { t: 'holiday.soon'; id: HolidayId; inDays: number; mult: number }
  | { t: 'holiday.started'; id: HolidayId; days: number }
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
   * A story beat in the era's voice, with what its words need as it was when it happened: your friend's handle
   * ('' on old saves), their MMO's title (null once you no longer host it), the first site's location, and the Course.
   */
  | { t: 'moment'; id: string; firstPlayer: string; mmo: string | null; site: LocationId | null; course: Course | null }
  /** A finance study is done (DESIGN §27.8.2; a tech that research completes reports `breakthrough` as ever). */
  | { t: 'research.done'; study: FinanceId }
  /** A project on the globe is built (DESIGN §27.8.4): its reach counts from now on. */
  | { t: 'infra.done'; id: InfraId }
  /** A Founder's Call wants an answer. */
  | { t: 'call.opened'; id: string }
  /** Nobody answered in time: the default stood. era picks who decided (you never answered / the board). */
  | { t: 'call.defaulted'; id: string; choice: 0 | 1; era: EraId };

export type GameEventType = GameEvent['t'];
