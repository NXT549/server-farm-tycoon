🟦 awaiting user OK | pending user), YYYY-MM-DD`

---

## Current status

| | |
|---|---|
| **Milestone** | v0.1 complete (M1–M8); awaiting user playtest |
| **Build** | `npm run build` passing |
| **Tests** | 78 passing |
| **Git** | Repo initialised, local identity set; one commit per milestone |
| **Last updated** | 2026-10-17 |

### Milestone tracker (spec §15)

| # | Milestone | State | Blocked by |
|---|---|---|---|
| 1 | Scaffold & loop | ⬜ not started | |
| 2 | Placement | ⬜ | |
| 3 | Servers & power | ⬜ | |
| 4 | Contracts & economy | ⬜ **STOP: user playtest gate** | |
| 5 | Heat & failures | ⬜ | user OK after M4 playtest |
| 6 | Events | ⬜ | |
| 7 | Save/load & screens | ⬜ | |
| 8 | Balance & polish | ⬜ | |

States: ⬜ not started · 🟨 in progress · 🟦 awaiting user OK · ✅ done (user approved)

---

## Next up

1. **v0.1 is feature-complete (M1–M8).** Collect user playtest feedback and fix what they report.
2. If pacing feels off for a human, retune `balance.ts` with `npm run sim` (bot medians are deliberately a bit faster than the §13 targets, since the bot never pauses).
3. Anything in spec §14 (out of scope) needs the user's OK first.

---

## Decisions

- D0: Planning docs are `CLAUDE.md` (rules), `DESIGN.md` (how), `AGENT.md` (live state) and `SKILL.md` (subagent model/effort routing). The spec stays untouched as the source of truth. (approved: user), 2026-10-17
- D1: The user delegated all design decisions to the agent and will playtest. The agent builds M1→M4 back to back (build, tests, commit each) and stops at the M4 playtest gate. After M4, wait for the user before M5. (approved: user), 2026-10-17
- H1: Heat multiplier is 2.5, not the spec's ×2. As written the §6.2 sanity check fails (4 servers with no cooling settle at ~41°C); 2.5 gives ~46 / ~37 / ~28°C. (approved: agent, delegated by user), 2026-10-17
- C2: Contracts start at 100 satisfaction (20 straight unserved ticks to cancel). (approved: agent, delegated by user), 2026-10-17
- S1: Starting cash $5,000. M8 retunes it with the balance sim. (approved: agent, delegated by user), 2026-10-17
- K1: Build hotkeys: R rack, F fan wall, C CRAC, E PDU, U UPS. (approved: agent, delegated by user), 2026-10-17
- T2: `tick()` deep-clones the state once (structuredClone) and the `step*` systems mutate that draft in place. Actions clone once too. Purity holds at the `tick()`/action boundary, and tests deep-freeze those inputs. (approved: agent, delegated by user), 2026-10-17
- B1: Balance pass with `npm run sim`. The spec numbers produced $1M in 0.45h (bot), because offers grew 15 → 315 compute and 8 slots unlocked by $140k. New values: mains 2,000 → **900W**, starting cash 5,000 → **3,500**, electricity 0.004 → **0.0035**/W, maxComputePerRep 3 → **0.7**, repCompleted 3 → **1**, repDailyUptime 1 → **0.25**, slotsPerLifetime 20k → **200k**. Bot medians (20 seeds): fan D1.8, PDU D6.5, $25k 16m, $1M 2.3h, electricity 15%, payback ~100 ticks, 0 bankruptcies. The spec's own targets conflict (PDU by Day 4–6 on 2,000W needs ~8 servers by Day 5, which would hit $25k far sooner than 20 min), so the game-length targets were prioritised. (approved: agent, delegated by user), 2026-10-17
- T1: Countdown timers run in a `stepTimers` step after stats and before events, with the "in force for exactly N ticks" rule in DESIGN §4.0. (approved: agent, delegated by user), 2026-10-17
- A1: Add a pure `src/actions.ts` (not in the spec's file list) for all player, debug and bot state changes. (approved: agent, delegated by user), 2026-10-17
- H2: Walls are adiabatic. Diffusion averages only floor neighbours. (approved: agent, delegated by user), 2026-10-17
- P1: Tripped servers restart lowest-id first, and restarting servers draw (reserve) power. (approved: agent, delegated by user), 2026-10-17
- P2: Cooling may keep draw above capacity, and placing it is allowed with a warning. (approved: agent, delegated by user), 2026-10-17
- N1: Newly added servers go online immediately if there's headroom, otherwise tripped. (approved: agent, delegated by user), 2026-10-17
- C1: Contract allocation skips a contract it can't fully serve and continues to the next. (approved: agent, delegated by user), 2026-10-17
- C3: The first board is the Dental Clinic plus 2 generated offers. A global 12-tick refresh replaces unaccepted offers and refills empty cards. (approved: agent, delegated by user), 2026-10-17
- C4: Spike compute is `ceil(compute × 1.5)`. (approved: agent, delegated by user), 2026-10-17
- C5: If a contract hits sat ≤ 0 and remaining 0 in the same tick, cancellation wins. (approved: agent, delegated by user), 2026-10-17
- R1: Daily rep +1 when every tick that day was served (no-contract ticks count) and at least one contract was active that day. (approved: agent, delegated by user), 2026-10-17
- E1: Power Flicker trips everything, then normal recovery, for exactly 2 ticks offline. (approved: agent, delegated by user), 2026-10-17
- E2: A Traffic Spike with no active contracts rerolls to another event. (approved: agent, delegated by user), 2026-10-17
- E3: The first event fires at tick `48 + rngInt(48, 96)` (the timer starts at Day 3). (approved: agent, delegated by user), 2026-10-17
- L1: Lifetime earnings count contract pay and completion bonuses only. (approved: agent, delegated by user), 2026-10-17
- G1: Run `git init` at the start of M1. (approved: agent, delegated by user), 2026-10-17

## Open questions (need user answers; they block the tagged milestone)

- None. The user delegated every design decision to the agent on 2026-10-17 (D1).

---

## Gotchas

- The workspace-level `../CLAUDE.md` lists six projects and doesn't include this folder yet. That's expected. Don't edit the parent file unless the user asks.
- Windows host: the shell is PowerShell, with Git Bash also available. Use `npm run …` scripts, never shell-specific one-liners in `package.json`.
- `npm run sim` must run TypeScript under Node. Use `tsx` (dev dependency).
- Never use `Math.random()`, `Date.now()` or `performance.now()` in the pure core. The loop's `performance.now()` and the new-game seed belong in the shell.
- Decision IDs (H1, C2, S1…) are not milestone numbers (M1–M8). Commits use `M<n>:`.

- UI panels re-render from HTML strings only when the string changes (`setHTML`), and buttons act on **pointerdown** through delegated `data-act` handlers (`game.acts`). Don't switch to `click`: a re-render between press and release eats it.

- On this Windows host Vite's file watcher can **miss rapid back-to-back edits** and keep serving a stale module. If the browser acts like old code while tests pass, restart the dev server. Also: the hidden preview pane throttles requestAnimationFrame, so the clock won't run during automated checks. Use the debug "Skip 24 ticks" button instead.

- `offersRefreshAt` (and the day boundary) are **tick counts**: the refresh happens in the tick that brings `tick + 1` up to it. Using `d.tick >= x` fires one tick late.

- Never use `window.confirm/alert/prompt`. They're silently blocked in embedded browser panes. Use an in-panel two-step confirm (see `confirmCancelId`).
- `main.ts` ignores a second press within 350ms at the same spot when it would hit a *different* `data-act` (a button that re-rendered under a double-click). Repeating the same act is still allowed.

- Automated browser checks: use `window.__game` (DEV only) to set state or call `runTicks`. A screenshot forces a frame when the pane throttles rAF.

- Tests must take tunable numbers from `BALANCE` (e.g. mains, electricity, rep gains), never literals, or every balance pass breaks them. `tests/power.test.ts` shows the pattern (`FIT = floor(mainsW / watts)`).

---

## Changelog (newest first)

- 2026-10-17: M8 Balance & polish. `tools/balance-sim.ts` (bot per spec §13, exports `runSeed`, `npm run sim`), balance pass B1, tests now read tunables from `balance.ts`, floating "+$" income text (throttled to one per rack every 6 ticks), first-run hint box (auto-ticks, dismissible), top-bar tooltips, README "How to play". Rebuilt the one-file download.
- 2026-10-17: M7 Save/load & screens. `save.ts` (pure serialize/deserialize with version + shape check; storage wrappers never throw), autosave every 30s + on hide/close (only once a game has started), main menu (Resume / Continue / New game / two-step Delete save), old-save prompt, ☰ Menu button, bankruptcy (48 ticks below $0 → game over, save deleted) with a countdown banner, game over and win screens (Keep playing). The sim pauses behind any screen and keys are blocked there. DEV exposes `window.__game` for console debugging.
- 2026-10-17: One-click download. `tools/pack-game.mjs` (run by `npm run build:game`) also writes `ServerFarmTycoon.zip`, which GitHub serves as a direct download; README's top link points at its raw URL on `master`, so it works once merged.
- 2026-10-17: Easy download. Vite build now inlines JS/CSS into one `index.html` (plugin in `vite.config.ts`, `base: './'`) so it runs from `file://` on double-click. `npm run build:game` copies it to `ServerFarmTycoon.html` at the repo root (committed); new `README.md` links to it with download/play steps. Refresh that file when you want players to get new changes.
- 2026-10-17: M6 Events. `sim/events.ts` (scheduler on the tick-count convention: first event at tick 96–144, then every 48–96; heatwave ×1.3 for 24 ticks with no stacking; power flicker trips everything for 2 ticks unless a UPS is owned; traffic spike ×1.5 for 12 ticks on a random contract, rerolled if there are none), heatwave/spike countdowns in `stepTimers`, event log (last 20) in Stats, top-bar heatwave badge, debug trigger buttons via the `debugTriggerEvent` action.
- 2026-10-17: M5 Heat & failures. `sim/heat.ts` (per-tile heat/cooling grids, 15% approach, double-buffered adiabatic diffusion, H1 multiplier 2.5, throttled overheating toast, 2%/tick failures above 45°C), repair action (25% cost, exactly 3 ticks via `stepTimers`, online if the watts fit else tripped), H heat overlay with hover °C, amber/red rack outlines, failure flash, Repair button, rack Temp row, Stats hottest tile, debug Show temperatures. Tests pin the §6.2 sanity check.
- 2026-10-17: M4 review fixes (2× opus reviewers: sim found nothing; UI found 4). In-panel two-step contract cancel replaces `window.confirm`, layout scrolls/shrinks below 1200px instead of clipping, top-bar cash rounds down, double-press guard stops "+ Pro" flipping into "Sell" under a double-click. Also: offers refresh exactly every 12 ticks (was 13).
- 2026-10-17: M4 Contracts & economy. `sim/contracts.ts` (offers board with guaranteed Dental Clinic, generation, oldest-first skip-continue allocation via shared `allocate()`, ±satisfaction, pay, completion bonus, cancel penalty, 12-tick refresh), `sim/economy.ts` (electricity, 6-tick income avg, 24-tick uptime, daily rep R1, unlock + slot toasts), accept/cancel actions, Contracts tab, Stats compute bar. Also fixed the M1/M2 review findings (wheel deltaMode, hover follows camera, drag cleanup, modifier keys, name-style probabilities into balance.ts).
- 2026-10-17: M3 Servers & power. `sim/power.ts` (draw/capacity, newest-first trip, lowest-id-first recovery with reservation, throttled overload toast), `sim/timers.ts` (restart countdown, T1), `addServer`/`sellServer` actions (N1), `syncPower` after every action so numbers stay live while paused, P2 cooling warning, slot pips/actions in Info, Stats tab (power + compute bars), P power overlay. UI refreshes right after each input.
- 2026-10-17: M2 Placement. `placeEntity`/`sellEntity`/`expandRoom` actions plus `placementError` (drives ghost colour), build menu (cost, hotkey, greyed with tooltip when locked or unaffordable), R/F/C/E/U hotkeys, ghost preview with cooling radius, Shift repeat-place, selection + Info panel with sell, flat-shape drawing for all 5 entities. Expand room landed here too (no milestone owns it).
- 2026-10-17: M1 Scaffold & loop. Vite 8 + TS 7 + Vitest 5 scaffold, seeded sfc32 RNG, full GameState types, accumulator loop (`src/loop.ts`), clock, speed controls (Space/1/2/3), canvas grid + walls, camera pan (WASD/arrows/right-drag) + zoom, DEV-only debug panel (stripped from prod build). Extra pure modules: `format.ts`, `loop.ts`; shell context: `game.ts`.
- 2026-10-17: Pre-M1. Ran a 3-agent adversarial review of the planning docs and fixed ~30 issues (power draw contradiction, timer off-by-ones → T1, debug panel and balance-sim specs, SKILL.md routing conflicts, AGENT.md write rule). Files: all four docs.
- 2026-10-17: Pre-M1. Created `CLAUDE.md`, `DESIGN.md`, `AGENT.md`, `SKILL.md` from the spec. Found the heat sanity-check discrepancy (H1).
