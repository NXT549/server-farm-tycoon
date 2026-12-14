# Milestone history

Moved verbatim from AGENT.md on 2026-10-24. The live status is in AGENT.md.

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
| 30 | Sound (procedural Web Audio) | 🟦 built | |
| 31 | Balance v0.6 & polish | 🟦 built (user said "keep working" without a playtest, V9) | |
| **v0.7** | | | |
| 32 | Locations | 🟦 built | |
| 33 | Bank | 🟦 built | |
| 34 | Balance v0.7 & polish | 🟦 built | |
| — | Balance B7 (bot measures shares at $1M) and B8 (pacing: $1M ≈ 3h for a person) | 🟦 built | |
| 35 | First-run tutorial with animations | 🟦 built | |
| — | Docs tidy: slim CLAUDE.md/AGENT.md, DESIGN split into docs/design, history to docs/history | ✅ | |
| 36 | Handbook (24 chapters, B / 📖) | 🟦 built | |
| 37 | Feature guides (23, one per feature) | 🟦 built | |
| 38 | Guides polish, README, download | 🟦 built; **STOP: user playtest** | |
| **v0.8** | | | |
| 39 | Time-of-use prices and Battery Banks | 🟦 built | |
| 40 | Rooftop Solar, day and night, Energy chart | 🟦 built | |
| 41 | Balance v0.8 & polish | 🟦 built (user asked for the studio pivot, V13) | |
| **v0.9** | | | |
| 42 | Clusters and cables | 🟦 built | |
| 43 | Studio and live games: development, release, players, fans, DLC and updates | 🟦 built | |
| 44 | Focus: retire side jobs; tiers, tutorial, Handbook | 🟦 built | |
| 45 | Balance v0.9 & polish | 🟦 built (user said "keep working", V14) | |
| **v1.0** | | | |
| 46 | Hype and marketing | 🟦 built | |
| 47 | Calendar, holidays and live events | 🟦 built | |
| 48 | Rival studios and the Game Awards | 🟦 built | |
| 49 | Balance v1.0 & polish | 🟦 built; the user played it (V15) | |
| **v2.0 Eras** | | | |
| 50 | Design, progression (eras, tech from doing), save v12 | 🟦 built | |
| 51 | The new UI shell | 🟦 built | |
| 52 | The Basement and the MMO | 🟦 built | |
| 53 | Remote sites, the Network map, Founder's Calls | 🟦 built | |
| 54 | The automation endgame: autopilots, the Course, the finale | 🟦 built | |
| 55 | Balance v2.0 & polish | 🟦 built; **STOP: user playtest** | |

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

### V21: the Windows 98 redesign (M85–M102)

Requested by the owner in chat on 2026-11-28 (decision V21); design in `docs/design/27-win98.md` (DESIGN §27). Built back to back to the Phase 11 release candidate, then stop for the owner's playtest.

| # | Milestone | State |
|---|---|---|
| M85 | The design; V21 and its decisions | done |
| M86 | The desktop and the kit; every panel and screen restyled; early check-in | done |
| M87 | Programs rebuilt; the Upgrade Impact box | done |
| M88 | Dialogs, Settings, the Start menu | done |
| M89 | Room 9.1 and 9.2: renderer, static layer, entities, tenants, overlays, ghost, selection in pixel art; screenshot baselines; the owner's art pass | done |
| M90 | Folded into M89 (RB-L14) | done |
| M91 | Help, the balloon tutorial, debug (8.10–8.12) | done |
| M92 | Phase 8's checks: e2e smoke, file:// boot, Tab, render counts | done |
| M93 | Decision 1: parity retired, traces from the core bot, emoji strings cleaned | done |
| M94 | Research | done |
| M95 | Tune-up | done |
| M96 | Projects on the globe | done |
| M97 | The living Log, Records, Timeline | done |
| M98 | Balance pass | done (measured; stall gap logged in B18) |
| M99 | 9.3: fx, session flow, the globe, cinematics | open (RB-L23) |
| M100 | 9.4: audio | done |
| M101 | Phase 10: packaging | partly: CI artifact; CSP, pack and release workflow open (RB-L23) |
| M102 | Phase 11: save adoption, release candidate (stop) | done: 11.1 and `3.0.0-rc.1`; waits for the owner's playtest |

### V22: a data-centre tycoon about automating everything (M103–M108)

Requested by the owner in chat on 2026-12-12 (decision V22); design in `docs/design/28-automation.md` (DESIGN §28). Built back to back, then stop for the owner's playtest. Developed on the session branch `claude/adoring-ride-d77x93`; merging to `master` (which GitHub Pages publishes) waits for the owner's OK.

| # | Milestone | State |
|---|---|---|
| M103 | The design; V22 and its decisions | done |
| M104 | Clients become the business: the studio retired, hosting, the anchor, renewals, client types, goals, schema 17 | done |
| M105 | Scripts: learning, levels, fees, the runner, automation level, Hands-off, lights out, schema 18 | done |
| M106 | The Automation program and its desktop pieces | done |
| M107 | The words: tutorial, briefings, story, achievements, Handbook, README | done |
| M108 | Balance and polish (B21); stop for the playtest | done |

### V23: refining the UI (M109–M114)

Requested by the owner in chat on 2026-12-13 ("continue refining the game ui etc", decision V23); the scope is the agent's. Built back to back, then stop for the owner's playtest of V22 and V23 together. Developed on the session branch `claude/adoring-ride-d77x93`.

| # | Milestone | State |
|---|---|---|
| M109 | The bugs: badges, words, Statistics at 1280×720, the phone's toast and Era Setup, the first alert (UI2–UI4) | done |
| M110 | The room fits its window; the room overview (UI5) | done |
| M111 | Wide screens, the Log's filters, offers say how short they are (UI6) | done |
| M112 | Effects in the room; script markers (UI7) | done |
| M113 | The world map in Network (UI8) | done |
| M114 | The checks and the docs; tab strips wrap (UI9); stop for the playtest | done |

The playtest of V22 and V23 never happened; V24's playtest (M131) takes it in. What to try from them, kept here when V24 rewrote AGENT.md's Next up: V22's what to try: the tutorial to the step where a chore becomes a script; repairing by hand until Auto-repair is learned, then switching it on and levelling it in Automation; the moves to the Garage and the Data Hall; the Provisioner filling racks only as far as their cooling allows; the Network era's cheaper offers (Handbook › Cheaper compute); the late game toward lights out; the phone layout. V23's what to try: Statistics at 1280×720 (the next era first, no scrolling); a new company's first alert (amber, with a Build button); the Server Room fitted to its window (the zoom field in the status bar, key 0) and, with nothing selected, *The room* and *Needs a hand*; a window 1500 px wide (Dashboard, Research and Upgrades in two columns); the Log's filter buttons; an offer you are short for; the room's effects (income rising over the racks, gold bonuses, script bubbles, sparks and smoke at a failure; Settings › Reduced motion turns them off); Network's map once a site is open (click a site, a hollow marker, HQ) and the projects drawing on it as they build; on a phone, the Era Setup, the toasts, the map's place buttons and Reports' tabs.

### V24: an incremental tycoon in a console look (M115–M131)

Requested by the owner in chat on 2026-12-13 ("redesign the entire game to fit the new theme of a tycoon incremental like server game", then "a full style change from the retro theme"; decision V24). Part A (M116–M120) is the look, DESIGN §30; Part B (M121–M129) is the game, DESIGN §31. Built back to back, then stop for the owner's playtest. Developed on the session branch `claude/relaxed-newton-d6b9d0`.

| # | Milestone | State |
|---|---|---|
| M115 | The design: §30, §31, V24 and its decisions (LK1, LK2, IN1, IN2, AW1, GO1, PR1, PR2, TK4, B22) | done |
| M116 | Tokens, the kit and the responsive shell; the Server Room and the Company overview in the new kit | done |
| M117 | Every other program, dialog and screen in the new kit; coach marks; Settings without the CRT | done |
| M118 | Vector icons, era illustrations, the exe icon; the pixel icon pipeline retired | done |
| M119 | The room, effects and world map in vector art; continuous zoom; the pixel canvas retired | done |
| M120 | Part A's checks; screenshots to the owner | done |
| M121 | Big numbers, geometric prices and refunds, milestones per kind, bulk buys | done |
| M122 | The spot market, the era pay ladder, goals and moves rebased, the $1M screen retired | |
| M123 | Lines, Blueprints, sites as generators, project levels | |
| M124 | One-off upgrades, achievements that pay, research points | |
| M125 | Time away: the cap, the catch-up, the report; no game over | |
| M126 | Prestige 1: the sale from the Data Hall, the ◆ bonus, the new Founder tree, records | |
| M127 | The AI lab: GPU racks from the Data Hall, training runs, sizes by era, publishing with a name, open or closed (AI1) | |
| M128 | The AI lab's market: paying users served like clients, rival labs and the leaderboard, the best model's bonus across sales (AI1) | |
| M129 | Prestige 2: going public, Legacy, the endless endgame | |
| M130 | Words: tutorial, briefings, moments, Calls, Help, README, CLAUDE.md, and the AI lab's | |
| M131 | The bot plays the loop, the lab included; balance to B22; the checks; stop for the playtest | |

What to try, M116 (the console):
- **Desktop, at 1280×720.** The top bar (cash and its sparkline, Load, Power, Heat, Automation, the speeds, the gear's menu), the nav rail's seven entries and their dots, and the context rail (the next era's goals and move button, the alerts and their fixes, the room at a glance or the selection, the Log and its filters).
- **The era's accent.** It changes with each era (move up with Debug › Era +1).
- **Company:** Overview's cards, then the Bank and Reports tabs.
- **Tune-up** from a rack's Properties, and back to the room.
- **Settings:** the CRT filter is gone.
- **A phone, upright:** the phone bar opens What needs you, the bottom tabs, More (Research, Network, Company, Sound, the menu), a toast after a refused tool.
- **A phone on its side:** the tabs down the left, the toolbar as a column.

What to try, M117 (every program in the console):
- **The build toolbar, late on** (Debug › Era +1 to Autonomy, then Debug › Unlock all). Pick a tool: Cancel and Expand stay at the right. The tools scroll under a mouse wheel, and the edge with more fades.
- **Heat and Power** are under the room now, beside the zoom (H and P still work).
- **Select a rack at 1280×720.** Its sheet shows in the right-hand rail with its tabs, and the Log shrinks to a few lines. Close it (✕ or Esc): the rail scrolls back to the goals.
- **Automation at 1280 px:** the Today column shows. At 1024 px the sheet sits under the list.
- **Clients:** the client-type badges in the dark palette.
- **Help › The console and controls:** it describes the console, not the old desktop.
- **On a phone:** Research's team table fits, its queue buttons wrapped.

What to try, M118 (vector icons and pictures):
- **The icons everywhere.**
  - The nav rail: the open place's icon takes the era's accent.
  - The build toolbar and the top bar's speed buttons.
  - The alerts: a failed server's spanner is red.
  - The Log and Help's pictures.
  - The Server Room's icon is a floor plan with a door.
- **Era Setup in each era** (Debug › Era +1). Each place has its own picture at night, in the era's colour. On a short window the picture stays in view while the briefing scrolls.
- **The Welcome screen:** the banner strings the six eras along one cable.
- **The tutorial's welcome:** the basement, lit by one PC.
- **The Founder tree** (sell the company, or open it from Debug): every skill's icon, and a green tick on a maxed skill.
- **On a phone:** the bottom tabs' icons, with the open tab in the accent.
- **The Windows app** (`npm run build:exe`): the new icon, also in `electron/icon.png`.

What to try, M119 (the room and the world map in vector art):
- **Each era's room** (Debug › Era +1): its floor and walls, the Basement's bulb (it goes out with the fuse), the Garage's roller door, the Data Hall's exit sign, glass walls from the Network on.
- **Zoom:** the wheel or a touchpad, the + and − keys, a pinch on a phone. It is smooth from 25% to 300%, and the machines stay sharp. The zoom button fits the room and goes back to 100%; key 0 fits.
- **A busy rack:** the green lights, a worn server's amber, a failed one's red blink and its smoke, the tenant light on top (pink while it runs your friend's MMO).
- **Cables:** link two racks. The cable sags a little, and its traffic flows faster as the cluster fills.
- **Night** (let a day run): the room darkens and the status lights glow brighter.
- **Heat (H) and Power (P):** the smooth heat map, and each draw's bar with its watts when zoomed in.
- **Network › Map:** the sites' arcs (one across the Pacific leaves one edge and comes in at the other), and each project drawn as far as it is built.
- **On a phone:** the room and the map, upright and on its side.

What to try, M121 (big numbers, geometric prices, milestones, bulk buys):
- **Prices that climb:** place a few shelves or racks. The toolbar's price rises after each one, and selling one gives back half of what the next would cost.
- **Bulk buys:** select a rack, open **Servers**, pick ×1, ×10 or Max, and press **Fill rack**. Cable two racks together and **Fill cluster** appears.
- **Upgrade:** with Rack servers in a cluster and Pros open, **Upgrade** swaps them oldest first. It can even give cash back when you own many of the old kind.
- **Milestones:** the gold meters under the buttons count toward the next doubling. Pass one: the Log says so, and "×2 compute" rises over the rack.
- **Big numbers:** Debug › cash, or a long run, shows "$1.23M" on the top bar. Settings › Numbers › Scientific writes "$1.23e6".

What to try, M120 (Part A's checks):
- **A big room** (Debug › Era +1 to Global, then fill it): zooming, panning and the fans stay smooth, by day and by night.
- **Add or remove a server:** its faceplate comes and goes at once, at the fit and zoomed far in.
- **Zoom in past about 250% on a 30-column room:** the room is drawn machine by machine there; the picture should look the same.
