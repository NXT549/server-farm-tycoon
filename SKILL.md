---
name: subagent-routing
description: Pick the model and reasoning effort for each subagent spawned while building Server Farm Tycoon. Use before every Agent or Workflow agent() call in this project.
---

# SKILL.md — Subagent model & effort routing

Read this **before spawning any subagent** (Agent tool or a Workflow `agent()` call) on this project. It answers two questions: **which model**, and **what effort**. Always pass both explicitly (`model:`, `effort:`).

> This file lives at the project root and `CLAUDE.md` points to it. The frontmatter is there so it can be moved to `.claude/skills/subagent-routing/SKILL.md` and work as an auto-discovered Claude Code skill.

## Models (cheapest → most capable)

| Alias | Model ID | Use for |
|---|---|---|
| `haiku` | `claude-haiku-5-5` | Mechanical, well-specified, low-risk work. Easy to check. |
| `sonnet` | `claude-sonnet-5-5` | **The default worker.** Feature code inside an existing structure, tests, UI wiring. |
| `opus` | `claude-opus-5-5` | Pure-sim logic, cross-cutting design, debugging, review. Wrong answers here are expensive. |
| `fable` | `claude-fable-5-1` | **Escalation only:** after two failed `opus` attempts at the same task, or balance analysis that needs deep reasoning over sim output. |

## Effort levels

`low` · `medium` · `high` · `xhigh` · `max`. Effort sets how hard the model thinks. It doesn't change the model. `max` is reserved for `fable` escalations.

## Decision procedure (apply in this order)

1. **Base:** find the task type in the routing table. If it fits two rows, take the higher one.
2. **Down-tier (optional):** if the output is checked mechanically *and* the task is in no floor zone (step 4), you may drop one model tier.
3. **Up-tier:**
   - Touches 3+ modules, or a public type in `state.ts` → +1 effort level.
   - Retry after a failed attempt → +1 effort level and include the failure output. Second failure → +1 model tier. `opus` goes to `fable` only after **two** failed `opus` attempts.
4. **Floor (applied last, never lowered):** any agent that **writes** code in `src/sim/**`, `src/rng.ts`, `src/save.ts`, `src/actions.ts` or the tick order gets **at least `opus` / `high`**. Determinism and purity bugs are subtle.
5. **Isolation:** parallel *writers* on overlapping files need `isolation: 'worktree'`. Otherwise give each agent its own file set. Read-only agents never need it.
6. **When unsure:** `sonnet` / `medium`, then escalate if the result fails review.

## Routing table

| Task type | Model | Effort | Notes |
|---|---|---|---|
| Find a file/symbol, list usages, summarise a module | `haiku` | `low` | Use the `Explore` agent type. |
| Rename, move constants into `balance.ts`, fix type errors, format | `haiku` | `low` | Must end with `npm run build` passing. Floor applies if it's in a floor file. |
| Write README / controls docs / tooltip copy | `haiku` | `medium` | |
| Boilerplate: Vite/TS/Vitest scaffold, `package.json`, configs (M1) | `sonnet` | `low` | |
| DOM UI panels, top bar, toasts, menus, screens (`render/ui.ts`) | `sonnet` | `medium` | |
| Canvas drawing, overlays, ghost, floating text (`render/canvas.ts`) | `sonnet` | `medium` | |
| Input, camera pan/zoom, placement handling (`input.ts`) | `sonnet` | `medium` | |
| Debug panel UI (`debug.ts`) | `sonnet` | `low` | The `debug*` actions it calls are floor work. |
| Unit tests for an existing system | `sonnet` | `medium` | Helpers live in `tests/helpers.ts`. Tests don't write floor files. |
| Pure player actions (`actions.ts`) | `opus` | `high` | Floor. Validation comes from spec §5/§10 and DESIGN §5. |
| Save/load + versioning (`save.ts`) | `opus` | `high` | Floor. |
| Sim systems: power, heat, contracts, events, timers (`src/sim/*`) | `opus` | `high` | Floor. Follow DESIGN §4 exactly. Deep-freeze tests. |
| Seeded RNG (`rng.ts`) | `opus` | `high` | Floor. |
| Tick-order / `GameState` shape changes | `opus` | `xhigh` | Log a decision in AGENT.md. |
| Debugging a failing test or a non-determinism bug | `opus` | `high` | Start with the seed and a minimal repro. |
| Code review of a milestone diff | see milestone table | | Check the CLAUDE.md hard rules first. Reviewers are read-only, so the floor doesn't apply. |
| Adversarial verification of a finding or design claim | `opus` | `high` | Prompt it to *refute*. |
| Balance simulator bot (`tools/balance-sim.ts`) | `opus` | `medium` | Not a floor file. It only calls actions. |
| Balance tuning: interpret sim output, propose `balance.ts` changes | `opus` | `xhigh` | Escalate to `fable` / `high` if two rounds miss the §13 targets. |
| Spec ambiguity analysis / proposing design alternatives | `opus` | `high` | Never apply it. Add it to AGENT.md Open questions for the user. |

## Per-milestone defaults

| M | Builder(s) | Reviewer |
|---|---|---|
| 1 Scaffold & loop | `sonnet` / `medium` (scaffold, loop, camera), `opus` / `high` (`rng.ts`) | `sonnet` / `medium` |
| 2 Placement | `opus` / `high` (`actions.ts`), `sonnet` / `medium` (UI, input) | `sonnet` / `high` |
| 3 Servers & power | `opus` / `high` | `opus` / `high` |
| 4 Contracts & economy | `opus` / `high` | `opus` / `high` |
| 5 Heat & failures | `opus` / `high` | `opus` / `high` |
| 6 Events | `opus` / `high` | `sonnet` / `high` |
| 7 Save/load & screens | `opus` / `high` (`save.ts`), `sonnet` / `high` (screens) | `sonnet` / `high` |
| 8 Balance & polish | `opus` / `xhigh` (tuning), `opus` / `medium` (bot), `sonnet` / `medium` (polish), `haiku` / `medium` (README) | `sonnet` / `high` |
| 9 Tiers & licences | `opus` / `high` (`progression.ts`, `modifiers.ts`, actions, save v2 migration), `sonnet` / `high` (Progress tab, tooltips) | `opus` / `high` |
| 10 Upgrades | `opus` / `high` (modifier wiring through every sim system), `sonnet` / `medium` (Upgrades tab) | `opus` / `high` |
| 11 Late-tier content | `opus` / `high` (defs, heat radius 3, power), `sonnet` / `medium` (drawing) | `sonnet` / `high` |
| 12 Rebirth & perks | `opus` / `high` (meta state, rebirth actions, save), `sonnet` / `high` (Rebirth and Perk shop screens) | `opus` / `high` |
| 13 Balance v0.2 & polish | same split as M8 | `sonnet` / `high` |
| 14 Racks, jobs, mining | `opus` / `high` (`workloads.ts`, actions, save v3), `sonnet` / `medium` (rack panel) | `opus` / `high` |
| 15 Hosting & bot farm | `opus` / `high` | `opus` / `high` |
| 16 Client types & partial service | `opus` / `high` (`contracts.ts`) , `sonnet` / `medium` (cards) | `opus` / `high` |
| 17 More rack jobs | `opus` / `high` (`workloads.ts`, actions, save v4), `sonnet` / `medium` (rack panel, Jobs card) | `opus` / `high` |
| 18 DDoS attacks & defence | `opus` / `high` (`ddos.ts`, events, contracts), `sonnet` / `medium` (Defence card, top bar) | `opus` / `high` |
| 19 Detailed art + VFX | `sonnet` / `high` (`render/art.ts`, `canvas.ts`) | `sonnet` / `high` |
| 20 Balance v0.3 & polish | same split as M8 | `sonnet` / `high` |

Reviewers for M3–M5, M9, M10 and M12 are `opus` because those milestones are mostly pure-sim, save or action logic. Every other milestone uses one `sonnet` reviewer.

## Prompting subagents

Every subagent prompt must include:
1. "Read `AGENT.md` first." (`CLAUDE.md` is injected automatically, so don't repeat it.)
2. The exact files it owns, and the files it must not touch.
3. The spec section(s) and `DESIGN.md` section(s) that apply.
4. The done condition, e.g. "`npm run build` and `npm test` pass, and you added tests X, Y".
5. "Don't edit `AGENT.md`. Report status, decisions and gotchas in your final message."

## Cost guardrails

- Default fan-out is **≤ 4 agents per workflow** unless the user asks for more.
- Don't spawn agents for a one-file change you can make inline.
- Never spawn `fable` without first logging in your reply why `opus` wasn't enough.
