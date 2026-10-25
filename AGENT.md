# AGENT.md — Server Farm Tycoon live state

Read this first. Only the main (orchestrating) agent edits it; subagents report in their final message. Keep it short: the full decision log is `docs/history/decisions.md`, the changelog `docs/history/changelog.md`, the milestone list `docs/history/milestones.md`.

New decisions go in **Decisions in force** below as `- ID: decision (approved: user | agent, delegated by user), YYYY-MM-DD`, and also in `docs/history/decisions.md`. New changelog lines go at the top of `docs/history/changelog.md`.

## Status (2026-10-25)

| | |
|---|---|
| **Built** | v0.1–v0.7 (M1–M34), the first-run tutorial (M35), the Handbook (M36), feature guides (M37–M38) and v0.8 Energy (M39–M41: time-of-use prices, Battery Banks, Rooftop Solar). 354 tests pass, `npm run build` passes. |
| **Building (v2.0)** | Eras redesign (V15, DESIGN §25), after the user played v1.0 and said the UI is clunky and the design has no soul. M50 design, progression (eras, tech from doing) and save v12 ✅. M51 UI shell ✅. Next: M52 basement and MMO, M53 later eras, M54 automation endgame, M55 balance and polish; then stop for a playtest. 405 tests pass (the 14 guide tests went with the guides). |
| **Built (v1.0)** | Live Ops (V14, DESIGN §24): M46 hype and marketing, M47 calendar, holidays and live events, M48 rivals and the Game Awards, M49 balance and polish. The user played it (see V15). |
| **Built (v0.9)** | Game Studio (V13, DESIGN §23): M42 clusters and cables, M43 studio and live games, M44 focus (side jobs retired), M45 balance and polish. |
| **Waiting on** | Nothing until v2.0 is built; then the user's playtest. |
| **Releases** | `v1.0` released on GitHub with ServerFarmTycoon.exe and the .zip (2026-10-25). `v0.2` released. `v0.3`–`v0.5` are tagged locally (not pushed, no GitHub release yet). The user runs `bash tools/publish-releases.sh` (agents can't: auto mode blocks `git push` of tags and `gh release`). Tag `v0.6`–`v0.8` only after the user's OK. |
| **Git** | `master`, remote `origin` = github.com/NXT549/server-farm-tycoon (private). One commit per milestone (`M<n>: …`); pull before push. |
| **Untracked, leave alone** | `Server_Farm_Tycoon_Master_Specification.md` (the user's Gemini review, deliberately uncommitted); `HANDOFF.md` (the latest handoff note, refreshed 2026-10-24). |

## Next up

1. Build M51–M55 back to back (DESIGN §25.13), then stop for the user's playtest.
2. Older questions for a playtest (v1.0, mostly superseded by v2.0): is marketing worth the thought, and is "overhyped" fair? Do holidays and live events feel like good moments or chores? Are rival releases readable in the Market card, and is Game of the Year a goal worth chasing? Is the pace right (the bot reaches $1M ~8% faster than in v0.9)? From v0.9: does making and running games feel like the heart of the game now? Is linking racks with cables (K) clear, and is the switch/overhead rule worth the thought? Is launch day (the rush) fair, and do DLC, updates and sequels feel worth doing? Is the energy layer worth the attention (price chip, batteries, solar), and is the night tint too dark? Is servicing worth it or naggy (worn after ~9 min at 1×)? Default volumes? Does each location feel different? Is the bank worth using? Do the guides explain enough, or pop up too often? Is anything missing from the Handbook?
3. Known gaps, accepted for now: the bot reaches $1M in 1.73h (a person ≈ 2.3–2.6h, under the 3–4h target), Tier 3 at ~50 min (target 20–30), upgrades 35% of gross (target 40–55%); the bot rarely markets (F2P hype only pays with extra servers). With the v0.8 energy kit the bot reaches $1M 1–3% later than without it, although the kit saves 25–40% of the bill (B11); rebirth run 2 reaches Tier 4 ~45% faster (target 30–40%); the first fan wall comes ~Day 12 (spec D2–3); the bot never grows racks (growing costs more per slot than a new rack).
4. Anything beyond v2.0 (M50–M55) needs the user's OK. When the user says "keep working on the game", "continue" or "you decide", that is the OK: pick the next scope, log it as a `V` decision, build it, stop for a playtest.

## How the user works

- Delegates design and scope ("you decide", "keep working on the game"). Rarely playtests between versions; asking again just stalls.
- Each version: build its milestones back to back, then stop for a playtest with a short "what to try" list.
- Never publish, tag or release without the user's explicit OK. The spec is never edited; deviations are decisions here.
- Precedence: user in chat > user-approved decisions > spec > agent decisions / DESIGN > CLAUDE.md.

## Decisions in force

Condensed; the full text and the superseded ones (B1–B7, BK1, L1, S1, …) are in `docs/history/decisions.md`.

**Current work**
- V15: v2.0 Eras, a redesign in one version. The user played v1.0 and said the UI feels clunky and the design has no soul (stacked mechanics with no through-line, no voice, no reason to care), and delegated the design. The arc: you start in your parents' basement keeping a small MMORPG alive on a second-hand tower; each era its players outgrow your hardware, you learn the tech that fixes it by living through the problem, and the room becomes a garage, a data hall, a network of sites, until the company runs itself and you only decide what it's for. Six eras replace the tiers (Basement, Garage, Data Hall, Network, Global, Autonomy), each with a problem, a new verb, new tech and a look; the MMO is the first product and the first load; tech comes from experience, not a list; sites in other climates copy HQ's blueprint; autopilots learned by doing take over jobs; in Autonomy the player sets the company's Course and answers Founder's Calls. A consistent second-person voice that changes with the eras. The UI is rebuilt: six-item top bar, objective card, alert pills, feed, build dock, Studio/Gigs/Company/Network tabs with an inspector. Every existing system is kept, reshaped or retired (DESIGN §25.10). Build M50 design and progression, M51 UI shell, M52 basement and MMO, M53 later eras, M54 automation endgame, M55 balance and polish; then stop for a playtest. Design: DESIGN §25. (approved: user, in chat; design delegated to the agent), 2026-10-25
- ER1: Eras replace company tiers; the state field stays `tier` (1–6). Reaching the next era needs its goals, which come from what the player did (peak players online, releases, DDoS attacks weathered, live games at once, reputation; lifetime earnings is no longer a goal), and then the turning-point act, a button with a price (Move into the Garage $2.5k, Data Hall lease $15k, a second site $60k, Go global $150k, Hand over the keys $300k). Eras never advance by themselves. Each era sets contract slots, the room cap, offer scale, the mains feed (700 / 1,500 / 3,000 / 6,000 / 8,000 / 10,000W) and a cooling multiplier (the Data Hall's raised floor, ×1.15). Moving grows the room to the era's size around what was built. Fast Track lowers goals, not prices. The balance bot saves for a move once spare cash reaches half its price. (approved: agent, delegated by user, V15), 2026-10-25
- RT1: Licences are retired: paying a second price for what you could already afford had no story. Every building block is a tech (`BALANCE.tech`): an era it can be used from, and an experience counter and amount that teach it (or `kit`, granted with its era). Twelve counters (`state.exp`) are incremented where the thing happens: overloads, hot server-hours, flickers suffered, attacks, compute-hours, peak-price hours, batteries built, peak players, player-hours, releases, fixes, live events. Discovery runs in `stepStats` with a 💡 breakthrough event; experience before an era counts, and the next era's breakthroughs are shown early. Rooftop Solar needs the Solar tech and Traffic Filtering the Firewall tech. Patents keeps tech. The time-of-use tariff starts in the Data Hall (era 3). (approved: agent, delegated by user, V15), 2026-10-25
- UI1: The v2.0 UI shell (DESIGN §25.9). Top bar of six things: era badge, cash with income per hour, players online, power and heat meters (tooltips carry tariff, battery and solar), clock and season, speed, plus Handbook, sound and menu icons. Stage overlays: the objective card (top left: the next era's goals with checks and its act as the one primary button, foldable), up to three alert pills (top centre, each with its fix: Repair all, Service all, Add a PDU/Firewall, Fix it, Show heat), the feed (bottom right, the old toasts, 6 s) and the build dock (bottom centre: grouped buttons with art, name, price and a small hotkey; only usable tech; one 💡 slot for the closest breakthrough; cable, expand and the heat/power views). Side panel 340px (380px from 1600px wide): 🎮 Studio / 🤝 Side gigs (Clients from era 3) / 🏢 Company (Progress, Improve, Stats) with dots when something wants the player; a selection swaps in the inspector (header with art, stat tiles, cluster, servers, parts folded). Era accent colours via #app[data-era]. Rules kept: pointerdown via data-act, setHTML only on change, no window.confirm/alert/prompt. The old ui.ts is split into hud, dock, inspector, gigs, company and studio. (approved: agent, delegated by user, V15), 2026-10-25
- RT2–RT4: retired in M51: the 27 pausing feature guides (era briefings, breakthrough notes, inline help and the Handbook replace them), the "Getting started" hints and v0.2 tips (the objective card replaces them), the six tabs and the left build menu (a build dock, Studio / Gigs / Company / Network tabs and an inspector). Their save flags stay, unused. (approved: agent, delegated by user, V15), 2026-10-25
- TK1: v2.0 keeps the tick order (rule 6). New work goes inside existing steps: the fuse in `stepPower`, hot hours in `stepHeat`, site capacity in the compute step, site running costs in `stepCosts`, discoveries in `stepStats` (where tier-ups ran), site wear and autopilots in `stepTimers` after the Maintenance Crew (ST2's place), moments and Founder's Calls in `stepEvents`. (approved: agent, delegated by user, V15), 2026-10-25

**Earlier**
- V14: v1.0 Live Ops, after the user said "keep working on the game" (no playtest of v0.9). It adds the beats around the studio loop: M46 hype and marketing (campaigns, hype fades, launch crowd, expectations), M47 the calendar, holidays and live events, M48 rival studios and the yearly Game Awards, M49 balance and polish; then stop for a playtest. Not taken: staff, platforms, a tech tree, regions. Design: DESIGN §24. (approved: user, in chat "keep working"; scope chosen by agent), 2026-10-25

- D1: Desktop app: `electron/main.cjs` loads `dist/index.html` in its own window (no game code changes; saves in localStorage under %APPDATA%\Server Farm Tycoon). `npm run build:exe` makes a portable, unsigned `release/ServerFarmTycoon.exe` (~75 MB, not committed; ship it as a GitHub release asset with the user's OK). Single instance, F11 full screen, links open in the browser. (approved: user, in chat "a single file download"; details agent), 2026-10-25

- V13: v0.9 Game Studio. The user asked for a review of the core mechanics and a game "primarily about running and making games and trying to keep the fan base alive with DLCs, releases etc.", picking **drawn cables** for linking servers and **server-driven** development (no staff). The agent's reading: client contracts stay only as early cash; the other seven rack jobs are retired (M44). Build M42 clusters → M43 studio and live games → M44 focus → M45 balance, then stop for a playtest. Design: DESIGN §23. (approved: user, in chat; details agent), 2026-10-24
- V12: v0.8 scope, after the user said "keep working" again (no playtest of v0.7 or the guides): an energy layer from the review's §2.2.3, simplified. M39 time-of-use prices and Battery Banks, M40 the Rooftop Solar upgrade with day and night visuals and an Energy chart, M41 balance and polish; then stop for a playtest. Not taken: directional heat, power circuits, 42U parts, payout formula. (approved: user, in chat "keep working" and plan approval; scope chosen by agent), 2026-10-24

**Earlier delegated work**
- V11: The user said the tutorial doesn't explain everything and asked for "a textbook thing explaining everything or a tutorial for all features as things appear". Both are built: M36 Handbook, M37 feature guides, M38 polish; then stop for a playtest. (approved: user, in chat; design agent), 2026-10-24

**Core sim (v0.1)**
- A1 all state changes go through pure `src/actions.ts`. T2 `tick()` and actions `structuredClone` once, then mutate the draft. T1 timers run in `stepTimers` after stats ("in force for exactly N ticks", DESIGN §4.0). T3 rack-job income runs right after contracts.
- H1 heat multiplier 2.5 (spec says 2; its sanity check fails at 2). H2 walls are adiabatic.
- P1 tripped servers restart lowest id first; restarting servers draw power. P2 cooling may push draw over capacity (placing it warns). N1 new servers start online if there's headroom, else tripped.
- C1 allocation skips a contract it can't fully serve. C2 contracts start at 100 satisfaction. C3 first board = Dental Clinic + 2, refreshed every 12 ticks. C4 spike = ceil(compute × 1.5). C5 cancel beats complete in the same tick. C7a Research Batch clients are served last.
- R1 +rep per fully served day with a contract. E1 Power Flicker = 2 ticks offline. E2 a spike with no contracts rerolls. E3 first event at tick 48 + rngInt(48, 96).
- W2 lifetime earnings count all job income (tiers, ◆, loans repay from it). W3 Science Grid is the only job that changes reputation.

**Progression (v0.2)**
- U1 company tiers + licences (superseded by ER1 eras and RT1 tech in v2.0). U2 slots, room cap and offer scale come from the era. U3 Blade Server, Chiller, Substation. UP1 upgrades act only through `src/sim/modifiers.ts`.
- RB1 sell from Tier 4 for ◆ = floor(sqrt(lifetime / 2,500)). RB2 bankruptcy keeps the profile; only "Delete save" wipes it. RB3 the $1M win screen shows once per profile. RB4 skills are bought between companies. RB5 menu "New game" abandons the company but keeps the profile. RB6 Patents carries licences to the next company.

**Later systems**
- SB1 server builds are per rack (all servers share the rack's parts). ST1 Founder Skill Tree: 19 nodes, a node needs its parent. ST2 Maintenance Crew auto-repairs (and from v0.6 auto-services) in the timers step.
- DD1 DDoS from Tier 2 on its own RNG stream, 3-tick warning, defended by Firewalls, DDoS Shield racks and Traffic Filtering. DD2 the first attack is a half-strength probe.
- W1 wear: online servers age (×3 above 35°C, ×8 above 45°C); worn ones fail on their own RNG stream; servicing is instant per rack and reuses `repairCostMult`; a repair resets wear.
- SND1 sound is shell-only (`render/audio.ts`, pure `render/sounds.ts`); settings in localStorage `sft.audio`, not the save.
- LO1/LO2 locations change ambient air, electricity, contract pay, DDoS strength and (v0.8) Rooftop Solar output. New games start in Hometown; any later founding picks a location.
- BK2 bank: one loan (largest for the tier); you owe amount + 25%; the bank takes 25% of each tick's earnings until paid, so a loan alone can't bankrupt you.
- HB1 The Handbook is pure data (`src/handbook.ts`) built from `BALANCE` and the label tables, shown as a pausing screen (`B`, 📖, ☰ Menu). A coverage test fails if any building, job, upgrade, part, skill, location or client type has no Handbook text. (approved: agent, delegated by user, V11), 2026-10-24
- GD1 Feature guides: 23 short coach guides, one per feature, triggered by pure predicates (`GUIDE_TRIGGERS`), shown one at a time in priority order (problems first), pausing the game, each linking to its Handbook chapter. They replace the v0.2 one-line tips. `flags.guidesSeen`/`guidesOff` are kept across companies; ☰ Menu can turn them off or show them again. (approved: agent, delegated by user, V11), 2026-10-24
- TU1 tutorial: a coach over the real UI; action steps finish when the player acts; `flags.tutorialStep` (null = done/skipped/old save); Replay in ☰ Menu.
- RA1 rebirth cinematics are shell-only and pause the sim.
- GS1–GS4 studio: dev clusters build projects (compute-hours); quality = base + xp + trend + polish − rush ± a roll on `studio.rng`. A release goes live on the cluster that built it; players move toward a target audience; freshness fades; DLC, updates, sequels and retiring keep it going; fans boost audiences and launches. Details: DESIGN §23.
- GS8 rivals and awards (DESIGN §24.3), from Tier 3: rival games announced 3 days ahead, hot for 6 (same-genre audience × (1 − 0.3 × q/100)); Game of the Year at each year's end (fans, rep, prize), nominations within 5 points.
- GS7 calendar (DESIGN §24.2): 4 seasons × 12 days; Summer Sale and Winter Holidays (×1.3 audience, warned 2 days ahead); live events from Tier 2 (cost, 3 days of ×1.35 players and ×1.25 spend, freshness holds, fans ×2, 8-day cooldown).
- GS6 marketing (DESIGN §24.1): Teaser/Trailer/Showcase once each per new game; hype fades in development; it swells the launch, raises expectations (overhyped = lower launch rating) and wins fans when delivered.
- GS5 the v0.3 rack jobs are retired. Racks have roles (contracts/dev/live) from their cluster task; parts, heat and wear go by role; Venture Fund = game revenue, Insurance = PR Team; tier goals count releases. SV11 save v10.
- NW1 clusters: cables (5 tiles, rack 2 ports, switch 6) between racks and Network Switches; clusters derived in `sim/network.ts`; 4% per hop past 2 (max 40%); racks carry a `task` shared by their cluster; merge keeps the bigger side's task; only the biggest cluster on a task serves it.
- EN1 time-of-use electricity from Tier 2 (night ×0.6 to 07:00, peak ×1.8 17–21); solar and batteries change only the bill (`stepEnergy` in `stepCosts`), never draw or capacity. EN2 Battery Banks share one pool, charge at night from spare capacity only, discharge at peak. EN3 Rooftop Solar is a levelled upgrade (sine arch 06–18), powers the room first, surplus charges batteries, the rest is wasted.

**Saves**: `SAVE_VERSION` 12 (SV10 adds `cables`, SV11 retires the rack jobs, SV12 adds hype, SV13 eras: licences → tech, `exp`, `company`, `sites`, `story`, `power.fuseTicks`), key `sft.save.v1`. `deserialize` migrates v1 → v8 in a chain (SV2–SV9); `bank` and `flags.tutorialStep` were added within v7 with defaults; `upgrades` is filled from `freshUpgrades()` on every load (SV9). Bump the version (with a migration and a test) for any change that breaks old saves.

**Balance** (current values live in `src/balance.ts`)
- B8 pacing: contract pay 0.34–0.5, electricity 0.0042/W, Tier 2 goal $3.5k. Bot: $1M ≈ 2.1–2.2h (≈ 3h for a person, target 3–4h). Upgrades are the main sink (target 40–55% of gross to $1M).
- B9 wear: 0.0011/tick, service = 0.3 × price × wear (service 2–5% of gross).
- B10 locations within ~5% of Hometown on pacing; an always-borrowing bot is ~6% faster with 0 bankruptcies.
- B13 live-ops balance: events cost 50% of the game's budget (10-day cooldown, ×1.2 spend), ~1.8× return; bot $1M ≈ 1.73h, games ≈ 64%, 0 bankruptcies (details in docs/design/24-live-ops.md §24.4a).
- B12 studio balance: game pay 0.7–0.85/compute, DLC 150h price with ×0.75 fatigue, updates +5 quality, Tier 2 $2.5k; bot $1M ≈ 1.9h, games ≈ 63% of income, 0 bankruptcies (details in docs/design/23-game-studio.md §23.5a).
- B11 energy: the tariff alone is neutral (≤1%); Battery $2,500 (16 kWh, 4,000W), Rooftop Solar $2,500 ×1.5 (2,000W/level); the kit saves 25–40% of the bill (Desert most, Metro least).
- Tools: `npm run sim -- --seeds 10` (one company), `--runs 3 --rebirthAt 300000 --days 600` (rebirth loop), `--location <id>`, `--loans`, `--noEnergy` (no batteries or solar). Shares are measured at $1M (B7). The bot buys skills in a priority order (B4).

## Gotchas

- **Editing files from the shell:** never use sed on lines with backticks (GNU sed reads `` \` `` as a start anchor and rewrote every line of DESIGN.md once). Git Bash can't take heredocs with JS template literals. Write a small `.cjs` script with the Write tool and run it with `node`, or use Edit.
- **Purity:** no `Math.random`, `Date`, `performance`, DOM or storage in `src/sim/`, `state.ts`, `balance.ts`, `rng.ts`, `entities.ts`, `actions.ts`, `tutorial.ts`. Separate random streams (market, DDoS, wear) live in the state.
- Sim code reads stats through `modifiers.ts` (`mods(s)`, `serverStats`, `placedStats`, `priceOf`), never straight from `BALANCE.servers`/`entities`. A fresh state must give the v0.1 numbers (identity tests).
- Tests take tunable numbers from `BALANCE`, never literals (see `tests/power.test.ts`).
- Tick-count convention: `offersRefreshAt` and day boundaries fire in the tick that brings `tick + 1` to the value; `d.tick >= x` is one tick late.
- UI re-renders from HTML strings only when they change (`setHTML`); buttons act on **pointerdown** via `data-act` (`game.acts`). Don't switch to `click`. A second press within 350ms on a *different* act is ignored. Never use `window.confirm/alert/prompt` (blocked in embedded panes); use two-step buttons.
- **Browser checks:** the preview is `.claude/launch.json` config `game` (port 5174). Drive it through `window.__game` (DEV only: `acts`, `runTicks`, `state`). The hidden pane throttles `requestAnimationFrame`; a screenshot forces a frame. Vite can miss rapid edits; restart the server if the page acts stale. The preview's localStorage can hold a save: back it up and restore (or delete what you created) after testing.
- Windows host: PowerShell plus Git Bash. Keep `package.json` scripts shell-neutral. `npm run sim` runs under `tsx`.
- Decision IDs (H1, C2…) are not milestone numbers (M1…). Commits use `M<n>:`.
- The workspace-level `../CLAUDE.md` doesn't list this folder; don't edit it unless asked.
