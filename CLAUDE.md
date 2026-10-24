# CLAUDE.md — Server Farm Tycoon

Guidance for Claude Code (and any subagent) working in `server sim/`. This is a standalone project. It shares no code with the other folders in the workspace.

## Read order (every session, every agent)

1. **`AGENT.md`**: current milestone, decisions made so far, open questions, gotchas. **Read it first.** Only the main (orchestrating) agent writes to it. Subagents report in their final message.
2. **`SERVER_FARM_TYCOON_SPEC.md`**: the source of truth for *what* to build. Don't edit it. Record deviations in `AGENT.md`.
3. **`DESIGN.md`**: *how* it's built: architecture, types, tick pipeline, UI layout, visual language, resolved ambiguities.
4. **`SKILL.md`**: read it before you spawn any subagent. It sets the model and effort for each task type.

If these files disagree, use this precedence: **user instructions in chat > user-approved decisions in AGENT.md > spec > agent decisions pending approval / DESIGN.md > CLAUDE.md**. Then fix whichever file was wrong.

## What this is

A 2D top-down data-centre management game for desktop browsers. Racks, servers, power, heat and hosting contracts. v0.1 scope is fixed by the spec. Anything in spec §14 "Out of scope" needs the user's OK first.

v0.2 (M9–M13) was requested by the user in chat (AGENT.md V0): company tiers and licences replace the old unlocks, plus upgrades and a rebirth system. Its design is `DESIGN.md §13`, released as tag `v0.2`.

v0.3 (M14–M21) was requested by the user in chat (AGENT.md V2, V4): bigger racks, a job per rack (contracts, crypto mining, own hosting, bot farm, plus DDoS Shield, Science Grid, AI Training and HFT Trading), client types with partial service, DDoS attacks you can defend against, and a detailed art redo. Its design is `DESIGN.md §14` and `§15`.

v0.4 (M22–M24, DESIGN §16) was delegated by the user ("just keep working on the game", AGENT.md V6): quality of life, telemetry, achievements; no new sim mechanics.

v0.5 (M25–M28, DESIGN §17) was requested by the user in chat (AGENT.md V7): server builds (CPU, memory, GPU/ASIC, PSU per rack), a Founder Skill Tree replacing the flat perk list, and rebirth animations. v0.6 (M29–M31, DESIGN §18) was approved by the user in chat (AGENT.md V8): server wear with servicing, and procedural sound. v0.7 (M32–M34, DESIGN §19) was delegated by the user ("keep working on the game", AGENT.md V9): locations and a bank. M35, a first-run tutorial with animations (DESIGN §20), was requested by the user in chat (AGENT.md V10). Anything beyond v0.7 and M35 still needs the user's OK.

## Stack

Vite + TypeScript (strict), HTML5 Canvas 2D, Vitest. No UI framework, no backend, saves go in `localStorage`, no external art.

```bash
npm install      # first time
npm run dev      # Vite dev server
npm test         # Vitest unit tests (must pass before every commit)
npm run build    # tsc --noEmit + vite build (must pass before every commit)
npm run sim      # headless balance simulator (Milestone 8+)
```

## Hard rules (break any of these and the change gets rejected)

1. **`src/sim/` is pure.** No `document`, `window`, `canvas`, `localStorage`, `performance`, `Date` or `requestAnimationFrame` in `src/sim/`, `src/state.ts`, `src/balance.ts`, `src/rng.ts`, `src/entities.ts` or `src/actions.ts`. State in, new state out. It must run under Node for tests and `npm run sim`.
2. **No `Math.random()` anywhere.** All randomness goes through `src/rng.ts`, and the RNG state lives in `GameState` (and so in the save). Same seed + same inputs = same game.
3. **No magic numbers outside `src/balance.ts`.** Every cost, wattage, rate, threshold, duration and probability goes there. Exceptions: layout pixels and colours in `render/`, the values 0, 1 and −1, and named unit conversions (e.g. `MS_PER_SECOND`).
4. **Fixed timestep.** The sim advances only through `tick(state)` on an accumulator (1/2/4 ticks per second). Rendering runs on `requestAnimationFrame` and never mutates sim state.
5. **Input goes through actions.** `input.ts` and `ui.ts` never edit state directly. They call action functions (e.g. `placeEntity`, `addServer`, `acceptOffer`) that validate cash, locks and tile rules, then return the new state or a rejection reason.
6. **Follow the tick order in spec §6:** power → heat → failures → compute & contracts → running costs → stats → timers → events (`DESIGN.md §4`; the timers step is decision T1). Don't reorder it without a decision logged in `AGENT.md`.
7. **Never change the design silently.** If the spec is unclear, contradictory or painful, stop and propose a simpler option to the user (spec header rule). Log the answer in `AGENT.md`.

## Milestone workflow (spec §15)

- Build **one milestone at a time**, in order. Per decision D1 the agent builds M1→M4 back to back without waiting. After the M4 playtest, wait for the user's OK before each later milestone.
- Every milestone ends with:
  1. `npm run build` and `npm test` passing.
  2. A short "what to try in the browser" list for the user.
  3. `AGENT.md` updated (status, decisions, changelog). Ask the user to confirm any decisions still marked "pending user".
  4. A git commit (`M<n>: <summary>`).
- **Milestone 4 is a hard stop.** The user plays it before any work on M5.
- **v0.3 gates (decisions V3, V4):** M14 → M16 are built (the user skipped that playtest). Build M17 → M20 back to back, then stop for a playtest.
- **v0.4 gates (decision V6):** build M22 → M24 back to back, then stop for a playtest.
- **v0.5 gates (decision V7):** build M25 → M28 back to back, then stop for a playtest.
- **v0.6 gates (decision V8):** build M29 → M31 back to back, then stop for a playtest.
- **v0.7 gates (decision V9):** build M32 → M34 back to back, then stop for a playtest.
- **v0.2 gates (decision V1):** don't start M9 until the user has confirmed the v0.2 decisions marked "pending user" in AGENT.md. Build M9 → M10, then stop for a playtest. Build M11 → M13 after the user's OK, then stop for a playtest again.
- The project folder isn't a git repo yet. Run `git init` at the start of M1 and add a `.gitignore` (`node_modules/`, `dist/`).

## Testing

- Tests live in `tests/` and import only pure modules (`sim/`, `actions`, `state`, `balance`, `rng`, `entities`, `save` serialisation).
- Build test states with the shared helpers in `tests/helpers.ts`, e.g. `stateWith({ racks, servers, cash, seed })`. Don't hand-roll a full `GameState` in every test.
- Required tests for each milestone are listed in `DESIGN.md §12`. Add a regression test with every bug fix.
- Tests must be deterministic: give each one a fixed seed and use no real time.

## Code style

- TypeScript strict. No `any`, no non-null `!` unless there's a comment saying why.
- Plain data in `GameState` (JSON-serialisable: no classes, `Map`s or functions). That keeps the save trivial.
- Small, named, pure functions in `sim/`. Each system exports `step<System>(draft: GameState, ctx: TickCtx): void`. It mutates the draft that `tick()` cloned (decision T2) and pushes UI-facing events onto `ctx.events`. Actions return `{ ok, state }` and never mutate their input.
- Entity IDs are monotonically increasing integers from `state.nextId`. "Newest first" (power tripping) means highest ID first.
- Comments explain *why*, not *what*. Reference spec sections like `// spec §6.1`.
- Debug code only behind `import.meta.env.DEV`, so it's tree-shaken from production builds.

## Where things go

| Change | File |
|---|---|
| A number | `src/balance.ts` |
| A new state field | `src/state.ts`, plus a `saveVersion` bump in `src/save.ts` if it breaks old saves |
| Per-tick game rule | `src/sim/<system>.ts`, wired up in `src/sim/tick.ts` |
| Player action (buy, sell, accept…) | `src/actions.ts` (pure) |
| Debug buttons (DEV only) | `src/debug.ts`, calling `debug*` actions |
| Balance bot | `tools/balance-sim.ts` |
| Drawing | `src/render/canvas.ts` |
| DOM panels, toasts | `src/render/ui.ts` |
| Keys, mouse | `src/input.ts` |
