// UI numbers added by the Windows 98 redesign (V21) that have no legacy counterpart. They belong in
// BALANCE.ui (content/balance/ui.ts), but until Decision 1 (M93) BALANCE is held deep-equal to src/balance.ts
// by the content parity test, so a new key there would fail it. They move into BALANCE.ui at M93.

/** Lines the Log keeps (the oldest go first). */
export const LOG_LINES = 300;

/**
 * The room's zoom steps (DESIGN §27.6, decision RB-L10): a tile is 16, 32, 48, 64, 80 or 96 px, so each logical
 * pixel of the art is a whole number of screen pixels and never smears. 1 is BALANCE.room.tilePx (48 px).
 */
export const ZOOM_STEPS: readonly number[] = [1 / 3, 2 / 3, 1, 4 / 3, 5 / 3, 2];
/** Wheel travel per zoom step, in pixels (one notch of most mouse wheels; touchpads add up small deltas). */
export const WHEEL_STEP_PX = 100;
