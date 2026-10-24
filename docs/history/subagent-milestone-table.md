# Per-milestone subagent defaults (M1–M20)

Moved verbatim from SKILL.md on 2026-10-24. For new work, use SKILL.md's routing table.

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
