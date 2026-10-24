<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §6.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 6. UI layout & visual language

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ $12,340  +$18.4/t   Day 3, 14:00   [⏸][1×][2×][4×]   Rep 14   Up 96%   ⚡ 1,450 / 2,000W │
├──────────┬────────────────────────────────────────────────┬───────────────────────┤
│ BUILD    │                                                │ [Info][Contracts][Stats] │
│ Rack   R │                 canvas (room)                  │                       │
│ Fan    F │                                                │      tab content      │
│ CRAC   C │                                                │                       │
│ PDU    E │                                                │                       │
│ UPS    U │                                                │                       │
│ ──────── │                                                │                       │
│ Expand → │                     [toasts, bottom-centre]    │                       │
└──────────┴────────────────────────────────────────────────┴───────────────────────┘
```

- Fixed-width panels (left ~180px, right ~300px). The canvas fills the rest and resizes with `devicePixelRatio`. Minimum supported viewport: 1280×720.
- **Build menu:** each button shows the name, cost and hotkey. It's greyed out when locked or unaffordable. The tooltip shows the price, or "Unlocks at $15,000 lifetime earnings". The Expand button shows its current cost.
- **Build hotkeys (K1):** R rack, F fan wall, C CRAC, E PDU, U UPS. These avoid the reserved keys: WASD/arrows pan, H heat, P power, Space pause, 1/2/3 speed (1×/2×/4×), Esc cancel, backtick debug.
- Font: system UI stack. Monospace (`ui-monospace`) for numbers so they don't jitter.

### Palette (CSS custom properties, mirrored in `render/canvas.ts`)

| Token | Use | Value |
|---|---|---|
| `--bg` | page | `#0f1419` |
| `--panel` | side panels, top bar | `#161c24` |
| `--floor` / `--floor-grid` | tiles / grid lines | `#1e2630` / `#273140` |
| `--wall` | walls | `#3a4656` |
| `--text` / `--muted` | text | `#e6edf3` / `#8b98a5` |
| `--ok` | online pip, valid ghost, positive income | `#3fb950` |
| `--warn` | 35°C, repairing pip | `#d29922` |
| `--bad` | 45°C, failed pip, invalid ghost, negative income | `#f85149` |
| `--off` | tripped pip; restarting pip = `--off` pulsing toward `--ok` | `#6e7681` |
| `--empty` | empty slot pip | `#0b0f14` |
| `--cool` | heat-map cold end, cooling radius outline | `#388bfd` |

### Entity drawing (flat shapes, 48px tile)
- **Rack:** dark rounded rect with 4 slot pips stacked vertically, coloured by status (spec §5, plus restarting as above).
- **Fan wall:** square with a circle and 3 blade arcs. **CRAC:** larger rounded square with a snowflake. **PDU:** square with a lightning bolt. **UPS:** square with a battery glyph.
- Selecting or hovering a cooling unit shows its radius as a dashed `--cool` outline.
- **Ghost:** the item at 50% alpha, tinted `--ok`/`--bad`.
- **Heat overlay (H):** `--cool` at ≤22°C → transparent at ~28 → `--warn` at 35 → `--bad` at 45+, at 55% alpha. Hover shows the tile's °C.
- **Power overlay (P):** unpowered things at 25% alpha. Powered entities are labelled with their watts.
- **Server failure flash:** the rack tile pulses `--bad` 3 times over about 1s.
- **Floating +$:** at most one per rack every 6 ticks, summing income in between. It drifts up 20px and fades over 1s.

### Right panel tabs
- **Info:** entity name and stats, slot list with status and per-slot actions (Add Basic, Add Pro, Repair, Sell), sell-entity button. Greyed out plus a tooltip when locked or unaffordable.
- **Contracts:** offers (up to 3 cards: client, compute, $/tick, duration, total value, Accept, disabled when slots are full) and an active list (satisfaction bar, ticks remaining, Cancel with confirm). Header: `Active 2 / 3`.
- **Stats:** power bar (red when `overloaded`), compute used/available, hottest tile °C plus coordinates, event log (last 20).

### Screens
Main menu (New Game / Continue if a save exists / Delete save with confirm), old-save prompt, bankruptcy countdown banner while cash < 0 (`Bankrupt in 31h`), game over (days survived, lifetime earnings, contracts completed, Restart), win (same stats plus Keep playing). First-run hint box: 3 steps ticked automatically from `flags.hints`, dismissible.

---

## 7. Input (`input.ts`)

- Mouse to tile: `tile = floor((mouse − canvasOrigin) / (tilePx × zoom) + camera)`.
- Left-click: place in build mode, otherwise select (an empty tile deselects). Shift keeps build mode on after placing. Right-click without dragging, or Esc, cancels build mode. Right-drag pans.
- Wheel zooms around the cursor, clamped to 0.5–2. WASD/arrows pan.
- Camera, selection, build mode and overlays live in `uiState`, not `GameState`. They aren't saved.

---

## 8. Debug panel (`debug.ts`, spec §12)

Only loaded under `if (import.meta.env.DEV)` (dynamic import, so production builds tree-shake it). Backtick toggles it. Every button goes through a pure action or `tick()`:

| Button | Implementation |
|---|---|
| +$10k | `debugAddCash(state)`: cash only, lifetime unchanged |
| Skip 24 ticks | call `tick()` 24 times and feed every event to the UI |
| Trigger Heatwave / Flicker / Spike | `debugTriggerEvent(state, kind)`: same code path as §4.6 |
| Unlock everything | sets `flags.unlockAll` |
| Show temperatures | `uiState.debugTemps`: draws °C on each tile |
| Show RNG seed | displays `state.seed` (and the current tick) |
