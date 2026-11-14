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
  | { t: 'wear.warning'; count: number };

export type GameEventType = GameEvent['t'];
