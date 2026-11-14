// What happened, as data (docs/ARCHITECTURE.md §2.5). The sim never writes prose: the app turns an
// event into a feed line, a sound, a flash. The union grows as systems are ported (Phase 3);
// docs/rebuild/codes.md maps each event to the legacy toast it replaces.
export type GameEvent =
  /** The Basement's fuse blew: every server tripped and nothing restarts for a while. */
  | { t: 'power.fuse' }
  /** Draw went over capacity and servers tripped (at most once every few ticks). */
  | { t: 'power.overload' };

export type GameEventType = GameEvent['t'];
