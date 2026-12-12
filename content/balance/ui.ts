// Part of BALANCE (content/balance/index.ts). Split from src/balance.ts by tools/rebuild/split-balance.cjs.
// Shell-side tunables (§9, §11, §12)
export const ui = {
  autosaveMs: 30000,
  moneyTextThrottleTicks: 6,
  debugCash: 10000,
  debugPoints: 10,
  debugSkipTicks: 24,
  maxFrameMs: 250,
  panSpeedPx: 600,
  dragThresholdPx: 4,
  // Touch (the mobile layout): a finger moves this far before a tap becomes a pan, and a pinch must change the
  // distance between the fingers by this factor to take a zoom step.
  touchSlopPx: 10,
  pinchStep: 1.3,
  phoneFrameMs: 30, // a phone draws the room once this many milliseconds have passed (about 30 frames a second)
  zoomPerWheelUnit: 0.0015,
  wheelLinePx: 40, // line-mode wheel deltas (Firefox) → pixels
  zoomKeyStep: 1.25, // each + or − key press zooms by this factor (QOL)
  toastMs: 6000, // v2.0: feed notes (DESIGN §25.9) stay a little longer than the old toasts
  maxToasts: 4,
  momentMs: 14000, // v2.0 moment cards (DESIGN §25.7)
  flashMs: 1000,
  doublePressMs: 350, // a second press here on a different button is ignored
  doublePressPx: 8,
  tierGlowMs: 2000, // tier chip and Progress tab glow after a tier-up (DESIGN §13.8)
  historyTicks: 72, // Stats charts: the last 3 in-game days (DESIGN §16.2)
  // v0.5 rebirth animations (DESIGN §17.3, RA1); reduced motion plays them at reducedMotion speed.
  saleCinematicMs: 4600,
  foundCinematicMs: 3200,
  treeRevealMs: 1700,
  perkBurstMs: 900,
  reducedMotion: 0.25,
  // v3 "98" (V21, DESIGN §27), kept in app/view/tuning.ts until Decision 1 (M93) let BALANCE leave src/balance.ts.
  logLines: 300, // the Log keeps this many lines; the oldest go first (§27.4)
  // The room's zoom steps (§27.6, RB-L10): a tile of 16, 32, 48, 64, 80 or 96 px, so each pixel of the art is a
  // whole number of screen pixels and never smears. 1 is room.tilePx.
  zoomSteps: [1 / 3, 2 / 3, 1, 4 / 3, 5 / 3, 2],
  wheelStepPx: 100, // wheel travel per zoom step: one notch of most mouse wheels (touchpads add up small deltas)
  // The living Log (M97, DESIGN §27.8.5): someone may speak every chatterEvery hours, one time in chatterOdds, so it
  // stays a murmur; your friend's MMO below lagServed of its need is lagging, and its players praise it from
  // praiseFrom satisfaction up (V22); a client is happy from happyFrom satisfaction and unhappy below unhappyBelow;
  // your friend speaks one time in firstOdds.
  chatterEvery: 8,
  chatterOdds: 2,
  lagServed: 0.9,
  praiseFrom: 75,
  happyFrom: 90,
  unhappyBelow: 50,
  firstOdds: 6,
} as const;
