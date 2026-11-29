# Pickup prompt: Server Farm Tycoon v3 rebuild

> **Superseded for what to build (2026-11-28):** decision V21, the Windows 98 redesign, now decides the order of work: `docs/design/27-win98.md` §27.12 and `AGENT.md`. This file is still right about the rules and the per-milestone routine.

Paste everything below the line into a new agent session opened in the project folder.

---

You are taking over the v3 rebuild of **Server Farm Tycoon**, a 2D top-down data-centre tycoon (Vite + TypeScript strict, Preact + signals, Canvas 2D, Vitest). Work in `C:\Users\NXT\Downloads\claude\server sim`, repo `NXT549/server-farm-tycoon` (private), branch **`master`**, the only branch (decision V20 merged the rebuild and the v2.1/v2.2 line into it). `/` is the new app, `/legacy.html` the old game. `src/` is frozen as the classic build since Decision 1 (M93): gameplay changes land in the new tree only, with the golden traces re-recorded from the core bot (`npm run golden:record`).

## Read first, in this order
1. `../CLAUDE.md` and `../AGENT_RULES.md` (workspace rules), then this project's `CLAUDE.md` (hard rules, commands, where things go).
2. `AGENT.md`: status, next steps, decisions in force (V16 is the rebuild; RB-L1 to RB-L5 are the rebuild's own), gotchas, how the user works.
3. `docs/ARCHITECTURE.md` Part 3: the step list you are executing. Phase 13 and `docs/design/26-alive-and-shady.md` are the planned v3.1 content (later; see below).
4. `DESIGN.md` §1–§5 only when you need the old architecture; `SKILL.md` only before spawning a subagent.
5. The top of `docs/history/changelog.md`: what each recent milestone did and what it deliberately left for later.

## Where it stands
- Phases 0–8 are done, and V21 (the Windows 98 redesign, `docs/design/27-win98.md`) is under way: `AGENT.md`'s status row says which milestone is next. M93 applied Decision 1: `tests/parity/**` and the legacy bot are gone (the local tag `parity-end` marks the last commit that held parity), and the golden traces and `tests/core/derived.test.ts` guard the core on its own.
- Three trees: `content/` (data), `core/` (pure sim: commands in, typed events out), `app/` (Preact shell; pure view-models in `app/vm/`, components in `app/ui/`, the room in `app/canvas/`). `src/` is the classic game, frozen.

## What to do next, in order
Follow `docs/design/27-win98.md` §27.12 from the next milestone in `AGENT.md`: the gameplay milestones (Research, Tune-up, globe Projects, the living Log, the balance pass), then Phases 9.3–11. Each gameplay milestone lands in `core/` with its bot policy, re-recorded golden traces, a refreshed `tools/bot/baseline.json` and a save schema bump. At **the release candidate (M102), stop** and hand the owner the playtest list. Do not push a tag (`parity-end` included), make a release, do the cutover, Phase 12 or Phase 13 without the owner's OK.

## Rules that get a change rejected
- `core/` and `content/` are pure: no DOM, storage, clock, `Date`, `performance`. No `Math.random()` anywhere (the RNG lives in the state). No magic numbers outside `content/balance` (layout pixels and colours in the UI are fine). Lint and `tsc -b` enforce these.
- `app/vm/*` is pure too: no preact, no clock (pass times in, as `app/vm/saves.ts` does with `ageOf`). Every button that sends a command is a `ButtonVM` from `buttonFor` (`app/vm/buttons.ts`), so its refusal and tooltip come from `check`; never re-implement a legacy `xError`. Player-facing words live in `app/text/`. Two-step buttons arm by key in `view.confirm`.
- Never edit `SERVER_FARM_TYCOON_SPEC.md` or the golden traces in `tests/golden/traces/`. Never change the design silently: propose it, and log the answer in `AGENT.md` (agent decisions inside V16 are `RB-L<n>`).
- Tests take numbers from `BALANCE`, never literals. Add a regression test with every bug fix.

## Each milestone
1. Read the source you change in full first (and the legacy file in `src/` when a feature is ported from it).
2. Build it. Then `npx tsc -b`, `npm run lint`, and `npx vitest run tests/vm tests/app tests/persist`.
3. Check it in the browser preview (launch config `game`, port 5174). The game opens on the main menu: press New game or Continue first, and send `__game.dispatch({ t: 'tutorial.skip' })` before checking briefings. The preview pane runs no animation frames, so drive time with `__game.advance(n)`. Boot is async, so wait for `window.__game`. `__view` exposes the view signals. Some page-reading tools don't see the side panel; read `#panel` and `#screen` with JavaScript instead. Look at the console for errors.
4. Run the full `npm test` alone, in the background (44 s on 4 CPUs). Then `npm run build`, which also type-checks the legacy tree, and `npm run e2e` (Playwright: the room baselines and Phase 8's checks).
5. Update `AGENT.md` (status line, test count, any decision) and add a line at the top of `docs/history/changelog.md` saying what changed, what differs from the legacy and why, and what was checked in the preview.
6. Commit `M<n>: <summary>` (the next number is in `AGENT.md`), ending the message with the co-author line the session gives you. Then `git pull --ff-only` and `git push origin master`. Never tag, release or publish without the owner's OK.

## Working with the owner
They delegate scope ("you decide", "continue") and rarely playtest between versions, so build milestones back to back and keep moving. Stop and ask only for new scope, a design change, anything public, or at the release candidate. When you stop, say plainly what changed, what you verified and how, what is not done, and what to try.
