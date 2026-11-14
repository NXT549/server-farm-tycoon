// What happened, as data (docs/ARCHITECTURE.md §2.5). The sim never writes prose: the app turns an
// event into a feed line, a sound, a flash. The union grows as systems are ported (Phase 3);
// docs/rebuild/codes.md maps each event to the legacy toast it replaces.
export type GameEvent =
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
  | { t: 'ddos.ended'; outcome: 'repelled' | 'missed' | 'leaked'; worst: number; rep: number };

export type GameEventType = GameEvent['t'];
