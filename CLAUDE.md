# CLAUDE.md — Server Farm Tycoon

A 2D top-down data-centre tycoon about automation, for desktop browsers: six eras from a tower PC in the basement to a data centre that runs itself; racks, servers, power, heat, hosting clients (your friend's MMO first), DDoS, remote sites, scripts you learn by doing their chores and level up, upgrades, rebirth (V22, `docs/design/28-automation.md`). Standalone project; it shares no code with the rest of the workspace.

## What to read (keep context small)

1. **`AGENT.md`** — always, first. Status, next steps, decisions in force, gotchas. Short on purpose.
2. **`DESIGN.md`** — §1–§5 (architecture, types, tick pipeline, actions) when you touch the sim or actions. Its index points to one file per later system under `docs/design/`; open only the one you're changing.
3. **`SKILL.md`** — only before spawning a subagent (model and effort per task).
4. **`SERVER_FARM_TYCOON_SPEC.md`** — only for questions about base v0.1 behaviour. Never edit it; record deviations as decisions in `AGENT.md`.
5. **`docs/history/`** — full decision log, changelog, milestone list. Only when you need the reasoning behind an old decision.

Precedence when they disagree: **user in chat > user-approved decisions in AGENT.md > spec > agent decisions / DESIGN > this file.** Then fix the file that was wrong.

Current values always come from `src/balance.ts`; numbers in design docs may be historical.

## Commands

```bash
npm install          # first time
npm run dev          # Vite dev server (preview config "game", port 5174)
npm test             # Vitest (must pass before every commit)
npm run build        # tsc --noEmit + vite build (must pass before every commit)
npm run sim          # headless balance bot; flags in AGENT.md › Balance
npm run build:game   # one-file download: ServerFarmTycoon.html + .zip (local build, not committed)
npm run app          # the game in an Electron desktop window
npm run build:exe    # portable Windows app: release/ServerFarmTycoon.exe (not committed)
npm run lint         # ESLint on content/, core/, app/ (first: npm run lint:setup)
npm run check        # lint + tests + typecheck + build: the gate for the v3 rebuild
npm run golden:check # re-record the golden traces from the core bot and compare (~1 min)
```

**v3 rebuild in progress (AGENT.md V16, `docs/ARCHITECTURE.md`).** On `master` (one branch since V20; the rebuild began on `rebuild/v3`) a new tree is built beside `src/`: `content/` (data, the leaf), `core/` (pure sim: commands in, typed events out), `app/` (browser shell, Preact). `src/` is frozen as the classic build (`/legacy.html`) since Decision 1 (V21's M93; the local tag `parity-end` marks the last commit the two trees played the same game): gameplay changes land in the new tree only, and the golden traces (recorded from the core bot by `tools/bot/golden.ts`) are re-recorded in the milestone that changes the game. The hard rules below apply to both trees; in the new one the compiler (`tsc -b`, per-layer `lib`) and ESLint enforce rules 1–3. **V24, an incremental tycoon in a console look** (`docs/design/30-console.md` and `31-incremental.md`, DESIGN §30–§31), now decides the order of work: Part A (M116–M120) restyles the app in a modern dark console with vector art, and Part B (M121–M131) makes the game an incremental, with an AI lab where you train and publish your own LLMs (M127–M128, `docs/design/32-ai-lab.md`, DESIGN §32). The Windows 98 desktop (V21, DESIGN §27) is being replaced.

Stack: Vite + TypeScript (strict), Canvas 2D, Vitest; `electron/` wraps the one-file build as a desktop app (shell only, no game code). No UI framework, no backend, saves in `localStorage`, no external art or audio files.

## Hard rules (break one and the change is rejected)

1. **The core is pure.** No `document`, `window`, `canvas`, `localStorage`, `performance`, `Date` or `requestAnimationFrame` in `src/sim/`, `state.ts`, `balance.ts`, `rng.ts`, `entities.ts`, `actions.ts` or `tutorial.ts`. State in, new state out; it runs under Node for tests and `npm run sim`.
2. **No `Math.random()` anywhere.** Randomness goes through `src/rng.ts` with its state in `GameState`. Same seed + same inputs = same game.
3. **No magic numbers outside `src/balance.ts`.** Exceptions: layout pixels, colours and voice shapes in `render/`, the values 0, 1 and −1, and named unit conversions.
4. **Fixed timestep.** The sim advances only through `tick(state)` on an accumulator (1/2/4 ticks per second). Rendering never mutates sim state.
5. **Input goes through actions.** `input.ts`, `ui.ts` and the render layer call pure actions (`placeEntity`, `addServer`, …) that validate and return `{ ok, state }` or a reason.
6. **Tick order** (spec §6, DESIGN §4): power → heat → failures → compute & contracts → running costs → stats → timers → events. Don't reorder without a decision in `AGENT.md`.
7. **Never change the design silently.** If something is unclear or painful, propose a simpler option to the user and log the answer in `AGENT.md`.

## Workflow

- Work in milestones (`M<n>`), one at a time. A version's milestones are built back to back, then the agent **stops for the user's playtest**.
- Every milestone ends with: `npm run build` and `npm test` passing; a short "what to try in the browser" list; `AGENT.md` updated (status, decisions) plus a line at the top of `docs/history/changelog.md`; a commit `M<n>: <summary>`; pull, then push.
- New scope needs the user's OK (AGENT.md › How the user works). Never tag, release or publish without it.
- Browser-visible changes get checked in the preview (`window.__game`; see the AGENT.md gotchas).

## Testing

- Tests live in `tests/` and import only pure modules (`sim/`, `actions`, `state`, `balance`, `rng`, `entities`, `tutorial`, `save` serialisation, `render/sounds`).
- Build states with `tests/helpers.ts` (`stateWith({ racks, servers, cash, seed, tier })`, `deepFreeze`). Take tunable numbers from `BALANCE`, never literals.
- Deterministic: fixed seeds, no real time. Add a regression test with every bug fix.

## Code style

- TypeScript strict. No `any`; no non-null `!` without a comment saying why.
- `GameState` is plain JSON (no classes, `Map`s or functions), so saving is `JSON.stringify`.
- Each sim system exports `step<System>(draft, ctx)`, mutating the draft `tick()` cloned and pushing UI events onto `ctx.events`. Actions never mutate their input.
- Entity IDs come from `state.nextId` and only increase ("newest first" = highest id).
- Comments explain *why* and cite `spec §n` / `DESIGN §n.m`. Debug code only behind `import.meta.env.DEV`.

## Where things go

| Change | File |
|---|---|
| A number | `src/balance.ts` |
| A state field | `src/state.ts`; bump `SAVE_VERSION` with a migration in `src/save.ts` if old saves break |
| A per-tick rule | `src/sim/<system>.ts`, wired in `src/sim/tick.ts` |
| A player action | `src/actions.ts` |
| Stats after upgrades, skills, location | `src/sim/modifiers.ts` (`mods(s)`) |
| Drawing | `src/render/canvas.ts`, `art.ts`, `particles.ts`, `motion.ts` |
| DOM shell / top bar, objective card, alerts, feed / build dock / side panels / full-screen screens | `src/render/ui.ts` / `hud.ts` / `dock.ts` / `inspector.ts`, `studio.ts`, `gigs.ts`, `company.ts`, `network.ts` / `screens.ts` (all in `src/render/`) |
| Sound | `src/render/audio.ts` (synth), `src/render/sounds.ts` (pure event mapping) |
| Tutorial and era briefings | `src/tutorial.ts` (pure steps), `src/render/tutorial.ts` (overlay), `src/render/screens.ts` (briefings) |
| Moments and Founder's Calls | `src/sim/story.ts` (numbers in `BALANCE.story`) |
| Clients (new tree, V22) | numbers in `content/balance/{contracts,clientTypes}.ts`; rules in `core/systems/{compute,contracts}.ts`, `core/queries/contracts.ts`, `core/commands/contracts.ts`; the program in `app/vm/gigs.ts`, `app/ui/programs/Clients.tsx` |
| Scripts (new tree, V22) | numbers in `content/balance/{scripts,automation}.ts`; rules in `core/systems/automation.ts` (runs in timers, learns in stats), `core/queries/automation.ts`, `core/commands/scripts.ts`; words in `app/text/labels.ts` (`SCRIPT_TEXT`); the program in `app/vm/automation.ts`, `app/ui/programs/Automation.tsx` |
| Achievements, moments and Calls (new tree) | conditions in `core/queries/achievements.ts`, `core/systems/story.ts`; words in `app/text/{achievements,story}.ts` (`tests/app/words.test.ts` keeps them complete and free of the retired studio's words) |
| Handbook text | `src/handbook.ts` (pure; a test fails if a feature has no text) |
| Keys, mouse | `src/input.ts` |
| Debug buttons (DEV) | `src/debug.ts` |
| Balance bot (core) | `tools/bot/` (`npm run sim`; golden traces: `tools/bot/golden.ts`) |
| Design notes for a new system | a new `docs/design/<nn>-<topic>.md`, listed in the DESIGN.md index |
