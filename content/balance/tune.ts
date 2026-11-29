// Part of BALANCE (content/balance/index.ts). v3 "98" Tune-up (V21, DESIGN §27.8.3, decision B18): servicing made
// worth watching. A tune-up is a service (the same check, the same price, wear back to 0, a fix per server) that
// also gives the holder a compute bonus for a while: base + score × extra, the score being the share of bad sectors
// the player saved in the Tune-up program (0 when it just runs, or for a Quick tune).
export const tune = {
  /**
   * The compute bonus: base + score × extra, for `ticks` hours. B18: the idle path (a Quick tune, or a sweep with
   * nothing clicked) gets +3%; saving every bad sector +15%, so playing the sweep is what pays (at +5% for the idle
   * path the bot, which Quick tunes, reached Autonomy a little early).
   */
  base: 0.03,
  extra: 0.12,
  ticks: 48,
  // The program (app-side: no sim state, no stream). The sweep lasts this many real seconds whatever the speed.
  sweepMs: 8000,
  /** Blocks in the map per server: one per slice of its wear. */
  blocksPerServer: 8,
  /** Bad sectors that turn up during a sweep, placed by a hash of the holder and the tick. */
  badMin: 3,
  badMax: 6,
  /** A bad sector shows this far ahead of the head (a share of the sweep), so there is time to click it. */
  badLead: 0.15,
} as const;
