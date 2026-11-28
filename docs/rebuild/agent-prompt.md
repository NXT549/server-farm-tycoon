# Pickup prompt: Server Farm Tycoon v3 rebuild

> **Superseded for what to build (2026-11-28):** decision V21, the Windows 98 redesign, now decides the order of work: `docs/design/27-win98.md` §27.12 and `AGENT.md`. This file is still right about the rules and the per-milestone routine.

Paste everything below the line into a new agent session opened in the project folder.

---

You are taking over the v3 rebuild of **Server Farm Tycoon**, a 2D top-down data-centre tycoon (Vite + TypeScript strict, Preact + signals, Canvas 2D, Vitest). Work in `C:\Users\NXT\Downloads\claude\server sim`, repo `NXT549/server-farm-tycoon` (private), branch **`master`**, the only branch (decision V20 merged the rebuild and the v2.1/v2.2 line into it). `/` is the new app, `/legacy.html` the old game, and `src/` stays the reference until cutover: a gameplay change before then lands in `src/` and the new tree together, with the golden traces re-recorded.

## Read first, in this order
1. `../CLAUDE.md` and `../AGENT_RULES.md` (workspace rules), then this project's `CLAUDE.md` (hard rules, commands, where things go).
2. `AGENT.md`: status, next steps, decisions in force (V16 is the rebuild; RB-L1 to RB-L5 are the rebuild's own), gotchas, how the user works.
3. `docs/ARCHITECTURE.md` Part 3: the step list you are executing. Phase 13 and `docs/design/26-alive-and-shady.md` are the planned v3.1 content (later; see below).
4. `DESIGN.md` §1–§5 only when you need the old architecture; `SKILL.md` only before spawning a subagent.
5. The top of `docs/history/changelog.md`: what each recent milestone did and what it deliberately left for later.

## Where it stands
- Phases 0–7 are done. Phase 8 (UI) steps 8.1–8.9 are done: M77–M83 (shell, HUD, dock, inspector, every side-panel tab, every screen, save slots with export and import). M84 merged the v2.1/v2.2 line (L56–L58) and ported its gameplay. Everything is committed and pushed.
- Three trees: `content/` (data), `core/` (pure sim: commands in, typed events out), `app/` (Preact shell; pure view-models in `app/vm/`, components in `app/ui/`). `src/` is the frozen legacy game and the reference: gameplay is frozen, and any difference the parity tests find is a bug in the port.

## What to do next, in order
1. **8.10 Handbook:** `src/render/handbook.ts` → `app/ui/screens/Handbook.tsx`. The text is already in `app/text/handbook.ts`; `view.handbook`, the B key and `actions.openHandbook/closeHandbook` exist. Add 📖 to the top bar and a Handbook button to the menu.
2. **8.11 Tutorial:** `src/render/tutorial.ts`, `src/render/coach.ts`, `src/tutorial.ts` → `app/ui/tutorial/*` and `content/tutorial.ts`; steps complete on a `GameEvent` or command type, never by polling. Add the menu's Replay tutorial (`tutorial.restart`). Era briefings already wait for `tutorialStep === null`.
3. **8.12 Debug:** `src/debug.ts` → `app/debug/*`, dynamic import behind `import.meta.env.DEV`; wire `KeyActions.toggleDebug` (a no-op today).
4. **Phase 8's own verification** (ARCHITECTURE Part 3): `tests/e2e/smoke.spec.ts` with Playwright on the built one-file HTML (tutorial to the end, place a shelf, add a tower, 48 ticks, save, reload, same hash); every button reachable with Tab; DOM renders near 0 while paused.
5. **Phase 9, canvas and audio** (9.1–9.4). Items earlier milestones left for it: the room is undrawn and dock items are emoji stand-ins (9.1–9.2); the Network map and the HQ / Network switch, the sale and founding cinematics, the skill tree's reveal and buy burst (9.3); every sound (stamp, fanfare, chime, gems) and the menu's sound rows (9.4).
6. **Phase 10, packaging** (one-file build with CSP, desktop, release workflow). Any tag, even the throwaway test tag in 10.3, needs the owner's OK first.
7. **Phase 11, migration and cutover.** 11.1 wires the v1.0 save adoption (`app/persist/legacy/import.ts` `adoptLegacy`, unwired on purpose until now). At **11.2, the release candidate, stop** and hand the owner the playtest list in ARCHITECTURE. Do not do 11.3, Phase 12 or Phase 13 without the owner's OK.

## Rules that get a change rejected
- `core/` and `content/` are pure: no DOM, storage, clock, `Date`, `performance`. No `Math.random()` anywhere (the RNG lives in the state). No magic numbers outside `content/balance` (layout pixels and colours in the UI are fine). Lint and `tsc -b` enforce these.
- `app/vm/*` is pure too: no preact, no clock (pass times in, as `app/vm/saves.ts` does with `ageOf`). Every button that sends a command is a `ButtonVM` from `buttonFor` (`app/vm/buttons.ts`), so its refusal and tooltip come from `check`; never re-implement a legacy `xError`. Player-facing words live in `app/text/`. Two-step buttons arm by key in `view.confirm`.
- Never edit `SERVER_FARM_TYCOON_SPEC.md` or the golden traces in `tests/golden/traces/`. Never change the design silently: propose it, and log the answer in `AGENT.md` (agent decisions inside V16 are `RB-L<n>`).
- Tests take numbers from `BALANCE`, never literals. Add a regression test with every bug fix.

## Each milestone
1. Read the legacy source file in full before porting it.
2. Build it. Then `npx tsc -b`, `npm run lint`, and `npx vitest run tests/vm tests/app tests/persist`.
3. Check it in the browser preview (launch config `game`, port 5174). The game opens on the main menu: press New game or Continue first, and send `__game.dispatch({ t: 'tutorial.skip' })` before checking briefings. The preview pane runs no animation frames, so drive time with `__game.advance(n)`. Boot is async, so wait for `window.__game`. `__view` exposes the view signals. Some page-reading tools don't see the side panel; read `#panel` and `#screen` with JavaScript instead. Look at the console for errors.
4. Run the full `npm test` alone, in the background (about 20 minutes on this machine; the parity tests are CPU-heavy, so start nothing else heavy meanwhile or they time out). Then `npm run build`, which also type-checks the legacy tree.
5. Update `AGENT.md` (status line, test count, any decision) and add a line at the top of `docs/history/changelog.md` saying what changed, what differs from the legacy and why, and what was checked in the preview.
6. Commit `M<n>: <summary>` (the next is M85), ending the message with the co-author line the session gives you. Then `git pull --ff-only` and `git push origin master`. Never tag, release or publish without the owner's OK.

## Working with the owner
They delegate scope ("you decide", "continue") and rarely playtest between versions, so build milestones back to back and keep moving. Stop and ask only for new scope, a design change, anything public, or at the release candidate. When you stop, say plainly what changed, what you verified and how, what is not done, and what to try.
