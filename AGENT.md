# AGENT.md — Server Farm Tycoon live state

Every agent reads this file first (CLAUDE.md read order). Only the main (orchestrating) agent writes to it. Subagents report in their final message.

Decision format: `- ID: decision (approved: user | approved: agent, delegated by user | pending user), YYYY-MM-DD`

---

## Current status

| | |
|---|---|
| **Milestone** | v0.2 released (tag `v0.2`). v0.3–v0.5 tagged locally, waiting on the user to publish (`publish-releases.sh`, auto mode blocks tag pushes). **v0.6 (M29–M31) in progress** (V8) |
| **Build** | `npm run build` passing |
| **Tests** | 276 passing |
| **Git** | Repo initialised, remote `origin` = github.com/NXT549/server-farm-tycoon (private); one commit per milestone |
| **Last updated** | 2026-10-24 |

### Milestone tracker

v0.1 follows spec §15. v0.2 was requested by the user in chat on 2026-10-17 (decision V0); design in `DESIGN.md §13`, released as `v0.2`. v0.3 was requested on 2026-10-18 (V2); design in `DESIGN.md §14`.

| # | Milestone | State | Blocked by |
|---|---|---|---|
| 1 | Scaffold & loop | ✅ | |
| 2 | Placement | ✅ | |
| 3 | Servers & power | ✅ | |
| 4 | Contracts & economy | ✅ (user playtested: "perfect now") | |
| 5 | Heat & failures | ✅ | |
| 6 | Events | ✅ | |
| 7 | Save/load & screens | ✅ | |
| 8 | Balance & polish | 🟦 awaiting playtest feedback | |
| **v0.2** | | | |
| 9 | Unlock rework: company tiers & licences | 🟦 built; playtest with M10 | |
| 10 | Upgrades | 🟦 built; **STOP: user playtest gate (M9 + M10)** | |
| 11 | Late-tier content: Blade Server, Chiller, Substation | 🟦 built | |
| 12 | Rebirth & Founder Perks | 🟦 built | |
| 13 | Balance v0.2 & polish | ✅ (B3 applied; released as v0.2) | |
| **v0.3** | | | |
| 14 | Bigger racks, rack jobs, crypto mining | 🟦 built | |
| 15 | Own hosting & bot farm | 🟦 built | |
| 16 | Client types & partial service | 🟦 built (user skipped the playtest, V4) | |
| 17 | More rack jobs: DDoS Shield, Science Grid, AI Training, HFT Trading | 🟦 built | |
| 18 | DDoS attacks & defence | 🟦 built | |
| 19 | Detailed top-down art + VFX | 🟦 built | |
| 20 | Balance v0.3 & polish | 🟦 built (user said "continue" without a playtest, V5) | |
| 21 | v0.3 onboarding polish | 🟦 built | |
| **v0.4** | | | |
| 22 | Quality of life: fill rack, repair all, safe sell | 🟦 built | |
| 23 | Telemetry: history charts, PUE | 🟦 built | |
| 24 | Achievements & pacing | 🟦 built | |
| **v0.5** | | | |
| 25 | Server builds: CPU, memory, GPU/ASIC, PSU per rack | 🟦 built | |
| 26 | Founder Skill Tree (19 nodes) | 🟦 built | |
| 27 | Rebirth animations | 🟦 built | |
| 28 | Balance v0.5 & polish | 🟦 built | |
| **v0.6** | | | |
| 29 | Server wear and servicing | 🟦 built | |
| 30 | Sound (procedural Web Audio) | ⬜ | |
| 31 | Balance v0.6 & polish | ⬜ **then STOP: user playtest** | |

States: ⬜ not started · 🟨 in progress · 🟦 awaiting user OK · ✅ done (user approved)

#### v0.2 milestone scope (details in DESIGN §13)

**M9: Unlock rework, company tiers & licences.** Replaces "unlocks at $X lifetime earnings" with a 6-step company ladder (Garage → Startup → Colocation → Regional → National → Hyperscale). Each tier has goals (lifetime earnings + reputation + contracts completed). Reaching a tier gives free rewards (more contract slots, a bigger room cap, bigger clients) and opens **licences**: one-off cash purchases that unlock an item (UPS, CRAC, Pro Server…). Contract slots now come from tiers (3rd slot at Tier 2, about 5 minutes in), which answers the "more active contracts" request.
- Pure: `BALANCE.progression` tables, `GameState.tier` + `licences`, `src/sim/progression.ts` (goal checks, tier-up in `stepStats`, `availability()`), modifier-layer skeleton `src/sim/modifiers.ts` (slots, room cap, offer scale), `buyLicence` action, `saveVersion` 2 with v1→v2 migration (old saves keep what they'd unlocked).
- Shell: **Progress** tab (tier card, goal bars, licence list), build menu and rack tooltips show "Tier 3" or "Licence $6,000", top-bar tier chip, tier-up toast, debug "Tier +1" and a new "Unlock all".
- *Done when:* a new game starts at Tier 1 with 2 slots, reaches Tier 2 in about 5 minutes and gets a 3rd slot, Pro/CRAC/UPS are bought as licences from Progress, and a v1 save loads with its unlocks intact.

**M10: Upgrades.** 8 levelled cash upgrades (Efficient PSUs, Hot/Cold Aisles, Overclocking, Energy Deal, Bulk Purchasing, On-call Techs, Sales Team, Account Managers), opened by tier and reset on rebirth.
- Pure: `BALANCE.upgrades`, `GameState.upgrades`, full modifier layer wired into power, heat, failures/repairs, contracts, costs and action prices. `buyUpgrade` action.
- Shell: **Upgrades** tab (level pips, "now → next" effect, cost), tooltips and Stats show the modified numbers.
- *Done when:* every upgrade visibly changes the number it claims, and the §6.2 sanity check still passes at level 0. **Then stop for the user's playtest.**

**M11: Late-tier content.** Blade Server (rack slot, Tier 5 licence), Chiller (radius-3 cooling, Tier 5 licence, hotkey L), Substation (+10,000W, Tier 4 licence, hotkey G). Defs, drawing, licences, rack "+ Blade".

**M12: Rebirth & Founder Perks.** From Tier 4 the player can **sell the company** for Founder Points (◆) = `floor(sqrt(run lifetime / 2,500))`. Between runs they spend ◆ on 8 permanent perks (seed funding, grid connection, brand, investor network, fast track, bulk deals, patents, corporate office), then found a new company.
- Pure: `GameState.meta` (survives rebirth), `flags.betweenRuns`, `sellCompany` / `buyPerk` / `foundCompany` actions, perks through the modifier layer and `createInitialState(seed, meta)`. The new run's seed is drawn from the current RNG, so it stays deterministic.
- Bankruptcy no longer deletes the save. It ends the run with 0 ◆ and keeps perks. The win screen shows once per profile.
- Shell: Rebirth screen (◆ preview, kept/lost lists, two-step confirm), Perk shop screen, main menu shows run number and ◆, game over offers "Found new company".

**M13: Balance v0.2 & polish.** Extend the bot (buys licences and upgrades, rebirths at a set lifetime, multi-run mode). Tune toward the DESIGN §13.9 targets. Add hints for tiers, upgrades and rebirth. Update the README and rebuild the one-file download. **Then stop for the user's playtest.**

---

## Next up

1. **User playtest of everything since v0.2 (M14–M28)**, whenever the user wants. Pacing (B8) and releases (v0.3/v0.4/v0.5 tagged) were decided by the agent on the user's "you decide". Sound and hardware wear stay out of scope until the user asks.
2. Known gaps: rebirth run 2 is 43% faster (target 30–40%, accepted in B8); first fan wall ~Day 12 (spec D2–3); the bot never grows racks (B8 explains both).
3. Playtest feedback is always welcome; fix reported bugs alongside the current milestone.

---

## Decisions

- D0: Planning docs are `CLAUDE.md` (rules), `DESIGN.md` (how), `AGENT.md` (live state) and `SKILL.md` (subagent model/effort routing). The spec stays untouched as the source of truth. (approved: user), 2026-10-17
- D1: The user delegated all design decisions to the agent and will playtest. The agent builds M1→M4 back to back (build, tests, commit each) and stops at the M4 playtest gate. After M4, wait for the user before M5. (approved: user), 2026-10-17
- H1: Heat multiplier is 2.5, not the spec's ×2. As written the §6.2 sanity check fails (4 servers with no cooling settle at ~41°C); 2.5 gives ~46 / ~37 / ~28°C. (approved: agent, delegated by user), 2026-10-17
- C2: Contracts start at 100 satisfaction (20 straight unserved ticks to cancel). (approved: agent, delegated by user), 2026-10-17
- S1: Starting cash $5,000. M8 retunes it with the balance sim. (approved: agent, delegated by user), 2026-10-17
- K1: Build hotkeys: R rack, F fan wall, C CRAC, E PDU, U UPS. (approved: agent, delegated by user), 2026-10-17
- T2: `tick()` deep-clones the state once (structuredClone) and the `step*` systems mutate that draft in place. Actions clone once too. Purity holds at the `tick()`/action boundary, and tests deep-freeze those inputs. (approved: agent, delegated by user), 2026-10-17
- B1: Balance pass with `npm run sim`. The spec numbers produced $1M in 0.45h (bot), because offers grew 15 → 315 compute and 8 slots unlocked by $140k. New values: mains 2,000 → **900W**, starting cash 5,000 → **3,500**, electricity 0.004 → **0.0035**/W, maxComputePerRep 3 → **0.7**, repCompleted 3 → **1**, repDailyUptime 1 → **0.25**, slotsPerLifetime 20k → **200k**. Bot medians (20 seeds): fan D1.8, PDU D6.5, $25k 16m, $1M 2.3h, electricity 15%, payback ~100 ticks, 0 bankruptcies. The spec's own targets conflict (PDU by Day 4–6 on 2,000W needs ~8 servers by Day 5, which would hit $25k far sooner than 20 min), so the game-length targets were prioritised. (approved: agent, delegated by user), 2026-10-17. *The slot part is superseded by U2 in M9.*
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

### v0.2 decisions

- V0: v0.2 adds a full unlock rework, an upgrade system and a rebirth system (M9–M13). This goes past spec §14 ("Research tree" is out of scope for v0.1); user instructions in chat override the spec. Design lives in DESIGN §13; the spec stays untouched. (approved: user, in chat), 2026-10-17
- V1: Gating: build M9 → M10 back to back, then stop for a playtest. After the user's OK, build M11 → M13 back to back and stop for a playtest again. (approved: user), 2026-10-17
- U1: Unlocks become **company tiers + licences**. Six tiers, each reached by meeting all of its goals (lifetime earnings, reputation, contracts completed). Tier-ups are automatic, at most one per tick, and never go back down. Items are opened by tier and then bought once with cash as a licence. Lifetime-earnings unlock thresholds are removed. (approved: user), 2026-10-17
- U2: Contract slots, the room-size cap and offer size come from the tier (2 / 3 / 4 / 5 / 6 / 8 slots; room cap 14 / 18 / 22 / 26 / 30 / 30 cols; offer scale ×1 / 1 / 1 / 1.25 / 1.5 / 2). This replaces B1's "+1 slot per $200k" and answers the user's "more active contracts" request. It supersedes the slot curve proposed in chat (3rd slot at $25k…). (approved: user), 2026-10-17
- U3: New late-tier content so the top tiers unlock something: Blade Server, Chiller and Substation (M11). (approved: user), 2026-10-17
- UP1: Upgrades are 8 levelled cash purchases (max 2–5 levels each, geometric cost), opened by tier, reset on rebirth. Their effects reach the sim only through `src/sim/modifiers.ts`. (approved: user), 2026-10-17
- RB1: Rebirth = "Sell the company", available from Tier 4. It earns Founder Points ◆ = `floor(sqrt(run lifetime / 2,500))` (≈6 at $100k, 10 at $250k, 20 at $1M). It resets the whole run and keeps ◆, perks and profile stats. (approved: user), 2026-10-17
- RB2: Bankruptcy no longer deletes the save. It ends the run with 0 ◆ and keeps perks and unspent ◆. Only "Delete save" on the main menu wipes everything (its confirm says so). (approved: user), 2026-10-17
- RB3: The $1M win screen shows once per profile (`meta.wonEver`). Later runs get a toast and a "fastest $1M" stat. (approved: user), 2026-10-17
- RB4: Perks are bought only between runs (after a sale or a bankruptcy), on the Perk shop screen. Unspent ◆ carry over. (approved: user), 2026-10-17
- SV3: Save v2 gets its full DESIGN §13.6 shape in M9 (`upgrades` all 0, `meta = freshMeta()`, `flags.betweenRuns`), even though M10 and M12 are what use them. That way M10–M12 need no v3 bump or second migration. (approved: agent, delegated by user), 2026-10-17
- B2: M9 bot buys the Pro and CRAC licences as soon as they're open and affordable (it never places a UPS, so it skips that licence). The full licence/upgrade/rebirth bot is M13. (approved: agent, delegated by user), 2026-10-17
- RB5: Main menu "New game" no longer wipes the profile. With a company saved it asks "Abandon this company? (perks and ◆ kept)" and starts company #n+1 with the same meta (0 ◆ earned, no licences kept, its earnings added to the profile total). The unreadable-old-save prompt still starts completely fresh. Follows from RB2 (only "Delete save" wipes everything). (approved: agent, delegated by user), 2026-10-18
- RB6: Patents carries the licences into any next company, after a sale or a bankruptcy (foundCompany reads them from the finished run, so no extra meta field). `availability()` now checks the tier before ownership so kept licences still wait for their tier. Later wins show the toast "Another $1M company, on Day N" (in-game days). (approved: agent, delegated by user), 2026-10-18
- B3: M13 tuning, applied after user approval. Values: contracts.rateMin/rateMax 0.55/0.8 → **0.45/0.65**; contracts.maxComputePerRep 0.7 → **0.35**; offer scale Tiers 4/5/6 ×1.25/1.5/2 → **×1.1/1.15/1.25**; electricityPerW 0.0035 → **0.0055**; Tier 5/6 lifetime goals $300k/$750k → **$400k/$900k**; Investor Network +10%/level, base 3, max 10 → **+25%, base 2, max 6**; Fast Track −8%/level, base 3, max 5 → **−15%, base 2, max 4**. Slots stay as approved in U2. Bot medians (12 seeds, one company): Tier 2 5m, T3 18m, T4 41m, T5 83m, T6 135m, $1M 2.38h (bot targets ≈ human ÷1.4: 3.6 / 14–21 / 43 / 86 / 129m, $1M 2.2–3h), electricity 13%, upgrade spend 29% (target 15–25%; it's driven by the bot's 3× rule, and steeper upgrade growth made it worse), 0 bankruptcies; sell at $300k: ◆ 10, run 2 reaches Tier 4 31% faster (target 30–40%). Before B3: $1M 1.23h, run 2 only ~10% faster. Side effect: the first PDU moves from ~Day 6 to ~Day 11 (spec target D4–6); revisit in the v0.3 balance pass. (approved: user, "Apply B3 + tag v0.2"), 2026-10-18
- B4: The bot buys perks in priority order (Investor Network, Fast Track, Seed Funding, Corporate Office, Grid, Brand, Bulk Deals, Patents) instead of DESIGN §13.10's "cheapest first", which spent every ◆ on small start bonuses (run 2 only ~6–10% faster whatever the perk numbers). (approved: agent, delegated by user), 2026-10-18
- V2: v0.3 scope, chosen by the user in chat: detailed top-down art (code-drawn), per-rack size upgrades (4 → 8 → 12), one job per rack (Contracts, Crypto Mining, Own Hosting, Bot Farm), client types and partial service for contracts (not renewals, not priority/pins). (approved: user), 2026-10-18
- V3: v0.3 gates: build M14 → M16, stop for a playtest; then M17 → M18, stop again. (approved: user), 2026-10-18
- T3: Rack-job income runs in the compute step right after contracts (`stepWorkloads`); the tick order is unchanged. Raid rolls happen there at the day boundary. (approved: agent, delegated by user), 2026-10-18
- W2: Lifetime earnings count every job's income (tiers and ◆ use them); only contracts change reputation. Supersedes L1 for v0.3. (approved: agent, delegated by user), 2026-10-18
- C7a: Under partial service, Research Batch clients (strictness 0) are allocated after every other client, oldest first within each group. They're "happy with whatever you spare", so they take the spare instead of starving strict clients. (approved: agent, delegated by user), 2026-10-18
- V4: The user skipped the M14–M16 playtest ("just continue working on the game, you decide") and asked for more uses for servers and DDoS attacks you can prevent, then the art redo. New order: M17 new rack jobs, M18 DDoS, M19 art (with the particle, fan-speed and floor-cache ideas from the user-shared review), M20 balance. Build M17 → M20 back to back, then stop for a playtest. From that review, not taken: the ES-module rewrite (the source is already modular TS), directional heat, power circuits, 42U parts, loans, sound (spec §14 out of scope), the payout formula. (approved: user, in chat; job and DDoS design delegated), 2026-10-18
- V8: v0.6 scope, after the user said "keep working on the game" and approved the plan: server wear with servicing (review §2.3.3; left out of v0.5) and procedural sound (review §4; spec §14 had it out of scope, the plan approval is the OK). Build M29 → M31, then stop for a playtest. Not taken: loans, directional heat, power circuits, 42U parts, payout formula. (approved: user, plan approval; details agent), 2026-10-24
- SV7: Save v6 with a v5 → v6 migration: every server gets `wear: 0`, state gets the wear RNG stream (seed ^ `wear.rngSalt`) and counters, `meta.serviced` starts at 0. (approved: agent, delegated by user, V8), 2026-10-24
- W1: Wear details (DESIGN §18.1–18.2): failures roll on their own stream so existing seeds keep their main-RNG outcomes; servicing is instant and per rack; its cost reuses `repairCostMult` instead of a new modifier; a finished repair resets wear; Maintenance Crew level 1 also auto-services. (approved: agent, delegated by user, V8), 2026-10-24
- V7: v0.5 scope, asked for by the user in chat ("add animations for a rebirth, make a skill tree, add Gemini's custom CPU and stuff"): server builds (CPU, memory, GPU/ASIC, PSU) per rack, the Founder Perks turned into a Founder Skill Tree, and rebirth cinematics. Interpretations: the skill tree is the rebirth (◆) tree; "custom CPU and stuff" is the review's component section without 42U heights or hardware wear. Build M25 → M28, then stop. (approved: user, in chat; details agent), 2026-10-18
- SB1: Builds are per rack: all servers in a rack share its build (`Entity.build?`, missing = all Standard, the identity). New servers pay chassis + parts; selling refunds 50% of both; refitting pays new parts and refunds 50% of replaced parts per server and reboots the rack. (approved: agent, delegated by user), 2026-10-18
- ST1: The Founder Skill Tree has 19 nodes in 4 branches under a free root. A node needs its parent at level ≥ 1; old perks keep ids, costs and effects; levels bought before the tree are grandfathered. 11 new nodes (DESIGN §17.2). (approved: agent, delegated by user), 2026-10-18
- SV6: Save v5 with a v4 → v5 migration: the 11 new skills start at 0, everything else is kept. (approved: agent, delegated by user), 2026-10-18
- ST2: Maintenance Crew auto-repair runs in the timers step (tick order unchanged): failed servers, lowest id first, only while cash covers the repair. (approved: agent, delegated by user), 2026-10-18
- RA1: Rebirth animations are shell-only cinematics (`ui.cinematic`); the sim pauses during them; click, Esc or Space skips; reduced motion shortens them. (approved: agent, delegated by user), 2026-10-18
- V6: The user said "just keep working on the game" again after M21. The agent plans and builds v0.4 (DESIGN §16): quality of life, telemetry, achievements and a pacing nudge, with no new sim mechanics. Sound (spec §14 out of scope) and tagging or releasing `v0.3` still wait for the user's explicit OK. Build M22 → M24, then stop. (approved: user, in chat; scope chosen by agent), 2026-10-18
- V5: After M20 the user said "continue working on the game" without playtest feedback. The agent continues with polish inside the v0.3 scope (M21: onboarding for the new systems), adds no new features beyond §14–§15, and doesn't tag or release `v0.3` without the user's OK. (approved: user, in chat; scope chosen by agent), 2026-10-18
- DD2: A company's first DDoS attack is a half-strength probe (`ddos.firstMult` 0.5), so new players learn the warning and the defences before an attack can really hurt. (approved: agent, delegated by user), 2026-10-18
- W3: Science Grid is the one job besides contracts that changes reputation (it's the job's point). It has diminishing returns, so it can't replace contracts. (approved: agent, delegated by user), 2026-10-18
- DD1: DDoS attacks (DESIGN §15.2): from Tier 2, on their own RNG stream, with a 3-tick warning. Strength is relative to public compute (Contracts + Hosting + HFT). Defence comes from Firewalls (new entity, hotkey X), the DDoS Shield job and the Traffic Filtering upgrade. A leak scales public compute down; a fully absorbed attack gives +1 reputation. (approved: agent, delegated by user), 2026-10-18
- SV5: Save v4 with a v3 → v4 migration. Training, trading, ddos, the Traffic Filtering upgrade and the new job-income keys all land in M17. (approved: agent, delegated by user), 2026-10-18
- B8: Pacing and upgrade target, delegated by the user ("you decide"). Contract pay rate 0.45–0.65 → **0.34–0.5**, electricity 0.0055 → **0.0042**/W (the pay cut alone pushed electricity to 25–34% of gross), Tier 2 lifetime goal $5k → **$3.5k** (keeps Tier 2 at ~5 min). Upgrade target 15–25% → **40–55% of gross up to $1M**: upgrades are the main money sink (the list costs ~$1.46M), and making them cheaper would speed the game up instead. Bot (10 seeds): Tiers 2–6 at 6.7 / 26.5 / 47 / 93 / 123 min, **$1M 2.14h (≈3.0h for a person, target 3–4h)**, electricity 19.9% / upgrades 48% to $1M, jobs 36% of gross, DDoS 97% repelled, 0 bankruptcies; rebirth: ◆ 10, run 2 Tier 4 43% faster (target 30–40%, accepted: rebirth should feel strong), run 3 another 18%. Not changed: first fan wall ~Day 12 (heat stays under 35°C early on 700W mains; a fan wall is optional early), rack growth (costs more per slot than a new rack, so it's a floor-shortage tool). (approved: agent, delegated by user), 2026-10-18
- B7: The bot report measures electricity and upgrade shares at the $1M mark as well as over the whole run (DESIGN §13.10 means a run's gross, not 2,000 days). The bot's upgrade headroom goes back from 1.5× to 3× (M13's value); 1.5× was chasing the diluted figure. Bot (10 seeds): Tiers 2–6 at 6.7 / 21 / 38 / 80 / 104 min, $1M 1.83h (was 1.91h), upgrades 48% / electricity 21% to $1M; rebirth: ◆ 10, run 2 Tier 4 37% faster. No game numbers changed. (approved: agent, delegated by user, V6), 2026-10-18
- B6: M24 pacing nudge: hosting inflow 1 → **0.6** users/tick and growth 0.004 → **0.0025**, AI Training $0.45 → **$0.38** per compute-hour, HFT base $0.15 → **$0.13**. Bot (8 seeds): $1M 1.91h → **1.93h**, job share 28% → 26%, Tiers 2–6 at 6.7 / 21 / 39 / 84 / 111 min. Overall pace barely responds to job rates (compounding reinvestment); reaching 2.2h would need roughly halving job pay, which would make jobs feel pointless, so that call waits for the playtest. (approved: agent, delegated by user, V6), 2026-10-18
- B5: M20 tuning with rack jobs in the bot (it runs one job rack at a time up to its contract compute, keeps Firewalls at 80% of public compute, grows a rack before expanding the room when it's out of floor). Jobs pay well per server but saturate early, and the late game leans less on contract size: mining $0.5 → **$0.4** per compute, soft cap 400 → **70**; hosting $0.055 → **$0.03** per user, cap 1,500 + 40 × rep → **600 + 15 × rep**; AI Training $1 → **$0.45** per compute-hour, soft cap 800 → **90**; HFT base $0.35 → **$0.15**, soft cap 600 → **80**; bot-farm suspicion decay 0.3 → **0.1** (small farms now build suspicion); mains 900 → **700W** (first PDU ~Day 4); Tier 5 goal $400k → **$550k**; offer scale Tiers 4/5/6 ×1.1/1.15/1.25 → **×1/1/1.1**; rack growth 8 / 12 slots $2,500 / $6,000 → **$1,200 / $3,000** (it cost more per slot than expanding the room); bot upgrade headroom 3× → 1.5×. Bot medians (10 seeds): Tier 2–6 at 6.7 / 21 / 39 / 83 / 109 min, $1M **1.91h** (2.34h if it ignores jobs; 1.25h before tuning), job income 27% (hosting 10, HFT 8, training 7, mining 3), electricity 15.6%, first PDU Day 3.6, DDoS 98% repelled, 0 bankruptcies; sell at $300k: ◆ 10, run 2 reaches Tier 4 42% faster. Under the target $1M of 2.2–3h for the bot: flagged for the playtest. (approved: agent, delegated by user, V4), 2026-10-18
- SV4: Save v3 with a v2 → v3 migration (rack jobs, contract types, market, hosting, bot farm). (approved: agent, delegated by user), 2026-10-18
- SV2: `saveVersion` 2 with a v1 → v2 migration in `save.ts`. Old saves keep their progress: tier is the highest whose goals are met, and licences are granted for everything the old thresholds had unlocked. The storage key stays `sft.save.v1`. (approved: agent, delegated by user), 2026-10-17

## Open questions (need user answers; they block the tagged milestone)

- None blocking. V1, U1–U3, UP1 (with the DESIGN §13.4 upgrade list) and RB1–RB4 (with the DESIGN §13.5 perk list) were approved by the user on 2026-10-17.
- The previous chat question ("change the slot curve to 3rd at $25k…?") is folded into U2. No separate change will be made.

---

## Gotchas

- The workspace-level `../CLAUDE.md` lists six projects and doesn't include this folder yet. That's expected. Don't edit the parent file unless the user asks.
- Windows host: the shell is PowerShell, with Git Bash also available. Use `npm run …` scripts, never shell-specific one-liners in `package.json`.
- `npm run sim` must run TypeScript under Node. Use `tsx` (dev dependency).
- Never use `Math.random()`, `Date.now()` or `performance.now()` in the pure core. The loop's `performance.now()` and the new-game seed belong in the shell. **v0.2:** the seed for a run started by `foundCompany` comes from the current run's RNG (pure), not the shell.
- Decision IDs (H1, C2, S1…) are not milestone numbers (M1–M13). Commits use `M<n>:`.

- UI panels re-render from HTML strings only when the string changes (`setHTML`), and buttons act on **pointerdown** through delegated `data-act` handlers (`game.acts`). Don't switch to `click`: a re-render between press and release eats it.

- On this Windows host Vite's file watcher can **miss rapid back-to-back edits** and keep serving a stale module. If the browser acts like old code while tests pass, restart the dev server. Also: the hidden preview pane throttles requestAnimationFrame, so the clock won't run during automated checks. Use the debug "Skip 24 ticks" button instead.

- `offersRefreshAt` (and the day boundary) are **tick counts**: the refresh happens in the tick that brings `tick + 1` up to it. Using `d.tick >= x` fires one tick late.

- Never use `window.confirm/alert/prompt`. They're silently blocked in embedded browser panes. Use an in-panel two-step confirm (see `confirmCancelId`).
- `main.ts` ignores a second press within 350ms at the same spot when it would hit a *different* `data-act` (a button that re-rendered under a double-click). Repeating the same act is still allowed.

- Automated browser checks: use `window.__game` (DEV only) to set state or call `runTicks`. A screenshot forces a frame when the pane throttles rAF.

- Tests must take tunable numbers from `BALANCE` (e.g. mains, electricity, rep gains), never literals, or every balance pass breaks them. `tests/power.test.ts` shows the pattern (`FIT = floor(mainsW / watts)`).

- **v0.2:** once M10 lands, sim code must read server/entity stats through `src/sim/modifiers.ts` (`mods(s)`, `serverStats`, `entityStats`, `priceOf`), never straight from `BALANCE.servers` / `BALANCE.entities`. A fresh state with no upgrades or perks must give exactly the v0.1 numbers (identity test), so the old tests keep passing.

- Git Bash on this host can't take a heredoc whose body has JS template literals (backticks + `${}`): the command fails to parse. Write patch scripts with the Write tool (or use Edit), then run them with `node`.

- v0.2 numbers that the UI shows (slots, room cap, offer scale) come from `mods(s)` in `src/sim/modifiers.ts`, and lock text from `availability()` / `lockText()` in `src/sim/progression.ts`. `contractSlots(s)` is now a thin wrapper over `mods(s).slots`.

- The top of this file was broken from M1 to M8 (a patch script cut the header). It was restored on 2026-10-17. Edit this file with `Edit`/`Write`, not regex patch scripts.

---

## Changelog (newest first)

- 2026-10-24: M29 Server wear (V8, SV7, W1). `Server.wear`, `state.wear` (own RNG stream, failure count), `meta.serviced`; save v6. `stepWear` inside `stepFailures`: hot ×3, critical ×8, mining/training ×1.5; worn (≥0.6) servers may fail (up to 1%/tick). `serviceRack` / `serviceAll` / `serviceRackCost` / `wornRacks` in actions; repairs and Maintenance Crew reset wear. UI: health bars and Service button in the rack inspector, 🧰 Service-all in the top bar, amber LEDs and wrench tag on the canvas, `wear` tip. 13 new tests (276). Checked in the browser preview.
- 2026-10-18: Balance B8: lower contract pay, cheaper electricity, Tier 2 goal $3.5k, upgrade target 40–55% to $1M. $1M ≈ 3.0h for a person. 263 tests pass.
- 2026-10-18: Bot measurement fix (B7): electricity and upgrade shares measured at $1M; bot upgrade headroom back to 3×. No game changes. 263 tests pass, build passes.
- 2026-10-18: M28 Balance v0.5 & polish. Bot (10 seeds): Tier 2–6 at 6.7 / 21 / 38 / 83 / 109 min, $1M 1.91h (unchanged by builds), electricity 14.1% (Titanium PSUs), job income 26%, DDoS 99% repelled, 0 bankruptcies; sell at $300k: ◆ 10, run 2 reaches Tier 4 39% faster (target 30–40%), run 3 another 13%. No number changes needed. Tier-ups and the Progress tab now list the server parts each tier opens (`partsOpenedAt`). README covers builds, the skill tree and skipping the sale animation. Rebuilt the download.

- 2026-10-18: M27 Rebirth animations (RA1). `ui.cinematic` (sale / found), `ui.treeRevealUntil`, `ui.perkBurst`; `src/render/motion.ts` (durations from `BALANCE.ui`, × `reducedMotion` under prefers-reduced-motion, easing). Sale (4.6 s): the room powers down in a left-to-right sweep (racks go dark with spark bursts, fans stop, cooling glow off), the screen dims, a SOLD stamp slams in, Founder Points count up with ◆ gems flying in, then the tree reveals itself (nodes pop in by depth, links draw). Buying a node bumps it with a ring burst and "−◆ n" floating up; links to its children glow and the children pulse. Found (3.2 s): floor panels flip in from the centre, then walls drop in, under a "Founded · Company #n · Tier · skills" title card. The sim pauses during cinematics (`activeScreen` = 'cinematic'); click, Space, Enter or Esc skips. Also: particles clear when a company resets; tree selected/maxed rings now beat the branch colour.

- 2026-10-18: M26 Founder Skill Tree (ST1, ST2, SV6). `src/sim/skilltree.ts` (`TREE`, `perkParent`, `perkReachable`, `perkChildren`): 19 nodes in Capital / Infrastructure / Reputation / Operations under a free root; the 8 old perks keep ids, costs and effects; 11 new: Venture Fund (rack-job income), Golden Parachute (`salePoints`), Solar Subsidies (electricity), Prefab Datacenter (starting columns), Silicon Partners (part prices), Cooling Research, Client Relations (under-served satisfaction loss), Maintenance Crew (auto-repair in the timers step + cheaper repairs), Hardened Network (DDoS strength), Insurance (raid fines), Head Start (start at Tier 2). New `Mods` fields `jobPayMult`, `partPriceMult`, `raidFineMult`, `autoRepair`. `buyPerkError` needs the parent; old levels are grandfathered. Save v5. UI: the Perk shop is now an SVG tree (branch colours, locked / open / affordable-pulsing / owned / maxed nodes, lit links) with a detail card and Buy button; wording says skills. Bot buys tree nodes in priority order, parents on the way. 12 new tests.

- 2026-10-18: M25 Server builds (SB1). `BALANCE.parts` (CPU Standard / High-Clock / Many-Core, Memory Standard / High-Memory, Accelerator None / ASIC / GPU, PSU Standard / Titanium; tier, price share of the chassis, watts, heat, compute by job). `Entity.build?` on racks (missing = `DEFAULT_BUILD`, the identity). `placedStats(s, kind, rack)` now feeds compute, heat, power, the repair timer and actions; `serverWatts` takes the rack. `partPrice` / `buildPrice` / `serverPriceIn`; new servers pay chassis + parts, `serverRefund` returns 50% of both, `refitCost` / `setRackBuild(Error)` refit a rack (new parts minus 50% of replaced ones, reboots it, warns on overload). UI: Build card per rack (part buttons with refit cost, effect for the rack's job, tier locks; summary multipliers), server prices and refunds include parts. Art: faceplate marks per part (CPU mark, memory ticks, GPU stripe, ASIC chip, Titanium tag). Bot fits each new rack for its job. 14 new tests.

- 2026-10-18: M24 Achievements & pacing. `src/sim/achievements.ts`: 16 profile achievements (Open for Business, Colocation, Hyperscaler, Millionaire, Packed, Cutting Edge, Shields Up, Fortress, Model Citizen, Five Nines, Going Viral, Busted, Household Name, Second Act, Full Floor, Diversified), pure predicates with thresholds in `BALANCE.achievements`, checked in `stepStats` right after the tier-up (no tick-order change), stored in `meta.achievements` (kept across companies; older v4 saves get `[]` on load, no version bump). Toast on unlock, Achievements card on the Progress tab. Pacing nudge B6. README mentions Fill, Repair all, History and achievements. 20 new tests.

- 2026-10-18: M23 Telemetry. Stats › History card: stacked income (contracts vs other jobs), power draw against capacity, hottest tile against the warning and critical lines, over the last 72 ticks (`BALANCE.ui.historyTicks`), as inline SVG. History is shell-only (`src/render/history.ts`, `ui.history`, sampled after each tick in `game.runTicks`, cleared on reset, not saved). PUE readout from a pure `pue()` / `serverDrawOf()` in `sim/power.ts`. 1 new test.

- 2026-10-18: M22 Quality of life. Pure actions `fillRack` / `fillRackError` / `fillRackPlan` (fill empty slots with one kind while cash lasts; servers that don't fit the power wait tripped, N1) and `repairAll` / `repairAllCost` / `failedServers` (lowest id first while cash lasts). UI: "Fill n× Basic · $x" buttons on racks with 2+ empty slots, a top-bar 🔧 Repair-all button while servers have failed, two-step sell for a rack holding servers (`ui.confirmSellId`, in-panel). 6 new tests.

- 2026-10-18: M21 v0.3 onboarding polish (V5). Tier-up toasts and the Progress tab's Unlocks list now name the rack jobs, rack sizes and client types each tier opens (`jobsOpenedAt`, `rackSizesOpenedAt`, `clientTypesOpenedAt`, `v03UnlockLines`). Two new one-time tips: rack jobs (once a job besides Contracts is open and you own a rack) and DDoS (while an attack is announced and you have no defence; it outranks the other tips). The first DDoS attack is a half-strength probe (DD2). Job blurbs take their heat numbers from `balance.ts`. Review fix: an attack on a company with no public services now says it hit nothing (was "knocked out 0%"). 3 new tests.

- 2026-10-18: M20 Balance v0.3 & polish. Tuning B5 (see Decisions). Bot: rack jobs (Science when reputation is the only goal left, else HFT > AI Training > Own Hosting > Mining; never a bot farm), one server at a time up to its contract compute with 3× headroom, rack growth before room expansion when out of floor, contract capacity counted on Contracts racks only, new report lines (job income share and per job, first rack expansion, DDoS repelled). README: rack jobs, rack size, DDoS and the Firewall hotkey. Tests: bot runs jobs and defends against DDoS; a 2-server bot farm builds suspicion. Rebuilt the one-file download.

- 2026-10-18: M19 Detailed top-down art + VFX. New `src/render/art.ts` (drawing kit, sprite cache at 3× scale, every entity) and `src/render/particles.ts` (fixed pool of 420: smoke from failed servers, sparks on new trips, CRAC/Chiller mist, heat shimmer over racks above 35°C). Raised-floor panels with bevels, worn variants and perforated vents in the cold aisle (tiles next to cooling); brick walls with a lit lip. Racks: metal cabinet with rails and vents, a faceplate per server kind (Basic vents, Pro blue trim, Blade modules), blanking plates, status tints and LEDs (online flicker, restarting pulse, failed blink, repairing), link LEDs on public jobs, job accent strip and vector badge (coin, shield, globe, robot, atom, neural net, chart), warm glow on mining and training racks, red flash on DDoS leaks. Fans spin with the cooling load (eased); CRAC louvres and twin fans, Chiller fins and coolant pipes, PDU sockets with a live load meter, UPS charge bars, Substation fins, insulators and hazard stripes, Firewall bricks with port LEDs and a shield arc during attacks. Soft shadows, corner-bracket selection and ghost, glowing heat alerts, build-menu thumbnails (hidden below 1200px), DEV fps readout. Perf: each rack's static look is one cached sprite keyed by contents, LED halos are cached sprites, fine detail is skipped when zoomed out: a full 30×6 room of 12-slot racks draws in 6.6–9.2 ms (was 18). Fixed: negative particle radius when the frame clock went backwards.

- 2026-10-18: M18 DDoS attacks & defence (DD1). `src/sim/ddos.ts`: from Tier 2 attacks are scheduled on their own RNG stream (first 48–96 ticks after Tier 2, then every 72–144), announced 3 ticks ahead by a Threat intel toast, and last 6–12 ticks. Strength = 50–120% of public compute (Contracts + Hosting + HFT), at least 20, × Traffic Filtering. Defence = Firewalls × 50 (new entity, Tier 2 licence $2,000, $2,500, 150W, hotkey X) + DDoS Shield compute × 3. A leak scales public compute through `ddosFactor` (contracts via `allocate`, hosting, HFT, which also loses its streak); a fully absorbed attack gives +1 rep. Wired into the compute step (`noteDdos`), timers (exact duration, T1) and events (schedule). UI: top-bar chip (incoming / leaking / blocked), Stats › DDoS defence card, Firewall info, public racks flash red while it leaks, debug Trigger DDoS. Bot buys the Firewall licence and keeps Firewalls at 80% of public compute or the announced attack (pacing unchanged: $1M 2.23h). Fixed: fractional compute in the Contract compute card and offer cards. 16 new tests.

- 2026-10-18: M17 More rack jobs. Save v4 (SV5) with a v3 → v4 migration; the full v4 shape lands now (`training`, `trading`, `ddos`, `upgrades.filtering`, new job-income keys). Jobs are now 8, in tier order: DDoS Shield (T2, earns nothing, absorbs attacks from M18), Science Grid (T3, reputation + a small grant with a soft cap, W3), AI Training (T4, lump-sum runs that grow 20% each, checkpoints every 25%, a drop in training compute rolls back to the last checkpoint, heat ×1.5) and HFT Trading (T5, needs a UPS, pay ×1 → ×3.5 over 48 ticks of unbroken uptime). `softCapped()` is shared with mining. Traffic Filtering upgrade defined (`mods().ddosMult`). UI: job colours, Jobs card rows (shield absorb, science rep/day, training bar with checkpoint marks and ETA, HFT multiplier bar). 18 new tests.

- 2026-10-18: M16 Client types & partial service. `BALANCE.clientTypes` (Web Host, Streaming ×1.15 with evening ×1.5 / night ×0.5 demand, Research Batch ×0.85 never loses satisfaction and is served last (C7a), Fintech ×1.4, 2.5× strict, needs a UPS to accept), weighted type pick by tier (no extra RNG at Tier 1), type-flavoured client names. `allocate()` now returns per-contract `fraction`; pay and satisfaction loss scale with it (C7); uptime and the daily bonus count only full service. UI: type badge and rule on every card, "served 80%" in amber, evening/night note. Fixed: the heat sanity test relied on no heatwave landing (now quiet); the 1100/1200px top-bar rules never applied (lost to the base rule) and the bar overflowed at 900px. 8 new tests. Bot pacing unchanged ($1M 2.23h).

- 2026-10-18: M15 Own hosting & bot farm. Hosting: users need 0.1 compute each and pay $0.055 per served user per tick; fully served they grow (inflow + logistic toward 1,500 + 40 × reputation), short of compute they churn in proportion. Bot farm: $0.85 per compute, suspicion +0.01 per compute per tick, −0.3 per tick; a raid roll at each day boundary ((suspicion/100)² × 0.6, main RNG, only while suspicion > 0) fines 24 ticks of farm income, costs 10 rep, fails every bot-farm server and resets suspicion; warnings at 50% and 80%. UI: hosting users / cap / status and a suspicion bar in the Jobs card, 🕵 chip in the top bar. Balance note for M18: under ~30 compute a bot farm never builds suspicion. 8 new tests.

- 2026-10-18: M14 Bigger racks, rack jobs, crypto mining. Save v3 (SV4) with a v2 → v3 migration; the full v3 shape lands now (`job`, client `type`, `market`, `hosting`, `botfarm`, `jobIncome`). `expandRack` (4 → 8 → 12 slots at Tier 2/4, refund includes size steps), `setRackJob` (reboots running servers, jobs open by tier), contracts only use Contracts-job compute (`jobCompute`), mining racks ×1.25 heat. `src/sim/workloads.ts`: coin price walk on its own RNG stream (`market.rng`, so the main stream is unchanged), daily boom/crash, diminishing returns, mining income into cash and lifetime (W2). UI: rack card with Expand and four job buttons, Jobs card in Stats with coin price, trend and sparkline, job badge on the map, tighter pips for 8/12-slot racks. 12 new tests.

- 2026-10-18: Planned v0.3 at the user's request: DESIGN §14 (bigger racks, rack jobs with crypto mining, own hosting and bot farm, client types with partial service, detailed art), decisions V2, V3, T3, W2, SV4, milestones M14–M18. Reviewed contracts: shallow choices, all-or-nothing service, satisfaction only a countdown, no loyalty, compute location irrelevant. The user picked client types and partial service. Released v0.2 on GitHub.

- 2026-10-18: Applied tuning B3 (user approved). Bot, 12 seeds: Tier 2–6 at 5 / 18 / 41 / 83 / 135 min, $1M 2.38h, electricity 13%, upgrades 29%, first PDU Day 11. Tagged release v0.2.

- 2026-10-18: M13 Balance v0.2 & polish. Bot rewritten for v0.2 (`runProfile`, `--runs`, `--rebirthAt`): licences in DESIGN §13.10 order and one UPS, cheapest upgrade at 3× headroom, Blade > Pro > Basic, Substation before PDU, Chiller swaps from Tier 5, sells and buys perks (B4), all numbers through `mods()`; report adds tier times, licence times, upgrade share, ◆ and run-over-run speed-up. Tuning proposal B3 (not applied; pending user). v0.2 tips (new tier → Progress, affordable upgrade → Upgrades, Tier 4 → sell), closed for good per profile via `flags.tipsDismissed` (older v2 saves default it). README "How to play" covers tiers, licences, upgrades, rebirth and the G/L hotkeys. Tests: bot deterministic with 3 runs, run 2 reaches Tier 4 faster on every seed, tips persist across companies, older v2 save loads. Rebuilt the one-file download.

- 2026-10-18: M12 Rebirth & Founder Perks. `BALANCE.rebirth` and `BALANCE.perks`; perks feed `mods()` (mains, pay, goal mult, upgrade prices, +slots) and `createInitialState(seed, meta, licences)` (cash, reputation, Patents licences). Actions: `founderPointsFor`, `nextPointAt`, `sellCompany(+Error)`, `buyPerk(+Error)` (between runs only), `foundCompany` (seed from the old run's RNG), `abandonCompany` (RB5), `debugAddPoints`, `debugSellCompany`; board actions refuse between runs; `tick()` is a no-op between runs. Win screen once per profile with `meta.fastest1MTicks` (RB3). Bankruptcy keeps the save (autosave runs during game over and between runs). Screens: Rebirth (◆ preview, keep/lose lists, two-step confirm), Perk shop (pips, now → next, ◆ prices, Found company #n), game over → Perk shop, win screen offers selling, menu shows "Company #n · ◆ x" and two-step New game / Delete save. Progress tab Sell panel from Tier 3, top-bar ◆ chip, violet `--meta` token. Fixed: licences kept by Patents skipped their tier check. 15 new tests.

- 2026-10-18: M11 Late-tier content. Substation (+10,000W, hotkey G, Tier 4 licence $10k), Chiller (40 cooling, radius 3, 2,000W, hotkey L, Tier 5 licence $20k), Blade Server (150 compute, 1,600W, 20 heat, Tier 5 licence $30k). Defs in `balance.ts`, kinds in `state.ts`, labels/hotkeys/`SERVER_SHORT`/`SERVER_KINDS` in `entities.ts`, flat-shape drawing, Info rows, "+ Blade" appears once Tier 5 is reached (slot rows wrap). v1 migration never grants late-tier licences. Tests: Substation capacity, Chiller 7×7 and corner clipping, Chiller draw, Blade stats, tier→licence→open gating, newest-first tripping with mixed kinds.

- 2026-10-18: M9+M10 review (5 opus reviewers, 3 adversarial verifiers per finding; user said "continue" past the playtest gate). 11 candidates, 4 confirmed and fixed: tier glow and licence-row highlight restarted on every re-render (now a steady tint for the window, no CSS animation); Progress "Unlocks" and the tier-up toast now name the upgrades a tier opens (labels moved to `entities.ts`); added a migration test where the goal-derived tier beats the licence tier and a wide room is kept; the Overclocking test derives its contract size from BALANCE.

- 2026-10-17: M10 Upgrades. `BALANCE.upgrades` (8 upgrades, additive per level); full `Mods` in `src/sim/modifiers.ts` (`modsWith`, `serverStats`, `coolingOf`, `priceOf`, `repairCostOf`, `effectivePay`, `upgradePrice`), `ctx.mods` built once per tick and wired into power (watts, mains), heat (server heat, cooling), timers (repair watts), contracts (compute, pay at payout incl. bonus/penalty, satisfaction loss), costs (electricity) and actions (prices, 50% refund of the current price, repair cost and ticks). `buyUpgrade` / `buyUpgradeError`, `debugMaxUpgrades`. UI: Upgrades tab (level pips, "now → next", Buy), effective pay on contracts and offers, upgraded numbers in rack info, tooltips and build menu, electricity per tick in Stats; right-panel tabs size by label so five fit at 272px. Tests: identity, each upgrade changes only its own numbers, each reaches its system, price curve, rejections, flicker still 2 ticks with On-call maxed. Bot unchanged (doesn't buy upgrades until M13).

- 2026-10-17: M9 Unlock rework. User approved all v0.2 defaults. `BALANCE.progression` (6 tiers, licences, v1 thresholds for migration); `GameState.tier`, `licences`, plus `upgrades`/`meta`/`flags.betweenRuns` (SV3); `src/sim/modifiers.ts` (`mods()`: slots, room cap, offer scale, goal mult); `src/sim/progression.ts` (goals, `stepTierUp` in `stepStats`, `availability()`, lock text); `buyLicence`, `expandBlock`, `debugTierUp` actions; save v2 with v1→v2 migration. UI: Progress tab (tier card, goal bars, unlocks, licences), top-bar tier chip with goal tooltip, 2s glow on tier-up, build menu and "+ Pro" lock labels, a licence-locked item jumps to its highlighted licence row, debug Tier +1 / Unlock all. Removed the v0.1 lifetime unlocks, unlock toasts and the $200k slot curve. Bot (10 seeds, median): Tier 2 at 4.4m, T3 18m, T4 31m, T5 49m, T6 69m, $1M 1.24h (was 2.3h): faster, as DESIGN §13.10 predicted; M13 retunes.

- 2026-10-17: Planned v0.2 at the user's request (unlock rework, upgrade system, rebirth system). Added M9–M13 to the tracker, decisions V0–V1, U1–U3, UP1, RB1–RB4 and SV2, and DESIGN §13 (tiers, licences, upgrades, perks, modifier layer, save v2, UI, bot, pacing targets, tests). Starting values were calibrated with a bot probe (8 seeds, median): $5k at 4 min, $25k at 18 min (rep 26, 11 done), $100k at 45 min (rep 56, 30 done), $300k at 84 min (rep 100, 59 done), $750k at 125 min, $1M at 140 min; slots stayed at 2 until ~$300k. Also restored this file's broken header and corrected the milestone tracker (M1–M7 ✅, M8 🟦). Updated CLAUDE.md (v0.2 scope and gates) and SKILL.md (M9–M13 routing).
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
