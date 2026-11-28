# Handoff: Server Farm Tycoon (2026-10-25)

Folder `C:\Users\NXT\Downloads\claude\server sim` · branch `master` · remote `origin` (github.com/NXT549/server-farm-tycoon, private). A browser game-studio tycoon: Vite + TypeScript (strict), Canvas 2D, Vitest.

**Read `CLAUDE.md` (rules, commands) and `AGENT.md` (status, decisions in force, gotchas) first.**

## Goal
The user asked for the game to be "primarily about running and making games and trying to keep the fan base alive with DLCs, releases etc.", with servers linked by drawn cables. v0.9 "Game Studio" does that and is now **stopped for the user's playtest**.

## Done (all committed and pushed; 379 tests and `npm run build` pass)
- v0.8 Energy, M39–M41: time-of-use prices, Battery Banks, Rooftop Solar (`src/sim/energy.ts`, DESIGN §22).
- M42 clusters: cables (`K`) and the Network Switch (`N`). Clusters are derived in `src/sim/network.ts`. Tests: `tests/network.test.ts`. Checked in the browser.
- M43 studio: develop, release and run games, plus DLC, updates, sequels, fans and viral moments (`src/sim/studio.ts`, `src/render/studio.ts`). Tests: `tests/studio.test.ts`. Checked in the browser.
- M44 focus: the seven rack jobs are retired. Racks have roles (contracts / dev / live), save v10, the tutorial starts the first game, and there are new guides (release, lag, fading). Tests were rewritten by a fix-and-verify workflow, and an adversarial review's three surviving findings were fixed. The tutorial was played start to finish in the browser.
- M45 balance (B12): game pay, DLC price and fatigue, updates add quality, Tier 2 at $2.5k. The bot plays the studio (`tools/balance-sim.ts`): 8 seeds give $1M in about 1.9h, games 63% of income, 0 bankruptcies. README rewritten; download rebuilt.

## Not done / open
- Waiting on the user's playtest of v0.6–v0.9. Questions for it are in AGENT.md › Next up.
- Known gaps (accepted): bot electricity 24% of income (target 10–20%); one slow seed (3.3h to $1M); first fan wall around Day 35; idle split clusters keep their role's heat and wear.
- Releases: only v0.2 is on GitHub. Tags v0.3–v0.5 exist locally; v0.6–v0.9 are untagged.

## Git (as of last check)
- `master` is in sync with `origin/master`; last commit `4e8cb9f M45: balance v0.9 and polish`. No open PRs.
- Untracked on purpose: `HANDOFF.md` and `Server_Farm_Tycoon_Master_Specification.md` (the user's Gemini review). Don't commit them.

## Next steps
1. Ask the user for playtest feedback (needs user). For each bug: fix it, add a regression test, run `npm test` and `npm run build`, commit, pull, push.
2. If the user says "keep working" / "continue" / "you decide": pick the next scope, log a `V` decision in AGENT.md, build it in milestones, then stop for a playtest.
3. Publish releases (needs user): they run `bash tools/publish-releases.sh`. Tag v0.6+ only with their explicit OK.

## To resume
- `npm install`, `npm run dev` (preview config `game`, port 5174), `npm test`, `npm run build`, and `npm run sim -- --seeds 8 --days 500` for the balance bot.
- In the preview, drive the game through `window.__game` (DEV only). Back up and restore localStorage `sft.save.v1` around tests.
- Never tag, release or publish without the user's OK. Never edit `SERVER_FARM_TYCOON_SPEC.md`.

## Do not redo
- Design: `docs/design/23-game-studio.md` (§23.5a has the balance results); decisions in AGENT.md and `docs/history/decisions.md` (V13, NW1, GS1–GS5, SV10–SV11, B12).
- Bot approaches that failed: chaining racks (overhead cap), spending to $0 (bankruptcies), retiring against the launch peak, early licences starving the first game, and saving for every upgrade (it froze growth).
- Shell edits: never use sed on lines with backticks or Git Bash heredocs with JS template literals. Write a `.cjs` script and run it with `node`.
