// UI numbers added by the Windows 98 redesign (V21) that have no legacy counterpart. They belong in
// BALANCE.ui (content/balance/ui.ts), but until Decision 1 (M93) BALANCE is held deep-equal to src/balance.ts
// by the content parity test, so a new key there would fail it. They move into BALANCE.ui at M93.

/** Lines the Log keeps (the oldest go first). */
export const LOG_LINES = 300;
