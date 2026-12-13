# Server Farm Tycoon — System Audit, Target Architecture and Rebuild Plan

Scope: `C:\Users\NXT\Downloads\claude\server sim` (repo `server-farm-tycoon`, branch `master`, 79 commits, game v2.0 "Eras", save v12).

## Context

The request is an exhaustive audit, a ground-up replacement design and a step-by-step rebuild plan, with no implementation yet. The system is a **single-player, offline, client-only game**: Vite + strict TypeScript, Canvas 2D, DOM panels, Vitest, an Electron shell, saves in `localStorage`. There is no server, database, container, network API, authentication or infrastructure-as-code anywhere in the repo, so those layers are addressed below as "none, and none should be added" rather than invented.

The game grew through 55 milestones in roughly a week of agent-built versions (v0.1 → v2.0). The pure simulation core is disciplined and well tested (441 tests per `AGENT.md`); the debt is in what accreted around it: a god-object state, clone-per-action mutation, sim code that writes UI prose, a string-templated UI redrawn every frame, a fragile save path, and a manual release process with built artefacts committed to git.

**What was read.** In full: `CLAUDE.md`, `AGENT.md`, `DESIGN.md`, `HANDOFF.md`, `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, `.gitignore`, `.gitattributes`, `.claude/launch.json`, `electron/main.cjs`, `tools/pack-game.mjs`, `tools/publish-releases.sh`, `tests/helpers.ts`, `src/state.ts`, `src/game.ts`, `src/main.ts`, `src/save.ts`, `src/loop.ts`, `src/rng.ts`, `src/sim/{tick,timers,power,network,heat,automation}.ts`, `src/render/ui.ts`. In part: `src/actions.ts` (first 150 lines + all exports), `src/sim/{modifiers,economy,studio}.ts`, `src/input.ts`, `src/render/canvas.ts`, `src/balance.ts` (top-level keys), `tools/balance-sim.ts` (header + function list). By export signature, import graph and the decisions in `AGENT.md` only: `src/entities.ts`, `src/handbook.ts`, `src/tutorial.ts`, `src/debug.ts`, `src/format.ts`, `src/sim/{achievements,calendar,contracts,ddos,energy,events,progression,sites,skilltree,story}.ts`, `src/render/{art,audio,coach,company,dock,gigs,handbook,history,hud,inspector,motion,network,particles,screens,sounds,studio,tutorial}.ts`, `src/style.css`, the 34 test files, `docs/design/*`, `docs/history/*`, the spec. Tests and build were **not** run in this session (plan mode). Every port step in Part 3 therefore begins by reading its source file in full; findings below are limited to what the files read actually show.

---

# Part 1 — Full System Audit

## 1.1 Current architecture map

### Components

| Layer | Files | Role |
|---|---|---|
| Pure core | `src/state.ts` (660), `balance.ts` (578), `rng.ts`, `entities.ts` (466), `actions.ts` (1343), `tutorial.ts`, `handbook.ts` (641), `format.ts`, `sim/*` (19 files, ~3.5k lines) | State shape, tunables, seeded RNG (sfc32/splitmix32), ~95 exported actions and validators, the 8-step tick |
| Shell | `main.ts` (bootstrap, loop, event consumer, delegated `pointerdown`), `loop.ts` (accumulator), `input.ts`, `game.ts` (`Game`, `UiState`), `debug.ts` (DEV) | Owns `game.state`, calls actions and `tick` |
| View | `render/canvas.ts`, `art.ts` (1354), `particles.ts`, `motion.ts`, `network.ts` (map) on Canvas 2D; `render/{ui,hud,dock,inspector,gigs,company,studio,network,screens,handbook,tutorial,coach}.ts` build HTML strings; `style.css` (695) | Room and Network map; panels, screens, tutorial overlay |
| Audio | `render/audio.ts` (WebAudio synth), `render/sounds.ts` (pure event → sound map) | Procedural sound, settings in `localStorage['sft.audio']` |
| Persistence | `save.ts` | `localStorage['sft.save.v1']`, `JSON.stringify(GameState)`, migrations v1 → v12 |
| Desktop | `electron/main.cjs`, `make-icon.cjs`, `icon-art.cjs` | Loads `dist/index.html`; single instance; sandbox on |
| Tooling | `tools/balance-sim.ts` (924, headless bot under `tsx`), `tools/pack-game.mjs` (hand-rolled ZIP writer), `tools/publish-releases.sh` | Balance measurement, one-file download, manual GitHub releases |
| Tests | `tests/*.test.ts` (34 files, ~6k lines), `tests/helpers.ts` | Vitest in Node; pure modules only |
| Docs / process | `CLAUDE.md`, `AGENT.md`, `DESIGN.md`, `docs/design/*`, `docs/history/*`, `SKILL.md`, the spec | Agent workflow, decision log |

External dependencies: none at runtime. Dev only: `vite`, `vitest`, `typescript`, `tsx`, `electron`, `electron-builder`. External services: GitHub (private repo, releases through `gh`). No CI (`.github/` does not exist).

### Data and control flow

```
keyboard / mouse
   │  input.ts (keys, canvas)            main.ts #app pointerdown ─► game.acts[data-act](dataset)
   ▼                                                    │
actions.ts  fn(state, …) ─► structuredClone ─► validate ─► { ok, state } | { ok:false, reason: string }
   │ game.dispatch swaps game.state, toasts reason / warning / notice
   ▼
main.ts frame(): advance(acc, dt, speed) ─► tick(state) × n
   tick: structuredClone ─► power ─► heat ─► failures(+wear) ─► contracts ─► noteDdos ─► studio
         ─► costs(energy, sites, loan) ─► stats(discoveries, achievements, end states)
         ─► timers(site wear, ddos, restarts, repairs, Maintenance Crew, autopilots ─► actions.ts)
         ─► events(random events, ddos schedule, story, Founder's Calls) ─► tick += 1
   returns { state, events: SimEvent[] } ─► consumeEvents (toasts, flashes, floaters, audio)
   │
   ▼ every animation frame
renderCanvas(ctx, game, now)   +   ui.update: 8 × setHTML(el, render*(game))   + screens + tutorial + debug
   │
save.ts ◄─ setInterval 30 s, visibilitychange, beforeunload ─► localStorage
```

State stores: `game.state` (one `GameState`, plain JSON, 40+ top-level fields); `game.ui` (`UiState`, ~45 fields, never saved); `localStorage` keys `sft.save.v1` and `sft.audio`; module-level singletons (`particles.ts`, `lastHTML` WeakMap, `acc`, `lastPress`).

## 1.2 Critical flaws and technical debt

Ordered by how much each constrains the next year of work.

**F1. Whole-state clone on every transition.** `tick()` and every action call `structuredClone(state)` (`sim/tick.ts:36`, `actions.ts:26`). Autopilots run *inside* the tick through `adopt(d, action(d, …))` = `Object.assign(d, r.state)` (`sim/automation.ts:36-42`), so one autopilot tick with k actions clones the full state k+1 times, including `temps`, every entity and the whole studio history. Harmless at 4 ticks/s in a small room; it is the cost floor of the balance bot (seeds × 400 days × 24 ticks × many actions), of debug skip, and of any future fast-forward or offline progress.

**F2. Circular core.** `sim/timers.ts → sim/automation.ts → actions.ts → sim/*` (including `sim/power`, `sim/studio`, `sim/progression`). The sim layer depends on the action layer that depends on it. It works only because ES-module cycles resolve lazily; any top-level use across the cycle (several files hoist `const N = BALANCE.network` style aliases) is one refactor away from a `undefined` at import time.

**F3. Presentation inside the simulation.** `sim/progression.ts`, `sim/studio.ts`, `sim/story.ts`, `sim/contracts.ts`, `sim/network.ts` import labels and icons from `entities.ts` and `formatMoney` from `format.ts`; `sim/story.ts` has 42 inline `text:` literals and `sim/studio.ts` 17. Consequences: `SimEvent` is mostly `{ type:'toast', level, text }` so the UI cannot react to *what* happened (sound mapping in `render/sounds.ts` has to pattern-match); action failures are English strings (`reason: 'Tile is occupied'`) that the tutorial, bot and UI can only compare as text; no localisation; copy edits change sim files and can break tests.

**F4. Derived data recomputed everywhere, with quadratic helpers.** `clusters(s)` rebuilds adjacency and runs a BFS from *every* node to get diameters (`sim/network.ts:88-105`) and is called from 14 sites in `actions.ts`, 10 in `sim/studio.ts`, and **every frame** in `render/canvas.ts:208` and `render/inspector.ts:171`. `mods(s)` is a default parameter on ~20 functions and rebuilt on each call that omits it. `findEntity`/`entityAt` are linear scans used inside loops (`rawClusterCompute` is O(racks × entities)). `allServers(s)` allocates a fresh array per call (12 call sites in `sim/power.ts` alone).

**F5. `GameState` is a god object with mixed lifetimes.** One interface holds the run (room, entities, studio), the cross-run profile (`meta`), UI preferences and onboarding flags (`flags.tutorialStep`, `guidesSeen`, `guidesOff`, `hintsDismissed`), a debug switch (`flags.unlockAll`), and dead fields kept "for old saves" (`flags.tipsDismissed`, `flags.hints`, licence tables in `BALANCE.progression.legacy*`). Because the profile lives inside the run, "new game", "abandon", "bankruptcy", "sell company" and "delete save" each need bespoke copy logic (decisions RB2, RB5) and `createInitialState` takes `meta` and `tech` as parameters. Names drifted: `tier` means era, `licences` became `tech`, `insurance` perk is "PR Team", `ventureFund` is game revenue.

**F6. Save path is a single point of failure.** One `localStorage` key, overwritten in place every 30 s; no backup generation, no checksum, no export or import, no slots. `deserialize` (`save.ts:21-92`) validates about a dozen top-level fields, then casts; a truncated or hand-edited save passes and crashes later inside the sim. The migration chain is an 11-deep nested ternary with `Omit<…>`-stacked historical types, plus eleven unversioned "added within vN" patches after it — schema drift that the version number does not describe. `saveGame` returns `false` on quota or blocked storage and nobody reads the result, so a failed save is silent. Storage is synchronous on the main thread and tied to the browser profile (clearing site data, a different browser or the Electron build all start from zero).

**F7. The UI re-renders by string every frame.** `ui.update` builds eight HTML strings at 60 Hz (each recomputing `mods`, `clusters`, `allocate`), compares each to the previous string and assigns `innerHTML` on change. Replacing subtrees destroys focus, hover, scroll and in-flight clicks, which is why the code acts on `pointerdown`, suppresses a second press within 350 ms on a changed button (`main.ts:119-134`), forbids `click`, and refreshes panels in a microtask after every input. Side effects: buttons cannot be activated from the keyboard (only `pointerdown` is handled), screen readers get a DOM that is rebuilt under them, and every interpolated string depends on a manual `esc()` call for safety. Handlers are a stringly-typed registry (`game.acts[name](dataset, el)`) with arguments parsed from `data-*` attributes and cast (`Number(data.speed) as Speed`). `UiState` carries nine separate `confirm*` flags for two-step buttons.

**F8. Layer rules are conventions, not constraints.** `tsconfig.json` gives every file `lib: ["DOM"]` and `types: ["vite/client"]`, so `document` or `localStorage` inside `src/sim/` type-checks. Hard rules 1–3 (purity, no `Math.random`, no magic numbers) are enforced by review and by one or two tests. There is no linter.

**F9. No command log, so nothing is reproducible.** Input calls actions directly with whatever `game.state` is current. There is no record of what the player did, so a playtest bug cannot be replayed, determinism is only tested per system, and the balance bot is the only end-to-end driver.

**F10. Build and release are manual and leak into git.** `ServerFarmTycoon.html` and `.zip` (~350 KB each) are committed and were rewritten in 23 commits; `.git` is 14 MB for ~32k lines of source. `package.json` says `1.0.0` while the game is v2.0. `tools/publish-releases.sh` hardcodes three commit hashes for v0.3–v0.5. The "tests and build must pass before every commit" gate is on the honour system. The `.exe` is unsigned and built locally. `pack-game.mjs` hand-writes a stored (uncompressed) ZIP and its comment still says "~40 KB".

**F11. Monolith files.** `actions.ts` (1343 lines, ~95 exports spanning placement, studio, bank, sites, rebirth, tutorial and debug), `render/art.ts` (1354), `tools/balance-sim.ts` (924, with a ~420-line `playCompany`), `handbook.ts` (641), `sim/studio.ts` (532). Every feature touches `actions.ts` and `state.ts`.

**F12. Renderer does simulation work and holds global state.** `render/canvas.ts` imports `placementError`, `linkError`, `clusters`, `rawClusterCompute`, `ddosLeak`; the room background is redrawn every frame; `particles.ts` is a module singleton cleared from `main.ts`. `main.ts` mixes bootstrap, loop, event routing, input delegation, resize, hover tooltip and ambience.

**F13. Electron shell gaps.** Sandbox, context isolation and navigation guards are right. Missing: a Content-Security-Policy, any save export (the save lives only in Chromium's storage under `%APPDATA%`), and update delivery. Not a security hole today because the app loads one local file and no remote content.

**F14. Documentation drift.** `AGENT.md` is 31 KB of single-paragraph decisions despite "keep it short"; `HANDOFF.md` describes v0.9 and 379 tests; `DESIGN.md §2–§3` show v0.1 types and numbers with a note that they are historical. The process files are also the only description of several rules the code depends on.

**Not flaws (keep).** Fixed-timestep accumulator; seeded RNG with separate streams stored in state; a single `BALANCE` table; the fixed tick order; validator + action pairs (`xError` / `x`); tests importing only the pure core; Electron sandboxing; zero runtime dependencies in the sim.

## 1.3 Core capabilities and edge cases the replacement must support

Every item is existing behaviour. IDs in brackets are `AGENT.md` decisions.

**Time and determinism**
- 1 tick = 1 game hour; speeds 0/1/2/4 ticks per second; starts paused; frame delta clamped (`BALANCE.ui.maxFrameMs`); nothing ticks behind a menu, end screen, briefing or cinematic.
- Same seed + same inputs = same game. Five RNG streams (main, DDoS, wear, studio, story) seeded as `seed ^ salt`, all saved.
- Tick order fixed (hard rule 6, TK1). Timer convention T1: a timer of N is in force for exactly N ticks; schedules fire in the tick that brings `tick + 1` to the value.
- No tick after bankruptcy or between companies.

**Room and building**
- Tile grid, per-era size (Basement 10×6, not expandable); `expandRoom` with escalating price and era cap; moving era grows the room around what is built; migrated rooms never shrink.
- 12 entity kinds (rack, shelf, fanWall, boxFan, crac, chiller, pdu, substation, ups, firewall, battery, netSwitch); 4 server kinds (tower → shelf only; basic/pro/blade → rack only); rack sizes 4/8/12 bought in steps; per-rack server build (cpu, mem, accel, psu) with refit cost [SB1].
- Sell at 50% of the *current* effective price, including servers, size steps and attached cables; selling a battery clamps stored energy.
- Purchases never take cash below 0; only running costs and penalties can.

**Power** — capacity = era mains + perks + PDUs/substations; restarting servers reserve watts; overload trips newest id first, recovery lowest id first [P1]; cooling and UPS never trip, placement warns [P2]; new servers come up online only with headroom [N1]; Basement fuse: overload with a drawing server trips everything for `fuseTicks` and blocks restarts; fans alone over the limit only warn [BS1, AU2]; hours at ≥90% capacity count as experience [TE2]; throttled overload toast.

**Heat, failures, wear** — per-tile heat from online servers × role × heatwave; stacked Chebyshev-radius cooling; approach then double-buffered diffusion, adiabatic walls [H1, H2]; location ambient; era cooling multiplier; failure roll per online server above critical on the main stream; wear accrues per kind, ×3/×8 when hot, fails on its own stream; service per rack, repair resets wear [W1]; Maintenance Crew auto-repairs then auto-services while cash covers it [ST2].

**Network and clusters** — cables with length limit, per-kind ports and price; clusters derived (never stored); 4% per hop past 2, capped at 40%; a cluster shares one task; merging keeps the larger side's task; only the largest cluster on a task serves it; changing task restarts servers [NW1].

**Contracts ("side gigs" / clients)** — offer board refresh, guaranteed first offer [C3]; four client types opened by era; allocation oldest first, skip-and-continue [C1]; satisfaction, cancel penalties, completion bonus, cancel beats complete [C5]; slots from era and perks; traffic spike ×1.5 rounded up [C4]; daily reputation [R1]; streaming day/night multipliers; research served last [C7a].

**Game studio** — projects (game / DLC / update), genre × size × model, dev clusters produce compute-hours; quality = base + genre xp + trend + polish − rush ± roll + Course bonus; marketing campaigns once each, hype fades, overhype penalty [GS6]; release goes live on the cluster that built it; live games: audience target, launch rush, viral moments, freshness fade, sentiment, lag from unmet demand scaled by era forgiveness, premium vs free-to-play pay; DLC (permanent audience for MMOs, fatigue), updates, sequels, retire; fans; genre trend rotation; flagship MMO pre-started at 60% with a seeded title and first player [MM1]; one game at a time before the Data Hall.
- Calendar: 4 seasons × 12 days, two holidays with 2-day warning, live events with cost, duration and cooldown [GS7].
- Rivals announced 3 days ahead, hot for 6; yearly Game Awards with prize [GS8].

**DDoS** — from era 2, own stream, 3-tick warning, first attack half strength; firewalls, shield racks, filtering upgrade; leak reduces public compute; sites are unaffected by an attack on HQ [DD1, DD2, SI1].

**Energy** — time-of-use tariff from era 3 (night ×0.6, peak ×1.8); pooled batteries charge at night from spare capacity and discharge at peak; levelled rooftop solar on a sine arch, powers the room, then charges, rest wasted; all three change only the bill, never draw or capacity; site power is part of `lastBill` [EN1–EN3, AU2].

**Progression** — six eras with goals from play, then a priced turning-point act; never automatic; Fast Track lowers goals, not prices [ER1]; 12 experience counters teach tech; kit tech granted with its era; moving grants all earlier-era tech [RT1, TE2]; 10 levelled upgrades acting only through modifiers [UP1]; 26 achievements on the profile; win screen once per profile at $1M lifetime with "keep playing" [RB3]; bankruptcy after 48 ticks below $0.

**Remote sites** — opened at a location other than HQ; modules with escalating price; copy HQ's watts-per-compute at opening; host one live game; +20% audience reach each; running cost from blueprint × PUE × location price; health decay by climate, capacity floor 40%, paid service counts as fixes; a retired game frees its site [SI1].

**Automation and endgame** — four autopilots learned from Global-era experience, each with an hourly fee and a one-day cost reserve, acting only through player-legal actions, one new project a tick, always on in Autonomy [AU1, AU2]; the Course (grow / craft / community / harvest) with a cooldown [CO1].

**Story** — moments once per company in their own era, at most one a tick; era briefings once per profile; Founder's Calls every 4–7 days with a 3-day timeout and a default answer, effects recorded as `id:choice` [ST1, FC1].

**Meta** — sell company from era 4 for Founder Points = floor(sqrt(lifetime / 2,500)); 19-node skill tree bought between companies, node needs parent; 4 locations with ambient, electricity, pay, DDoS and solar modifiers; Patents carries tech that waits for its era [TE3]; bankruptcy keeps the profile; "New game" abandons the company and keeps the profile; only "Delete save" wipes [RB1–RB6]; bank: one loan, owe +25%, 25% of each tick's earnings repay it, a loan alone cannot bankrupt [BK2]; Head Start perk begins in era 2.

**Onboarding and reference** — 10-step tutorial over the real UI with action-completion triggers, skip and replay [TU2]; Handbook generated from `BALANCE` with a coverage test [HB1]; breakthrough hints.

**UI behaviours** — six-item top bar, objective card, up to three alert pills with a fix button, feed (6 s notes, 14 s moments), build dock with hotkeys and one breakthrough slot, Studio / Gigs / Company / Network tabs with attention dots, inspector on selection, HQ ↔ Network map switch, era accent colours, heat and power overlays with a hover readout, ghost placement preview, cable tool (Esc drops the cable, then leaves the tool), two-step destructive buttons, no `window.confirm/alert/prompt`, pan (WASD / arrows / drag), wheel and +/- zoom, Home recentres, Space pause, 1/2/3 speed, B Handbook, backtick debug (DEV), F11 full screen in the desktop app, rebirth cinematics that pause the sim and skip on Space/Enter/Esc, floating income text throttled per rack, failure flashes, particles, reduced-motion scale.

**Background jobs** — autosave every 30 s and on tab hide / unload (also after game over and win); stats history sampled per tick, not saved.

**Saves** — versions 1–12 load through the chain; v1.0 saves land no lower than the Garage with their kit [SV14]; mid-tutorial saves keep or skip their place by step id; retired achievements are dropped; unknown upgrades default to 0; storage failures behave as "no save".

**Tooling** — `npm run sim` with `--seeds --days --runs --rebirthAt --location --loans --noEnergy`; one-file HTML and ZIP; portable Windows exe; DEV debug panel (cash, unlock all, tier up, max upgrades, points, sell, DDoS, trigger event, scenarios, `window.__game`).

---

# Part 2 — Ground-Up Target Architecture

## 2.1 Design principles

1. **Commands in, events out.** Every state change is a serialisable `Command` applied by one function; every observable outcome is a typed `GameEvent` carrying data, not prose. Input, autopilots, the bot, the debug panel and tests all use the same door. This removes F2 and F3 and gives a command log (F9) for free.
2. **One owner, in-place mutation, snapshots on demand.** The core mutates a `World` it owns. Callers that need isolation (save, tests, undo) ask for a snapshot. Autopilots call the same mutators the commands call, on the same world, with no clone. This removes F1 while keeping "same seed + same commands = same game", which is asserted by a state hash rather than by freezing inputs.
3. **Split by lifetime.** `Profile` (survives everything short of "Delete save"), `World` (one company), `Settings` (device), `Derived` (recomputed, never saved), `ViewState` (never saved). Rebirth and bankruptcy become "replace `World`" (F5).
4. **Derive once per change.** Topology, modifiers and spatial indexes live in a `Derived` cache keyed by revision counters that mutators bump. The sim, the validators and the renderer read the same cache (F4, F12).
5. **Boundaries the compiler enforces.** `core` compiles without DOM types and may import only `core` and `content`. A sim file that touches `document`, or imports a label, fails `tsc` (F8).
6. **Text is content.** Events and refusal reasons are codes with parameters; all English lives in `app/text/`. Story and Handbook copy is data in `content/`.
7. **UI renders on change, with a real DOM diff.** Panels are components over pure view-model selectors; they re-render when the world revision or view state changes, not per frame. Stable DOM makes `click`, keyboard activation and focus work, so the pointerdown and double-press workarounds go (F7).
8. **Saves are an envelope with history.** Versioned, checksummed, validated against the shape of a fresh state, kept in generations, exportable to a file (F6).
9. **A machine holds the gate.** CI runs typecheck, lint, tests, build, a determinism check and a short balance run; a tag builds the release artefacts as a draft. Nothing built is committed (F10).
10. **Still zero backend.** Offline, single-player, no accounts, no telemetry. Adding a server would add cost and risk for no player-visible gain.

## 2.2 System topology

```
┌──────────────────────────────── one HTML file (browser tab or Electron window) ────────────────────────────────┐
│                                                                                                                │
│  INPUT                      APP SHELL (app/)                                   VIEW                            │
│  keyboard ─┐      ┌────────────────────────────────────┐        ┌─────────────────────────────────────────┐    │
│  pointer  ─┼────► │ Store                              │ rev ─► │ view-models (pure selectors, Node-safe) │    │
│  UI clicks ┘ cmd  │  dispatch(cmd) ─► core.apply       │        │        │                    │           │    │
│                   │  loop: accumulator ─► core.tick    │        │  Preact panels        Canvas 2D layers  │    │
│                   │  event bus ─► feed, fx, audio      │ events │  (top bar, dock,      static │ entities │    │
│                   │  command log (ring, 5k)            │ ─────► │   tabs, inspector,    overlay │ fx      │    │
│                   │  autosave scheduler                │        │   screens, tutorial)  Network map       │    │
│                   └───────┬───────────────┬────────────┘        └─────────────────────────────────────────┘    │
│                           │               │                         text catalogue app/text/en.ts              │
│        ┌──────────────────▼───────┐   ┌───▼────────────────────────────────┐   WebAudio synth ◄─ events        │
│        │ CORE (core/, no DOM)     │   │ PERSISTENCE (app/persist/)         │                                   │
│        │ World + Profile          │   │ envelope v13 + FNV-1a checksum     │                                   │
│        │ apply(cmd)  check(cmd)   │   │ validate + reconcile with fresh    │                                   │
│        │ tick: PIPELINE[8 steps]  │   │ migrations[13…]; legacy v1–v12     │                                   │
│        │ Derived cache (by rev)   │   │ IndexedDB: slots + 3 generations   │──► export / import .sftsave file  │
│        │ RNG streams in World     │   │ fallback: localStorage             │                                   │
│        └──────────▲───────────────┘   └────────────────────────────────────┘                                   │
│                   │ imports                                                                                    │
│        ┌──────────┴───────────────┐                                                                            │
│        │ CONTENT (content/)       │  balance tables, catalogue ids, story / handbook / tutorial data           │
│        └──────────────────────────┘                                                                            │
└────────────────────────────────────────────────────────────────────────────────────────────────────────────────┘

 Node:  tools/bot ──► core (same commands)        tests ──► core, content, view-models, persistence codecs
 CI:    GitHub Actions: tsc -b · eslint · vitest · vite build · determinism hash · bot smoke
 Tag:   v* ──► release workflow ──► ServerFarmTycoon.html, .zip, .exe ──► DRAFT GitHub release (owner publishes)
 Network ingress / egress at runtime: none.
```

## 2.3 Component and stack specification

| Layer | Choice | Rationale |
|---|---|---|
| Runtime / compute | Browser main thread; Electron 33+ for the desktop build; Node 22+ for tools and tests | 4 ticks/s over a few hundred entities needs no worker; a worker would add a message protocol and a serialisation hop for nothing. Budget: tick ≤ 1 ms, frame ≤ 8 ms at 300 entities |
| Language / build | TypeScript strict with project references (`core`, `content`, `app`, `tools`, `tests`); Vite; the existing single-file inliner moved to `build/single-file.ts` | References give compiler-enforced layering (principle 5). One file must stay double-clickable from `file://` |
| Core | Commands, events, mutating systems, `Derived` cache, no dependencies | Section 2.5 |
| UI | **Preact 10 + `@preact/signals`** (≈ 5 KB gzipped), JSX, CSS files per panel | Keyed DOM diffing fixes F7 at its root; signals give render-on-change without a hand-written scheduler. This replaces the "no UI framework" line in `CLAUDE.md` (question Q2). Fallback if refused: the same view-models with a 150-line keyed patcher in `app/ui/h.ts` |
| Canvas | Canvas 2D, four layers: `static` (floor, walls, decor; offscreen canvas rebuilt on room/era change), `entities`, `overlay` (heat, power, cables, ghost, selection), `fx` (particles, floaters) | Stops redrawing the background each frame; renderer reads `Derived`, calls no sim logic |
| Audio | WebAudio synth as today, driven by typed events | The event → sound map becomes a lookup, no text matching |
| Data storage | IndexedDB database `sft`, stores `saves` (key `slot:generation`) and `kv`; `localStorage` fallback when IndexedDB is unavailable; file export/import | Async writes off the frame, generations for recovery, portability between browser and desktop |
| Networking / routing | None. `base: './'`, no router; "screens" are view state | Offline single-file game |
| Authentication | None | No accounts, no remote data |
| Security | Electron: sandbox, context isolation, navigation deny (as today) plus a CSP meta tag: `default-src 'none'; script-src 'sha256-…'; style-src 'unsafe-inline'; img-src data:; media-src 'none'; connect-src 'none'` with the hash written by the single-file plugin. Save import: size cap 5 MB, checksum, schema validation, no `eval`, all text rendered through JSX (escaped) | Imported saves become the only untrusted input; they must not be able to inject markup or crash the sim |
| Deployment | GitHub Actions: `ci.yml` on push/PR; `release.yml` on tag `v*` builds html, zip (via `fflate` at build time, deflated) and portable exe on `windows-latest`, uploads to a **draft** release | Keeps the standing rule "never publish without the user's OK": the owner presses Publish |
| Observability / logging | Local only: command log ring buffer; event ring buffer; `window.onerror` / `unhandledrejection` → "Something broke" card with **Copy bug report** (app version, schema, seed, tick, state hash, last 200 commands, error stack); DEV perf HUD (tick ms, render ms, DOM renders/s); bot emits `report.json`, CI diffs it against `tools/bot/baseline.json` with tolerances | Reproducible playtest bugs without telemetry or a server |

## 2.4 Target project and directory layout

```
server-farm-tycoon/
├─ package.json                  version = game version; scripts: dev, build, test, lint, typecheck, sim, check, build:game, app, build:exe
├─ tsconfig.base.json            strict, noUncheckedIndexedAccess, verbatimModuleSyntax
├─ tsconfig.json                 references: core, content, app, tools, tests
├─ vite.config.ts
├─ eslint.config.js              flat config: per-layer no-restricted-imports / globals / syntax
├─ index.html
├─ .github/workflows/{ci.yml,release.yml}
├─ build/
│  ├─ single-file.ts             inline JS + CSS, write CSP hash
│  └─ pack.ts                    html → zip (fflate)
├─ content/                      data only; imports nothing but core/types
│  ├─ tsconfig.json              lib ES2022, types []
│  ├─ balance/{index,time,room,entities,servers,power,heat,wear,network,contracts,studio,calendar,energy,ddos,eras,tech,upgrades,perks,sites,automation,course,story,bank,rebirth,achievements,legacy}.ts
│  ├─ catalog.ts                 id lists: ENTITY_KINDS, SERVER_KINDS, GENRES, TECH_IDS, PERK_IDS, …
│  ├─ story/{moments,calls}.ts   ids, triggers, effects (no prose)
│  ├─ skilltree.ts
│  └─ tutorial.ts                step ids and completion predicates
├─ core/                         pure; lib ES2022 only; imports core + content
│  ├─ tsconfig.json              lib ["ES2022"], types [], composite
│  ├─ index.ts                   public API: createGame, apply, check, tick, runTicks, snapshot, hashState
│  ├─ types/{world,profile,ids,commands,events,reasons}.ts
│  ├─ rng.ts
│  ├─ create.ts                  newProfile, newWorld(profile, opts)
│  ├─ derived/{index,topology,mods,grid,power}.ts
│  ├─ pipeline.ts                PIPELINE: readonly System[] in rule-6 order
│  ├─ systems/{power,heat,failures,contracts,ddos,studio/{dev,live,rivals,awards,calendar,trend},costs/{energy,sites,loan},stats/{history,discoveries,achievements,endstates},timers/{countdowns,maintenance,automation},events/{random,ddosSchedule,story}}.ts
│  ├─ ops/{build,servers,racks,cables,contracts,studio,sites,bank,progression,company,rebirth,upgrades}.ts     mutators shared by commands and autopilots
│  ├─ commands/{index,registry}.ts + one file per group mirroring ops/                check + run per command
│  ├─ queries/{prices,availability,goals,studio,energy,sites,contracts}.ts            read-only helpers for UI, bot, validators
│  └─ hash.ts                    FNV-1a over a canonical walk of World + Profile
├─ app/                          browser shell; lib DOM
│  ├─ tsconfig.json
│  ├─ main.tsx                   bootstrap only
│  ├─ store.ts                   Store: world, profile, rev signal, dispatch, event bus, command log
│  ├─ loop.ts                    accumulator + rAF
│  ├─ input/{keys,pointer,camera,tools}.ts
│  ├─ view/state.ts              ViewState signals (selection, tab, tool, overlay, screen, confirm: string | null)
│  ├─ vm/{topbar,objective,alerts,feed,dock,inspector,studio,gigs,company,network,screens,handbook,tutorial}.ts   pure
│  ├─ ui/{App,TopBar,Objective,Alerts,Feed,Dock,Tabs,Inspector,Studio,Gigs,Company,Network,ConfirmButton}.tsx
│  ├─ ui/screens/{Menu,Briefing,GameOver,Win,Rebirth,SkillTree,Handbook,SaveSlots,ErrorCard}.tsx
│  ├─ ui/tutorial/{Coach,steps}.tsx
│  ├─ canvas/{renderer,camera,layers/{static,entities,overlay,fx},art/{palette,floor,walls,decor,entities/*,eras},map,particles,motion,cinematic}.ts
│  ├─ audio/{engine,sounds}.ts
│  ├─ text/{en,format,handbook}.ts   t(code, params), money / number / clock formatting, Handbook prose
│  ├─ persist/{envelope,validate,migrate,legacy/{v1-v12,adapter},store-idb,store-local,files,autosave}.ts
│  ├─ diag/{log,errors,perf}.ts
│  ├─ debug/{panel,scenarios}.tsx   DEV only (dynamic import)
│  └─ styles/{base,topbar,stage,side,screens,tutorial}.css
├─ electron/{main.cjs,icon-art.cjs,make-icon.cjs}
├─ tools/
│  ├─ bot/{run,cli,report,baseline.json,policy/{build,power,cooling,studio,liveops,sites,contracts,progression,rebirth}.ts}
│  └─ replay.ts                  replays an exported command log, prints the state hash per day
├─ tests/
│  ├─ core/**                    one file per system and command group
│  ├─ vm/**                      view-model selectors
│  ├─ persist/**                 envelope, validation, migrations, fixtures/v1…v12.json
│  ├─ golden/{traces/*.json,golden.test.ts}
│  ├─ e2e/smoke.spec.ts          Playwright against the one-file build
│  └─ helpers.ts
└─ docs/{ARCHITECTURE.md,design/*,history/*,adr/0001-…}
```

## 2.5 Data models and interface contracts

### State

```ts
// core/types/profile.ts — survives companies; wiped only by "Delete save"
interface Profile {
  runs: number; founderPoints: number; perks: Record<PerkId, number>;
  totalLifetime: number; fastest1MTicks: number | null; wonEver: boolean;
  achievements: AchievementId[]; serviced: number; locations: LocationId[];
  onboarding: { tutorialStep: TutorialStepId | null; briefingsSeen: EraId[]; winShown: boolean };
}

// core/types/world.ts — one company
interface World {
  seed: number; tick: number; speed: 0 | 1 | 2 | 4;
  status: 'running' | 'bankrupt' | 'sold';            // replaces flags.gameOver / betweenRuns
  rng: { main: RngState; ddos: RngState; wear: RngState; studio: RngState; story: RngState };
  location: LocationId; era: EraId;                    // was `tier`
  cash: number; lifetimeEarnings: number; reputation: number; negativeCashTicks: number;
  room: { cols: number; rows: number; expansions: number; temps: number[] };
  entities: Record<number, Entity>;                    // keyed by id; iterate via derived.order (ascending id)
  cables: Record<number, Cable>;
  nextId: number;
  power: { draw: number; capacity: number; overloaded: boolean; fuseTicks: number };
  contracts: { offers: Offer[]; refreshAt: number; active: Contract[]; completed: number;
               day: { allServed: boolean; hadContract: boolean } };
  studio: Studio;                                      // projects, games, past, fans, trend, xp, releases, rivals, year, awards
  ddos: { nextAt: number; incoming: DdosIncoming | null; active: DdosActive | null; attacks: number; repelled: number };
  energy: { stored: number; last: { gridW: number; solarW: number; batteryW: number; priceMult: number; bill: number }; saved: number };
  wear: { failures: number };
  bank: { loan: Loan | null; repaid: number };
  progress: { tech: TechId[]; patents: TechId[]; exp: Record<ExpId, number>; upgrades: Record<UpgradeId, number> };
  company: { flagship: number | null; firstPlayer: string; course: Course | null; courseSetAt: number;
             autopilots: Record<AutopilotId, boolean> };
  sites: Site[];
  story: { moments: MomentId[]; call: { id: CallId; until: number } | null; answers: Record<CallId, string>; nextCallAt: number };
  events: { nextAt: number; active: ActiveEvent[] };
  stats: { incomeHistory: number[]; uptimeHistory: boolean[]; income: { contracts: number; games: number } };
  throttle: Record<ThrottleId, number>;                // last tick a throttled notice fired (overload, heat, wear)
  debug: { unlockAll: boolean };
  rev: { topology: number; layout: number; mods: number };   // bumped by ops; never read by game rules
}
```

`Entity`, `Server`, `Cable`, `Contract`, `Offer`, `Project`, `LiveGame`, `RivalGame`, `Award`, `Site`, `PastGame`, `Task`, `Loan`, `ServerBuild` keep their current fields (`src/state.ts`). Dropped: `flags.tipsDismissed`, `flags.hints`, `flags.hintsDismissed`, `flags.guidesSeen`, `flags.guidesOff`, `events.log` (the app keeps the feed history), `saveVersion` (moves to the envelope).

### Derived cache (never saved)

```ts
interface Derived {
  order: number[];                                  // entity ids ascending
  byTile: Int32Array;                               // cols × rows → entity id or 0
  holders: number[];                                // racks and shelves
  servers: PlacedRef[];                             // { rackId, slot, id } ascending id
  clusters: Cluster[]; clusterOf: Map<number, number>;
  taskCluster: Map<string, number>;                 // "dev:12" → main cluster id
  mods: Mods;
}
derive(world, profile): Derived   // memoised: topology on rev.topology, tile index on rev.layout, mods on rev.mods
```

Cluster diameter: double BFS is exact only on trees; clusters can contain cycles, so keep all-pairs BFS but run it once per `rev.topology` change instead of per call.

### Commands

```ts
type Command =
  | { t: 'speed'; speed: 0 | 1 | 2 | 4 }
  | { t: 'place'; kind: EntityKind; x: number; y: number }
  | { t: 'sell'; id: number }
  | { t: 'link'; a: number; b: number } | { t: 'cut'; cable: number }
  | { t: 'server.add'; rack: number; kind: ServerKind; slot?: number }
  | { t: 'server.sell'; rack: number; slot: number } | { t: 'server.repair'; rack: number; slot: number }
  | { t: 'rack.fill'; rack: number; kind: ServerKind } | { t: 'rack.expand'; rack: number }
  | { t: 'rack.build'; rack: number; slot: PartSlot; part: string } | { t: 'rack.service'; rack: number }
  | { t: 'repairAll' } | { t: 'serviceAll' } | { t: 'room.expand' }
  | { t: 'cluster.task'; cluster: number; task: Task | null }
  | { t: 'offer.accept'; offer: number } | { t: 'contract.cancel'; contract: number }
  | { t: 'game.start'; genre: Genre; size: GameSize; model: BizModel; sequelOf?: number }
  | { t: 'project.market'; project: number; campaign: CampaignId }
  | { t: 'project.release'; project: number } | { t: 'project.cancel'; project: number }
  | { t: 'content.start'; game: number; kind: 'dlc' | 'update' }
  | { t: 'event.start'; game: number } | { t: 'game.retire'; game: number }
  | { t: 'upgrade.buy'; id: UpgradeId } | { t: 'era.advance'; location?: LocationId }
  | { t: 'site.open'; location: LocationId } | { t: 'site.expand'; site: number }
  | { t: 'site.service'; site: number } | { t: 'site.host'; site: number; game: number | null }
  | { t: 'autopilot.set'; id: AutopilotId; on: boolean } | { t: 'course.set'; course: Course }
  | { t: 'call.answer'; choice: string }
  | { t: 'loan.take' } | { t: 'loan.repay' }
  | { t: 'company.sell' } | { t: 'company.found'; seed: number; location: LocationId } | { t: 'company.abandon'; seed: number }
  | { t: 'perk.buy'; id: PerkId }
  | { t: 'tutorial.set'; step: TutorialStepId | null } | { t: 'briefing.seen'; era: EraId } | { t: 'keepPlaying' }
  | { t: 'debug'; op: DebugOp };                     // rejected unless the host enables debug

interface CommandDef<C extends Command> {
  check(g: Game, c: C): Reason | null;               // read-only; drives disabled buttons, ghosts, tooltips
  run(g: Game, c: C, out: GameEvent[]): void;        // mutates; only called after check passes
}
```

Seeds for new companies are chosen by the shell and travel in the command, so the log is complete.

### Core API (`core/index.ts`)

```ts
interface Game { world: World; profile: Profile }
createGame(seed: number, profile?: Profile, opts?: { location?: LocationId }): Game
check(g: Game, c: Command): Reason | null
apply(g: Game, c: Command): { ok: true; events: GameEvent[] } | { ok: false; reason: Reason }
tick(g: Game): GameEvent[]                            // no-op unless world.status === 'running'
runTicks(g: Game, n: number): GameEvent[]
snapshot(g: Game): Game                               // structuredClone
hashState(g: Game): string                            // 8 hex chars
derive(g: Game): Derived
```

### Events and reasons

```ts
type Reason = { code: ReasonCode; [param: string]: string | number };
// ReasonCode: 'notRunning' | 'locked' | 'outOfRoom' | 'occupied' | 'noCash' | 'noSlot' | 'noPort' | 'tooFar'
//           | 'alreadyLinked' | 'slotsFull' | 'goalsUnmet' | 'cooldown' | 'needsParent' | … (one per current failure string)

type GameEvent =
  | { t: 'income'; rack: number; amount: number }
  | { t: 'server.failed'; rack: number; cause: 'heat' | 'wear' } | { t: 'server.worn'; rack: number; count: number }
  | { t: 'power.overload' } | { t: 'power.fuse' } | { t: 'heat.critical'; x: number; y: number }
  | { t: 'contract.completed' | 'contract.cancelled'; client: string; amount: number }
  | { t: 'offers.refreshed' } | { t: 'loan.repaid' }
  | { t: 'random'; kind: 'heatwave' | 'flicker' | 'spike'; absorbed?: boolean; client?: string }
  | { t: 'ddos.warned' | 'ddos.started' | 'ddos.ended'; strength: number; leaked?: boolean; worst?: number }
  | { t: 'game.released'; game: number; title: string; quality: number; overhyped: boolean }
  | { t: 'game.viral' | 'game.lag' | 'game.fading' | 'game.retired'; game: number; title: string }
  | { t: 'liveEvent.started' | 'liveEvent.ended'; game: number; name: string }
  | { t: 'holiday.soon' | 'holiday.started' | 'holiday.ended'; id: HolidayId }
  | { t: 'rival.announced' | 'rival.launched'; studio: number; title: string; genre: Genre }
  | { t: 'award'; year: number; result: Award['result']; title?: string; prize?: number }
  | { t: 'trend'; genre: Genre }
  | { t: 'breakthrough'; tech: TechId } | { t: 'era'; era: EraId } | { t: 'achievement'; id: AchievementId }
  | { t: 'moment'; id: MomentId; params: Record<string, string | number> }
  | { t: 'call.opened' | 'call.resolved'; id: CallId; choice?: string; byDefault?: boolean }
  | { t: 'site.worn'; site: number } | { t: 'autopilot.acted'; id: AutopilotId; command: Command['t'] }
  | { t: 'bankrupt' } | { t: 'won' };
```

`app/text/en.ts` exports `eventText: { [K in GameEvent['t']]: (e) => { level; title?; text } | null }` and `reasonText: Record<ReasonCode, (r) => string>`; both are exhaustive by type, so a new event without text fails `tsc`.

### Save envelope

```ts
interface SaveEnvelope {
  format: 'sft-save';
  schema: 13;                         // integer, bumped per migration
  app: string;                        // package.json version
  savedAt: string;                    // ISO time, shell only
  slot: string; name: string;
  summary: { era: EraId; day: number; cash: number; flagship: string | null };   // for the slot list, read without parsing the payload
  checksum: string;                   // FNV-1a 32 of JSON.stringify(payload)
  payload: { profile: Profile; world: World };
}
```

- IndexedDB `sft` v1: object store `saves`, key `${slot}:${generation}` where generation ∈ `auto-0…auto-2` (rotating) or `manual`; object store `kv` for `settings` and `lastSlot`.
- Load order: newest generation whose checksum and validation pass; a failed generation is reported, never deleted.
- Validation: `reconcile(fresh, loaded)` walks the fresh state's shape; a missing key takes the default, a wrong `typeof` or a non-finite number is a failure with its path. This replaces the eleven ad-hoc patches in `deserialize`.
- Migrations: `migrations: Record<number, (payload: unknown) => unknown>`, applied in a loop from `schema` to current; each has a fixture and a test.
- Legacy: `app/persist/legacy/v1-v12.ts` is today's `deserialize` chain moved verbatim with its tests; `adapter.ts` maps a v12 `GameState` to `{ profile, world }`. `localStorage['sft.save.v1']` is read once, imported to slot `main`, and **left in place**.
- Export: download `ServerFarmTycoon-<slot>-<day>.sftsave` (the envelope as JSON). Import: file picker → size cap → parse → checksum → migrate → reconcile → new slot.
- Settings (`kv:settings`): `{ audio: { master, sfx, ambience, muted }, reducedMotion: boolean | 'system', lastSpeed: 1|2|4 }`; imports the old `sft.audio` key once.

### Store contract (`app/store.ts`)

```ts
interface Store {
  game: Game;                         // owned; never handed to code that mutates outside core
  rev: Signal<number>;                // +1 after every successful apply and every tick batch
  dispatch(c: Command): Reason | null;   // logs { tick, c }, applies, routes events
  on(listener: (events: GameEvent[]) => void): () => void;
  log: { tick: number; c: Command }[];   // ring, 5,000 entries
  replace(game: Game): void;          // load / new profile
}
```

View-models are `(game, derived, view) => PlainData` and may call `check()` for button states.

---

# Part 3 — Step-by-Step Implementation Plan

**Strategy.** Build the new tree (`content/`, `core/`, `app/`, `tools/bot/`) beside `src/` on branch `rebuild/v3`; `src/` keeps building and shipping until cutover. Correctness is proven by **parity**: an adapter converts between the old `GameState` and the new `Game`, each ported system is compared with its original on the same inputs, and whole-game golden traces recorded from today's code must be reproduced exactly (same RNG draws in the same order). Old code is deleted only after a release has shipped on the new one.

**Process rules that still apply.** One milestone per commit (`M56: …` onward); `AGENT.md` gets decision **V16** (this rebuild) only after the owner approves it, plus an ADR per principle in 2.1; tick order unchanged; the spec is not edited; nothing is tagged or published without the owner's OK. A rebuild changes no gameplay: any behaviour difference found by parity is a bug in the port unless logged as a decision.

Each step lists: **Objective · Files · Spec · Verify · Rollback.**

## Phase 0 — Baseline and safety net

**0.1 Freeze a baseline**
- Objective: a known-good point to compare against and return to.
- Files: none changed; branch `rebuild/v3` from `master`; local tag `pre-rebuild` (not pushed).
- Spec: run `npm ci`, `npm test`, `npm run build`, `npm run sim -- --seeds 6 --days 400`; record test count, build size and bot medians in `docs/history/rebuild-baseline.md`.
- Verify: tests green; numbers match `AGENT.md` (441 tests; $1M ≈ 1.7–1.8 h). Any mismatch is fixed on `master` first.
- Rollback: delete the branch; nothing else changed.

**0.2 Finish the read-through**
- Objective: close the gap stated in Context before designing against assumptions.
- Files: read in full `src/actions.ts`, `entities.ts`, `handbook.ts`, `tutorial.ts`, `debug.ts`, every `src/sim/*` and `src/render/*` not yet read in full, `style.css`, all tests, `docs/design/*`; append corrections to §1.2/§1.3 of `docs/ARCHITECTURE.md` (this document, moved into the repo).
- Verify: every failure string in `actions.ts` and every `text:` literal in `sim/` is listed in a table `docs/rebuild/strings.md` (source for `ReasonCode` and `GameEvent`).
- Rollback: documentation only.

**0.3 Record golden traces from the current code**
- Objective: an executable definition of "same game".
- Files: `tools/golden-record.ts` (new, imports `src/` only), `tests/golden/traces/{seed}-{scenario}.json`.
- Spec: scenarios `bot-400d` (the balance bot, seeds 1–6), `bot-rebirth` (`--runs 3 --rebirthAt 300000 --days 600`, seeds 1–2), `bot-loans`, `bot-noEnergy`, `bot-location-{nordic,desert,metro}`, `idle-30d` (no input). The recorder wraps every action call and `tick` to log `{ tick, action, args }` and, at each day boundary, a digest: `tick, cash (rounded 1e-6), lifetimeEarnings, reputation, tier, entity count, server count by status, sum(temps), rng words of all five streams, studio.fans, players total, exp, sites.length`. Trace = action log + digests.
- Verify: recording twice yields byte-identical files (`git diff --exit-code`).
- Rollback: delete the new files.

**0.4 CI on the current code**
- Objective: the gate exists before the rewrite starts.
- Files: `.github/workflows/ci.yml` (Node 22, `npm ci`, `npm run build`, `npm test`, `npm run sim -- --seeds 2 --days 120`).
- Verify: green run on `rebuild/v3` and on `master`.
- Rollback: delete the workflow file.

## Phase 1 — Foundations

**1.1 Workspace and compiler boundaries**
- Objective: layers the compiler enforces.
- Files: `tsconfig.base.json`, root `tsconfig.json` (references), `content/tsconfig.json`, `core/tsconfig.json` (`lib: ["ES2022"]`, `types: []`), `app/tsconfig.json` (DOM, `jsx: "react-jsx"`, `jsxImportSource: "preact"`), `tools/tsconfig.json`, `tests/tsconfig.json`; `package.json` scripts `typecheck: tsc -b`, `check: npm run typecheck && npm run lint && npm test && npm run build`. The legacy `src/` keeps its own `tsconfig.legacy.json`.
- Spec: add `noUncheckedIndexedAccess` (already implied by the `!` usage in `heat.ts`), keep `verbatimModuleSyntax`.
- Verify: a scratch file `core/_probe.ts` containing `document.title` fails `tsc -b`; delete the probe.
- Rollback: revert the commit; `src/` build is untouched.

**1.2 Lint rules**
- Objective: rules 1–3 of `CLAUDE.md` as errors.
- Files: `eslint.config.js`; devDeps `eslint`, `typescript-eslint`.
- Spec: for `core/**` and `content/**`: `no-restricted-globals` (`window, document, localStorage, performance, Date, requestAnimationFrame, navigator`), `no-restricted-properties` (`Math.random`), `no-restricted-imports` (patterns `**/app/**`, `**/tools/**`, `preact*`); for `content/**` also forbid `**/core/systems/**`, `**/core/ops/**`; for `app/vm/**` forbid DOM globals; `@typescript-eslint/no-explicit-any`, `no-non-null-assertion` (warn), `@typescript-eslint/no-magic-numbers` in `core/**` with `ignore: [-1, 0, 1]`.
- Verify: `npm run lint` passes on empty layers; probe violations fail.
- Rollback: remove the config.

**1.3 Content: balance and catalogue**
- Objective: tunables and id lists with no behaviour.
- Files: `content/balance/*.ts` (split of `src/balance.ts` by top-level key; `index.ts` re-exports one `BALANCE` with the same shape), `content/catalog.ts` (id arrays from `src/state.ts`), `content/skilltree.ts` (from `src/sim/skilltree.ts`), `content/balance/legacy.ts` (`legacyLicenceTier`, `v1Unlocks`, `legacyTierLifetime`, `v11MinEra`, `v11Free` — used only by `persist/legacy`).
- Verify: `tests/core/balance-parity.test.ts`: `expect(newBALANCE).toEqual(oldBALANCE)` (deep), id lists equal.
- Rollback: delete `content/`.

## Phase 2 — Core kernel

**2.1 Types, RNG, creation**
- Files: `core/types/*.ts`, `core/rng.ts` (copy of `src/rng.ts`), `core/create.ts`.
- Spec: `newWorld(profile, { seed, location, patents })` reproduces `createInitialState` + `foundStudio` exactly, including the order of RNG draws (`events.nextAt`, then `firstOffer`, two `generateOffer`).
- Verify: `tests/core/create.test.ts` compares with the adapter (2.2) for seeds 1–50 × 4 locations × perk sets {none, headStart, prefab+grid+seed+brand}.
- Rollback: delete files.

**2.2 Legacy adapter**
- Objective: the bridge parity and save import both rest on.
- Files: `app/persist/legacy/adapter.ts`: `fromLegacy(s: GameState): Game`, `toLegacy(g: Game): GameState`.
- Spec: field map per §2.5 (`tier → era`, `meta → profile`, `flags.tutorialStep` index → step id, `story.calls: 'id:choice'[] → answers`, entity array ↔ record, `lastOverloadToastTick / lastHeatToastTick / wear.lastToastTick → throttle`, `flags.gameOver / betweenRuns → status`).
- Verify: property test: for each golden trace's daily states (re-simulated with old code), `toLegacy(fromLegacy(s))` deep-equals `s` minus the dropped fields listed in §2.5.
- Rollback: delete file.

**2.3 Derived cache**
- Files: `core/derived/*.ts`; `core/ops/_rev.ts` (`touchTopology`, `touchLayout`, `touchMods`).
- Spec: `mods` ported from `modsWith` (same formulae); `clusters` ported from `sim/network.ts` with the same ordering (lowest rack id) so "main cluster" ties resolve identically.
- Verify: for every daily state of two golden traces: `derive(g).clusters` equals old `clusters(s)`, `derive(g).mods` equals old `mods(s)`. Cache test: no recomputation across 1,000 `derive` calls without a rev bump (counter exposed in test builds).
- Rollback: delete files.

**2.4 Command registry, events, pipeline skeleton, hash**
- Files: `core/commands/registry.ts`, `core/index.ts`, `core/pipeline.ts` (eight empty steps in rule-6 order), `core/hash.ts`.
- Spec: `apply` = status guard (`notRunning` for all but company / perk / tutorial / debug commands) → `check` → `run`; `tick` builds a `TickCtx { events, derived, cashAtStart, earnedAtStart, allServed, hadContracts }` and runs `PIPELINE`, then `world.tick += 1`. `mods` for the tick is read once at the start (today's rule: an era change applies next tick).
- Verify: `tick` on a fresh world only advances `tick`; `hashState` is stable across `snapshot`; unknown command type is a compile error (exhaustive `never`).
- Rollback: delete files.

## Phase 3 — Port the systems (tick order)

Shared method for every step: read the source file in full → port to `core/systems/…` reading from `ctx.derived`, replacing each toast with a typed event → port its test file to `tests/core/…` (numbers from `BALANCE`) → add `tests/parity/<system>.test.ts` that, for ≥ 200 sampled states from the golden traces, runs the old `step*(structuredClone(s), ctx)` and the new step on `fromLegacy(s)` and asserts `toLegacy(new) ≡ old` and that the event lists correspond (a table maps old toast text patterns to new event types). Rollback for every step: revert its commit; later steps do not depend on files outside their own directory plus `derived/`.

| Step | Source | Target | Points that must survive |
|---|---|---|---|
| 3.1 Power | `sim/power.ts` | `systems/power.ts`, `queries/power.ts` | P1, P2, N1, fuse only when a server draws, strain experience, throttle 6 ticks |
| 3.2 Heat, failures, wear | `sim/heat.ts` | `systems/heat.ts`, `systems/failures.ts` | H1, H2, wear on its own stream so the main stream is unchanged, events carry tile and cause |
| 3.3 Contracts | `sim/contracts.ts` | `systems/contracts.ts`, `queries/contracts.ts` | C1–C5, C7a, refresh convention, name generator draws |
| 3.4 DDoS note | `sim/ddos.ts` (`noteDdos`) | `systems/ddos.ts` | leak share, worst, sites exempt |
| 3.5 Studio | `sim/studio.ts`, `sim/calendar.ts` | `systems/studio/{trend,dev,live,rivals,awards,calendar}.ts`, `queries/studio.ts` | sub-step order inside `stepStudio` exactly as today; studio stream draw order; `shipProject` shared with the release command through `ops/studio.ts` |
| 3.6 Costs | `sim/economy.ts` (`stepCosts`), `sim/energy.ts`, `sim/sites.ts` | `systems/costs/{energy,sites,loan}.ts` | bill math, battery pool, solar order, site power in `energy.last.bill`, loan repayment from this tick's earnings |
| 3.7 Stats | `sim/economy.ts` (`stepStats`), `sim/progression.ts` (`stepDiscoveries`), `sim/achievements.ts` | `systems/stats/*.ts`, `queries/{goals,availability}.ts` | income window, uptime, R1, discoveries, achievements, bankruptcy at 48, win once |
| 3.8 Timers | `sim/timers.ts`, `sim/automation.ts` | `systems/timers/{countdowns,maintenance,automation}.ts` | T1; site wear before DDoS timer; crew after countdowns; autopilots last. **Automation is ported in 4.9**, after the commands exist; until then the step is a stub and parity for 3.8 uses states with no autopilot on |
| 3.9 Events | `sim/events.ts`, `sim/ddos.ts` (schedule), `sim/story.ts` | `systems/events/*.ts`, `content/story/*.ts` | E1–E3, DDoS warning timing, one moment a tick, call timeout and default; moment text moves to `app/text/en.ts` keyed by `MomentId` |

**3.10 Whole-tick parity**
- Objective: the pipeline as a whole equals `tick()`.
- Files: `tests/parity/tick.test.ts`.
- Spec: for each daily state in traces without autopilots: 24 old ticks vs 24 new ticks, compare digests.
- Verify: zero differences; `npm run check` green.

## Phase 4 — Commands

Method per group: read the action functions in full → write `core/ops/<group>.ts` mutators → `core/commands/<group>.ts` with `check` (from the `xError` function, returning `Reason`) and `run` → port the test file → parity test: replay every logged action of that group from the golden traces against old and new and compare resulting states and ok/fail outcome (failure text ↔ `ReasonCode` via `docs/rebuild/strings.md`). Rollback: revert the group's commit.

| Step | Commands | Source functions in `src/actions.ts` |
|---|---|---|
| 4.1 Build | `place, sell, room.expand, speed` | `placeEntity, placementError, sellEntity, sellValue, expandRoom, expandCost, setSpeed` |
| 4.2 Servers and racks | `server.*, rack.*, repairAll, serviceAll` | `addServer, fillRack, sellServer, expandRack, setRackBuild, repairServer, repairAll, serviceRack, serviceAll` |
| 4.3 Cables and clusters | `link, cut, cluster.task` | `linkNodes, cutCable, setClusterTask, assignCluster` |
| 4.4 Contracts | `offer.accept, contract.cancel` | `acceptOffer, cancelContract` |
| 4.5 Studio | `game.start, project.*, content.start, event.start, game.retire` | `startGame, marketProject, releaseProject, cancelProject, startContent, startEvent, retireGame, retireOnDraft` |
| 4.6 Progression | `upgrade.buy, era.advance, loan.*` | `buyUpgrade, advanceEra, takeLoan, repayLoan` (+ `enterNextEra`, `resizeRoom`) |
| 4.7 Sites and endgame | `site.*, autopilot.set, course.set, call.answer` | `openSite, expandSite, serviceSite, setSiteHost, setAutopilot, setCourse, answerCall` |
| 4.8 Company and profile | `company.*, perk.buy, tutorial.set, briefing.seen, keepPlaying, debug` | `sellCompany, foundCompany, abandonCompany, startNewCompany, buyPerk, setTutorialStep, completeTutorial, skipTutorial, restartTutorial, markBriefingSeen, keepPlaying, debug*` |
| 4.9 Automation | (system) | `sim/automation.ts`: each autopilot calls `check` then the `ops` mutator directly on the live world, emits `autopilot.acted` plus the op's events. Reserve and "one new project a tick" rules unchanged |

- Verify 4.9: full-tick parity on trace states with autopilots on (Global and Autonomy eras); perf test: 1,000 Autonomy-era ticks run ≥ 5× faster than the old `runTicks` on the same state (the clone removal should show; the threshold is a regression guard, not a target).

## Phase 5 — Tools

**5.1 Bot on the new core**
- Files: `tools/bot/{run,cli,report}.ts`, `tools/bot/policy/*.ts` (split of `playCompany` by concern, same decision order), `package.json` `sim` script.
- Spec: identical CLI flags; policy reads `derive()` and `check()`; emits text table plus `report.json`.
- Verify: **golden test** `tests/golden/golden.test.ts`: the new bot on the new core reproduces every digest of every trace from 0.3. Then `baseline.json` is written from the report.
- Rollback: `npm run sim` still points at `tools/balance-sim.ts` until this passes.

**5.2 Replay tool**
- Files: `tools/replay.ts`.
- Spec: input = an exported bug report or `.sftsave` + command log; replays through `apply`/`tick`; prints the hash per day.
- Verify: replaying a trace's action log reproduces its digests.

**5.3 CI extension**
- Files: `.github/workflows/ci.yml`.
- Spec: add `npm run lint`, `tsc -b`, golden test, bot smoke (`--seeds 3 --days 200`) compared with `baseline.json` (tolerances: time to $1M ±10%, bankruptcies = 0, electricity share ±3 points).
- Verify: CI green; an intentional `BALANCE.power.electricityPerW × 2` on a scratch branch fails the bot check.

## Phase 6 — Persistence

**6.1 Envelope, checksum, validation**
- Files: `app/persist/{envelope,validate}.ts`, `tests/persist/{envelope,validate}.test.ts`.
- Spec: per §2.5. `reconcile` returns `{ ok, value, fixes: string[] } | { ok: false, path, problem }`.
- Verify: round trip of every golden daily state; fuzz test (seeded): delete a random key → filled; set a random number to `NaN` / a random object to a string → rejected with its path; truncated JSON → `corrupt`; wrong checksum → `checksum`.

**6.2 Legacy import**
- Files: `app/persist/legacy/v1-v12.ts` (moved `deserialize` + migrations), `tests/persist/fixtures/v1…v12.json`, `tests/persist/legacy.test.ts` (ported `tests/save.test.ts`).
- Spec: fixtures generated by checking out each `SAVE_VERSION` bump commit (found with `git log -S"SAVE_VERSION =" -- src/save.ts`), running its bot for 30 days and serialising; where a historical commit cannot produce one, build the fixture from the `V*State` types in `save.ts` and say so in the fixture's header comment.
- Verify: each fixture → old chain → `fromLegacy` → `reconcile` ok → 240 ticks without throwing; SV14 cases asserted (v11 tier-1 save lands in the Garage with Fan Wall and PDU tech).
- Rollback: old `src/save.ts` untouched.

**6.3 Stores, autosave, files**
- Files: `app/persist/{store-idb,store-local,autosave,files,migrate}.ts`.
- Spec: `SaveStore { list(), load(slot), save(slot, env, gen), remove(slot) }`; autosave every 30 s of running time, on `visibilitychange: hidden`, on `pagehide`, after `bankrupt` / `won` / `era` events; rotation `auto-0 → auto-1 → auto-2`; a failed write raises a persistent alert pill ("Couldn't save: export your game") instead of failing silently; `pagehide` uses a synchronous `localStorage` write of the envelope as a last-chance copy (IndexedDB may not flush on unload).
- Verify: Vitest with `fake-indexeddb` (devDep): rotation, newest-valid selection, corrupt newest falls back to previous and reports; quota error path sets the alert.
- Rollback: feature is unused until Phase 7 wires it.

## Phase 7 — App shell

**7.1 Store and loop**
- Files: `app/store.ts`, `app/loop.ts`, `app/main.tsx`, `index.html` (entry `/app/main.tsx`; the legacy entry moves to `legacy.html` → `/src/main.ts` so both run under `npm run dev`).
- Spec: accumulator from `src/loop.ts`; ticks batch per frame, then one `rev` bump; modal screens stop ticking; event bus fan-out to feed, fx and audio.
- Verify: `tests/app/loop.test.ts` (ported `advance` tests); manual: `/` shows an empty stage, `/legacy.html` is the old game.
- Rollback: `index.html` entry points back at `/src/main.ts`.

**7.2 Text catalogue**
- Files: `app/text/{en,format,handbook}.ts`.
- Spec: every `ReasonCode` and `GameEvent['t']` mapped; wording taken verbatim from `docs/rebuild/strings.md`; labels and blurbs moved from `src/entities.ts`; Handbook chapters from `src/handbook.ts` rebuilt as functions of `BALANCE`.
- Verify: `tsc` exhaustiveness; ported `tests/handbook.test.ts` coverage test (every building, upgrade, part, skill, location, client type, tech has text).

**7.3 Input**
- Files: `app/input/{keys,pointer,camera,tools}.ts`, `app/view/state.ts`.
- Spec: one keymap table `{ key, when, run }` (drives the Handbook's controls page too); tools as a small state machine `idle | build(kind) | cable(from?)` with the Esc ladder from `input.ts`; a single `confirm: string | null` replaces the nine confirm flags.
- Verify: `tests/app/keys.test.ts` (keymap resolution, Esc ladder, modifier keys left to the browser).

**7.4 Diagnostics**
- Files: `app/diag/{log,errors,perf}.ts`, `app/ui/screens/ErrorCard.tsx`.
- Verify: throwing inside a DEV-only test command shows the card; the copied report replays with `tools/replay.ts` to the same hash.

## Phase 8 — UI

Method per panel: read the legacy render file in full → write the view-model (`app/vm/x.ts`, pure, with tests built from `fromLegacy` states) → write the component → compare side by side with `/legacy.html` on the same imported save at 1280×720 and 1920×1080. Rollback: components are additive; `App.tsx` mounts only finished panels.

| Step | Legacy source | Target |
|---|---|---|
| 8.1 Shell | `index.html`, `render/ui.ts`, `style.css` | `App.tsx`, `Tabs.tsx`, `ConfirmButton.tsx`, `styles/*`, `[data-era]` accents |
| 8.2 HUD | `render/hud.ts` | `TopBar`, `Objective`, `Alerts` (each pill = a `Command`), `Feed` (driven by events through `eventText`) |
| 8.3 Dock | `render/dock.ts` | `Dock.tsx`, `vm/dock.ts` (only usable tech, one breakthrough slot, hotkeys from the keymap) |
| 8.4 Inspector | `render/inspector.ts` | `Inspector.tsx` |
| 8.5 Studio | `render/studio.ts` | `Studio.tsx`, new-game form state in `view/state.ts` |
| 8.6 Gigs | `render/gigs.ts` | `Gigs.tsx` |
| 8.7 Company | `render/company.ts`, `render/history.ts` | `Company.tsx` (Progress, Improve, Stats; charts on a small canvas), history sampler subscribed to ticks |
| 8.8 Network tab | `render/network.ts` (panel half) | `Network.tsx` |
| 8.9 Screens | `render/screens.ts` | `screens/*` incl. save slots, export / import, era briefings, win, game over, rebirth, skill tree |
| 8.10 Handbook | `render/handbook.ts` | `screens/Handbook.tsx` |
| 8.11 Tutorial | `render/tutorial.ts`, `render/coach.ts`, `src/tutorial.ts` | `ui/tutorial/*`, `content/tutorial.ts`; steps complete on `GameEvent` / command type, not on polling |
| 8.12 Debug | `src/debug.ts` | `app/debug/*` (dynamic import behind `import.meta.env.DEV`), `window.__game = store` |

- Verify (phase): `tests/vm/**` green; `tests/e2e/smoke.spec.ts` (Playwright, added here) plays the tutorial to the end on the built one-file HTML, then: place a shelf, add a tower, unpause, run 48 ticks via `__game`, save, reload, state hash unchanged. Keyboard: every button reachable with Tab and activated with Enter/Space. DOM renders/s near 0 while paused (perf HUD).

## Phase 9 — Canvas and audio

**9.1 Renderer core and static layer** — `app/canvas/{renderer,camera,layers/static}.ts`, `art/{palette,floor,walls,decor,eras}.ts` from `render/canvas.ts` + `render/art.ts`. Static layer redraws only when `(cols, rows, era, location, dpr)` changes. Verify: pixel comparison with legacy at zoom 1 for each era (Playwright screenshot diff ≤ 0.5% of pixels); frame time on a 30-column full room ≤ 4 ms.

**9.2 Entities and overlays** — `layers/{entities,overlay}.ts`, `art/entities/*` (one file per kind), heat and power overlays, cables, ghost (colour from `check({t:'place'…})`), selection, cable tool preview. Verify: screenshot diffs per overlay; ghost reason tooltip equals `reasonText`.

**9.3 FX, map, cinematics** — `layers/fx.ts`, `particles.ts` as an instance owned by the renderer (no module singleton), floaters from `income` events (throttle from `BALANCE.ui`), flashes, `map.ts` (Network map), `cinematic.ts`, reduced motion. Verify: rebirth flow end to end in the preview; skip keys work.

**9.4 Audio** — `app/audio/{engine,sounds}.ts`; `sounds.ts` is `Partial<Record<GameEvent['t'], SoundId>>` plus the ambience rule from `main.ts`. Verify: ported `tests/sounds.test.ts`; settings migrate from `sft.audio`.

## Phase 10 — Packaging and release pipeline

**10.1 One-file build and CSP** — `build/single-file.ts` (inline, then insert `<meta http-equiv="Content-Security-Policy">` with the script's sha256), `build/pack.ts`. Verify: `dist/index.html` opens from `file://` in Chrome, Edge and Firefox with no console CSP violations; file size reported in CI (alert if > 700 KB: decision SZ1 moved the line from 600 KB in V22).

**10.2 Desktop** — `electron/main.cjs` unchanged except the `files` list; `package.json` version set to the game version. Verify: `npm run app`; `npm run build:exe`; a save made in the browser build imports through the file dialog.

**10.3 Release workflow** — `.github/workflows/release.yml`: on tag `v*` → `npm ci && npm run check` → build html, zip, exe → `gh release create --draft` with the three assets and the changelog section for that version. README download link → `releases/latest`. Verify: push a throwaway tag `v0.0.0-rc.test` **only with the owner's OK**; confirm a draft appears; delete the draft and tag. Rollback: delete the workflow; `tools/publish-releases.sh` still exists until Phase 12.

## Phase 11 — Data migration and cutover

**11.1 Save import on first run**
- Spec: on boot, if IndexedDB has no slot and `localStorage['sft.save.v1']` exists → legacy chain → adapter → reconcile → slot `main`, set `kv.importedLegacyAt`. The old key is never written or removed by the new build. On failure: show "Your old save couldn't be converted" with **Download the old save** (raw JSON) and **Open the classic version**.
- Verify: the 12 fixtures plus the owner's real save (copied from the preview and from `%APPDATA%\Server Farm Tycoon`) import and play 10 game days; era, cash, room and studio match the classic build side by side.
- Rollback: the classic build reads the untouched key.

**11.2 Release candidate with both engines**
- Spec: ship `ServerFarmTycoon.html` (new) and `ServerFarmTycoon-classic.html` (the last `src/` build) in one draft release, version `3.0.0-rc.1`. In-game menu: "Report a problem" (copy bug report).
- Verify: full `npm run check`; e2e smoke; bot baseline; the owner's playtest list: tutorial, an era move, a rebirth, export / import, 30 minutes at 4× in Autonomy with the perf HUD under budget.
- Rollback: mark the classic file as the recommended download; no data loss because saves were copied, not moved.

**11.3 Cutover**
- Spec: after the owner's OK, tag `v3.0.0`; `index.html` is the only entry; `legacy.html` removed from the build but `src/` stays in the repo for one release.
- Verify: release workflow draft → owner publishes.
- Rollback: re-point `index.html` at `/src/main.ts` and tag a patch release; saves written by v3 stay in IndexedDB and are picked up again later.

## Phase 12 — Decommission

**12.1 Remove the old tree** — (Decision 1, V21's M93, already deleted `tools/balance-sim.ts`, `tools/golden-record.ts`, `tools/legacy-fixtures.ts` and `tests/parity/**`.) Delete `src/`, `tools/balance-sim.ts`, `tools/golden-record.ts`, `tools/pack-game.mjs`, `tools/publish-releases.sh`, `tests/parity/**`, `tsconfig.legacy.json`, `legacy.html`, and the committed `ServerFarmTycoon.html` / `.zip` (add both to `.gitignore`). Keep: `app/persist/legacy/**` with its fixtures and tests (old saves must load indefinitely), `tests/golden/**` (re-recorded from the new bot as the determinism guard). History is **not** rewritten; the 14 MB stays unless the owner asks for a filter-repo. Verify: `npm run check`; `git grep "from '../src"` returns nothing. Rollback: `git revert` the deletion commit.

**12.2 Documentation** — `CLAUDE.md` (layout table, hard rules restated against the new layers: rule 1 → "enforced by `core/tsconfig.json`", rule 5 → "input goes through commands", UI framework line updated), `AGENT.md` (status, V16, gotchas that no longer apply removed: pointerdown, 350 ms guard, `setHTML`), `DESIGN.md` §1–§5 replaced by `docs/ARCHITECTURE.md`, `HANDOFF.md` refreshed, `README.md` controls and download link, ADRs 0001–0009 (one per principle in 2.1). Verify: every path named in `CLAUDE.md`'s "Where things go" table exists.

**12.3 Post-cutover watch** — for the next two versions, every bug report is replayed with `tools/replay.ts` before fixing and gets a regression test from its command log.

## Phase 13 — v3.1 Alive and Shady (after cutover, planned)

Spec: `docs/design/26-alive-and-shady.md` (decision V17). Layer A (alive: tenants, rack lights, session flow, timeline; render-only) is milestones A1–A3; Layer B (grey ventures, Notoriety, consequences, counters) is B1–B4 and needs a tick-order decision (`stepVentures`), a save schema bump and new golden traces first. Hard check: a game that never opens a venture must hash identically to the pre-v3.1 trace. Hooks Phases 8 and 9 leave open: catalog-driven dock and inspector rows, a single `tenantOf(entity)` for the entity layer, a stream-along-a-path FX helper, and a milestone list in the history sampler. Ends with the user's playtest.

---

## Verification summary (end to end)

```bash
npm run check                         # tsc -b, eslint, vitest (core, vm, persist, golden), vite build
npm run sim -- --seeds 6 --days 400   # bot report vs tools/bot/baseline.json
npx playwright test                   # e2e smoke on dist/index.html
npm run app                           # desktop shell
```
Browser checks use preview config `game` (port 5174) and `window.__game` (DEV), backing up and restoring the preview's saves as `AGENT.md` requires.

## Assumptions

1. Scale: one room up to ~30 columns, a few hundred entities, tens of games and sites. No requirement for offline progress, multiplayer, cloud saves or mobile.
2. Targets: current Chrome, Edge, Firefox, Safari on desktop; Windows x64 for the exe. No budget for code signing.
3. Gameplay is frozen during the rebuild; balance values and rules port unchanged. The first gameplay change after cutover is v3.1 "Alive and Shady" (Phase 13, `docs/design/26-alive-and-shady.md`).
4. Downtime tolerance is irrelevant (offline game); the constraint is "no player loses a save".
5. English only for now; the text catalogue makes a second language possible without a design change.
6. Work is done by agents in milestones with the owner playtesting at the end; estimated 14–18 milestones (M56–M73).

## Clarifying questions

- **Q1. Timing.** v2.0 is waiting on your playtest. Should the rebuild wait for that feedback (recommended: gameplay changes are cheaper before the port than during it), or start now with gameplay frozen?
- **Q2. UI library.** The plan adopts Preact + signals (~5 KB), which reverses the "no UI framework" line in `CLAUDE.md`. Accept, or keep zero dependencies with the hand-written patcher fallback?
- **Q3. Old saves.** Must every version v1–v12 keep loading (planned), or is v12-only acceptable? v12-only removes step 6.2's fixture work.
- **Q4. Git artefacts.** OK to stop committing `ServerFarmTycoon.html` / `.zip` and point the README at GitHub Releases? Leave history as is, or shrink it with a history rewrite (needs a force push)?
- **Q5. CI and draft releases.** OK to add GitHub Actions on the private repo (uses Actions minutes) and have tags create *draft* releases that you publish?
- **Q6. Scope.** Is a full rebuild what you want, or should the same end state be reached in place (same phases, applied to `src/` module by module, no parallel tree)? The parallel tree costs more milestones but never leaves the game unshippable.
