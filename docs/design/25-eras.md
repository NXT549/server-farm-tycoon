<!-- Part of DESIGN.md. Section numbers are stable, so "DESIGN §25.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later decisions in AGENT.md win over earlier ones. -->

## 25. v2.0: Eras: from the basement to a company that runs itself (M50–M55)

The user played v1.0 and said two things were wrong (decision V15):

1. **The UI feels clunky**: dense fixed-width panels, six tabs, a crowded top bar, a hotkey build menu, toasts and coach guides stacked over the room.
2. **The design has no soul**: tiers, licences, upgrades, perks, energy, DDoS, wear, bank, studio, live ops and rivals are stacked mechanics with no through-line, no voice and no reason to care.

v2.0 answers both in one version. The user delegated the design; every call below is the agent's, logged as V15 and the decisions under it.

### 25.0 The arc

> You start in your parents' basement, keeping a tiny MMORPG alive on a second-hand tower PC. Every era, its players outgrow your hardware. You learn the tech that fixes it by living through the problem: the fuse teaches you about circuits, the first DDoS teaches you about firewalls. The room becomes a garage, then a data hall, then a network of sites across the world. By the end, the company you built keeps the world running without you. It needs you for one thing: to decide what it's for.

Three ideas carry it:

- **One story, not two.** The MMO is the first product and the first load. Its players fill your servers, its lag is your problem, its growth is why you move. The server game and the game-making game are the same game.
- **Tech from doing.** Nothing is bought off a list. Every new building block is a **breakthrough** you earn by living through its problem. The UI always shows the next one or two, and what it takes to learn them.
- **The player's role shifts.** In the basement you do everything by hand. In the Garage you build systems. In the Network era you copy what you built across the world. In the Global era you teach the company to do your old jobs. In the end you only **direct**: you choose what the company optimises for and you make the calls only a founder can make.

The emotional arc is **scrappy → vast → hands-off**. The voice follows it (§25.8).

### 25.1 Eras

Six eras replace the six company tiers. The internal index stays `tier` (1–6) so every tier-gated rule keeps working; the UI says **Era**. Each era has a place, a problem, a new verb, new tech that changes how the loop plays, a look, a few moments and a **turning point**: milestones from what you did, then a deliberate act that moves you on.

| Era | Place | Problem | New verb | Tech that arrives | Sim twist |
|---|---|---|---|---|---|
| 1 🏚 **Basement** | Your parents' basement | **The fuse.** One house circuit, a hot closed room, one product | **Make and host your MMO** (build it, launch it, keep it up), side gigs for rent | Shelf, Tower PC, Box Fan (start). The Fuse teaches PDUs; heat teaches Fan Walls (usable from the Garage) | Towers are cheap, hot and wear fast. Overload **blows the fuse**: every server trips and the house waits before anything restarts |
| 2 🚪 **Garage** | A rented lock-up with a roller door | **Uptime.** The MMO needs more than one machine; trolls find you | **Rack and cable**: racks of rack servers, cables pool racks into clusters | Server Rack, Rack Server, Network Switch, cables (kit). Learned: PDU, Fan Wall, UPS (after a flicker), Firewall (after your first attack) | Rack servers do more work for the heat. Clusters pool compute. DDoS starts |
| 3 🏢 **Data Hall** | A hall on an industrial estate | **Density.** Heat, power and bills at scale; one game isn't a studio | **Engineer the floor** (CRACs, parts, energy) and **publish more games** | Raised floor, parts bench, other genres (kit). Learned: CRAC (hot hours), Pro Server (compute run), Battery (peak tariff), Rooftop Solar (after a battery), Substation (overloads) | Raised floor: cooling ×1.15. Time-of-use power. Rivals and the Game Awards |
| 4 🌐 **Network** | HQ plus remote sites | **Reach and resilience.** Players far away lag; one building is one outage from disaster | **Open sites** in other climates; they copy your HQ's blueprint | Remote Sites (kit). Learned: Blade Server + Chiller (peak players), GPU (releases) | Each site adds capacity and **reach** (bigger audiences). Its climate sets its power overhead and wear |
| 5 🌍 **Global** | Sites on several continents | **Attention.** Too many things for one person to watch | **Automate**: teach the company the jobs you've done by hand | Autopilots, each learned by doing its job many times: Self-healing, Auto-scaling, Release Pipeline, Live-ops Director | Autopilots repair, service, scale, ship and run events in the timers step, for a fee |
| 6 🤖 **Autonomy** | Everywhere | **Meaning.** The machine optimises whatever you tell it to | **Direct**: set the company's Course; answer Founder's Calls | Directives (kit) | Every autopilot runs. The Course reshapes the company's modifiers. The $1M finale |

**Turning points** (numbers in `BALANCE.eras`): each era's next step needs its milestones and then an action with a price, shown as the one primary button on the objective card.

| From → to | Milestones (from what you did) | The act |
|---|---|---|
| Basement → Garage | Launch the MMO; reach a peak of N concurrent players | **Move into the Garage** (deposit and a van) |
| Garage → Data Hall | Peak players; releases (updates and expansions count); weather a DDoS attack | **Sign the Data Hall lease** |
| Data Hall → Network | Two live games at once; peak players; reputation | **Open a second site** (pick its location) |
| Network → Global | Three sites; peak players; releases | **Go global** (a 24/7 operations centre) |
| Global → Autonomy | Three autopilots learned and switched on | **Hand over the keys** |

Moving keeps everything you built: the van brings it along. The new place is a bigger room (rows and columns), with its own look and power feed (`BALANCE.eras[n].mainsW`, `cols`, `rows`, `maxCols`). Entities keep their tiles; the floor grows around them.

Era rewards keep the old tier rewards (contract slots, room cap, offer scale) and add the mains feed and the kit. A **Head Start** skill starts a company in the Garage.

### 25.2 Tech from doing: breakthroughs (replaces licences)

**Licences are retired.** Paying a second price to unlock what you could already afford had no story. Every building block now has a **tech** entry (`BALANCE.tech`):

- `era`: the first era it can be used in.
- `exp` and `need`: an experience counter and the amount that teaches it. Kit techs have no counter: moving into their era grants them.
- `lesson`: one line in the era's voice saying how you learned it ("The fuse blew for the third time. You read up on circuits.").

**Experience counters** (`state.exp`, all pure increments in the step where the thing happens):

| Counter | Counted in | Teaches |
|---|---|---|
| `overloads` | power: ticks overloaded (a blown fuse counts) | PDU (2), Substation (era 3, 30) |
| `hotHours` | heat: server-hours on tiles above `heat.warn` | Fan Wall (40), CRAC (era 3, 400) |
| `flickers` | events: power flickers that hit you without a UPS | UPS (1) |
| `attacks` | DDoS: attacks that started | Firewall (1) |
| `computeHours` | compute: compute-hours your servers delivered | Pro Server (era 3) |
| `peakTariffHours` | energy: hours you paid the peak price | Battery Bank (era 3) |
| `batteries` | built | Rooftop Solar (era 3, 1) |
| `peakPlayers` | studio: highest concurrent players across your games | Blade Server and Chiller (era 4) |
| `releases` | studio | GPU (era 4), Release Pipeline (era 5) |
| `fixes` | repairs and services, by hand or crew | Self-healing (era 5) |
| `playerHours` | players served per tick | Auto-scaling (era 5) |
| `events` | live events run | Live-ops Director (era 5) |

Discovery runs in `stepStats` (where tier-ups ran): a tech whose era is reached and whose counter is met is added to `state.tech` with a 💡 breakthrough note. Experience before an era still counts: blowing the fuse in the basement means PDUs are ready the day you move into the Garage.

The UI keeps it legible: the Company panel lists learned tech with its lesson, and **"Next breakthroughs"**: the closest two or three with a progress bar and a plain hint ("Keep servers running hot for a while: 120 / 400 hot server-hours"). Locked build items in the dock show a 💡 with the same hint.

Server parts and rack sizes stay era-gated (the Data Hall's parts bench, bigger racks in the Garage and Network eras). Upgrades become **Improvements** (§25.10).

### 25.3 The MMO is the first product

- A new company starts with one project already in progress: **your MMO** (a seeded title, "Emberfall Online" and friends), genre MMO, size Small, model Premium (a box price and a small subscription). You coded it in your bedroom for two years; it starts at `mmo.startWork` of its work.
- In the Basement and the Garage the MMO is the only game. You can build **updates** and **expansions** (the DLC system) for it, run live events (Garage), and market its launch. Other genres and sizes open in the Data Hall ("publish a second game"); a sequel to the MMO from the Data Hall too.
- The MMO genre is retuned to be basement-sized: few compute per player, so a shelf of towers holds a few hundred players and a Network-era huge MMO needs thousands of compute.
- `state.company.flagship` is the MMO's id (as a project, then as a live game). Story beats about "your MMO" read it; retired or sold, the story moves on.
- **Your first player.** A seeded handle (`FIRST_PLAYERS`) logs in on launch day and comes back at moments through the eras: the first outage, the first expansion, the last era.

### 25.4 Basement kit (era 1)

- **Shelf** (`shelf`, an entity with `shelf.slots` slots): a wire shelf that holds **Tower PCs** only. A shelf is a node like a rack (2 ports), but cables are Garage tech, so in the basement each shelf is its own cluster: one hosts the MMO, one builds updates, one runs side gigs. That juggling act is the basement.
- **Tower PC** (server kind `tower`): cheap, hot for its compute, wears ×`wear.towerMult`. Fits shelves only; racks take rack servers only.
- **Box Fan** (`boxFan`): small, cheap cooling.
- **The fuse** (Basement only): when draw goes over capacity, every server trips and `power.fuseTicks` counts down before recovery starts. It replaces the newest-first trimming in this era only (P1 stays for later eras).
- The basement room is small and can't be expanded. That, the fuse and the one-shelf-per-cluster rule are why you move.

### 25.5 Sites (eras 4–6)

A **site** is a remote building in one of the locations other than HQ's (`state.sites`, at most one per location, so HQ plus three):

```ts
interface Site { id; location: LocationId; modules: number; health: number; host: number | null; wattsPerCompute: number; openedAt: number }
```

- **Opening** a site (action `openSite(location)`) costs `sites.openCost × sites.openGrowth^(sites so far)`. The first one is the Data Hall → Network turning point.
- **Blueprint.** A site copies your HQ: `wattsPerCompute` is snapshotted from HQ's online servers when it opens (a floor default if HQ has none). Careful engineering at home makes every site cheaper to run.
- **Modules** (`expandSite`): each adds `sites.computePerModule` compute; price grows per module.
- **Hosting.** A site hosts one live game (`host`), adding `compute × health` to that game's capacity, with no network overhead. Unassigned sites idle (or, with Auto-scaling, follow demand).
- **Reach.** Every live game's target audience is × (1 + `sites.reachPerSite` × remote sites): players far away finally get a good ping.
- **Running cost** (in `stepCosts`): compute × `wattsPerCompute` × the location's **PUE** × the location's electricity price. PUE = 1 + `sites.puePerDegree` × max(0, ambient − `sites.pueFrom`): a Nordic site runs near 1.0, a Desert one far above.
- **Health** (in `stepTimers`, like wear): falls by `sites.wearPerTick` × the climate factor; capacity scales with health. **Servicing** a site costs per module × the missing health. Self-healing services sites by itself.
- The canvas gets a second view, the **Network map** (🏢 HQ / 🌐 Network toggle): a dark world with HQ and site nodes, links pulsing with traffic, each node's health and game. HQ stays the room you build by hand.

### 25.6 Automation (era 5) and Autonomy (era 6)

**Autopilots** are techs (era 5) learned by doing their job by hand, then switched on or off in the Company panel. Each runs in `stepTimers` after the Maintenance Crew (decision ST2's place, no reorder) and costs `automation.feePerTick` an hour while on:

| Autopilot | Learned from | What it does each tick |
|---|---|---|
| 🩺 **Self-healing** | `fixes` | Repairs failed servers, services worn racks and sites, when cash allows (cheapest first) |
| 📈 **Auto-scaling** | `playerHours` | Points each site at the live game with the biggest shortfall |
| 🚚 **Release Pipeline** | `releases` | Starts an update or expansion for a fading live game on a free dev cluster, and ships projects once polished |
| 🎉 **Live-ops Director** | `events` | Runs live events when ready on well-rated games (holidays first) and teases new games close to release |

**Autonomy** (era 6). Handing over the keys switches every learned autopilot on for good. What's left for you is what matters:

- **The Course** (`company.course`, change once every `directives.cooldownDays`): what the company optimises for.
  - 📈 **Grow**: audiences +, more reach per site; sites add modules by themselves when cash allows; running costs +.
  - 🎨 **Craft**: quality + at release; development slower.
  - ❤ **Community**: fan growth ×, rating recovers faster, events cheaper; spend per player −.
  - 💰 **Harvest**: spend per player +; freshness fades faster; fans fade faster.
  The Course works through `mods(s)` like everything else.
- **Founder's Calls** (§25.7) still come, and now they're the main thing you do.
- **The finale.** Reaching $1M lifetime ends the arc: a quiet win screen in the Autonomy voice. Keep playing, or **step away** (sell) and start again in a basement somewhere, with your Founder Points.

Why this role: the arc is about scale taking the work out of your hands. If the endgame were "watch numbers go up", hands-off would mean pointless. Instead the machine does the labour and **you hold the values**: grow or craft, the community or the money, sell the old game or keep it running for the people who were there first. Every Call is a small question about what kind of company you built.

### 25.7 Moments and Founder's Calls (`src/sim/story.ts`)

**Moments** are story beats, a few per era, each once per company: a trigger on the state and a short text in the era's voice. They arrive as `moment` events. Most show as a moment card in the feed; **era arrivals** show as a full briefing (the place, the problem, the new verb, the new tech) that pauses the game. Briefings replace the retired feature guides.

Examples:
- Basement: the first login ("`moss_witch` logged in. You watch them walk out of the starting village. You forget to breathe."); the first blown fuse ("Upstairs, the TV goes dark. Mum is not happy."); the first time it's hot ("You prop the basement door open with a shoe.").
- Garage: the first DDoS; a thousand players online; the first expansion.
- Data Hall: the second game; the first award night.
- Network: the first remote site comes online; your first player in another country.
- Global: an outage at 4am you sleep through, fixed by Self-healing.
- Autonomy: your first player is still logging in, years later.

**Founder's Calls** are decisions with two answers, from the Garage on, every `story.callGapMin`–`callGapMax` days (on the story's own RNG stream), each once per company. A Call waits `story.callDays` days; if you don't answer, the default answer is taken ("The board decided for you."). Effects are small and legible: cash, fans, reputation, the MMO's rating or players, a project's hype. Examples: your first player's guild asks for a private server (host it free / charge them); a publisher wants to buy the MMO (sell it / refuse); crunch before a launch (crunch / ship when it's ready); the basement tower is still running (keep it forever / recycle it); players ask you to open-source the original MMO (open it / keep it). Calls are cards in the side panel's Company tab with a badge; they never pause the game.

### 25.8 Voice

One point of view, second person, short sentences, wry and warm, never cute. It **changes with the eras** so the copy itself carries the arc:

| Era | Register | Sample |
|---|---|---|
| Basement | Domestic, funny, small | "Mum says the basement smells like hot dust. She's not wrong." |
| Garage | Scrappy, proud, tired | "Rain on the roller door. Three hundred people killing a dragon." |
| Data Hall | Confident, professional | "The hall hums like it means it." |
| Network | Sweeping, a little awed | "Somewhere in the Nordic dark, a building you've never set foot in is running your game." |
| Global | Busy, distant | "Four sites. Three time zones. One of you." |
| Autonomy | Quiet, reflective | "It runs. It runs without you. It's waiting to hear what it's for." |

Rules: name things the way the player sees them (a fuse, a roller door, a fan), not the way the code does. Mechanics copy stays plain and exact; the voice lives in moments, briefings, lessons, Calls, the empty states and the era-dependent names (side gigs → clients; Mum and Dad → the bank → investors).

### 25.9 UI shell (M51)

Goals: it reads at a glance, it feels like one designed object, one obvious primary action per screen, nothing that needs a manual, no clipping at 1280×720.

```
┌ TOP BAR (48px) ───────────────────────────────────────────────────────────────┐
│ 🏚 Basement·Era 1 │ $3,480  +$12/h │ 👥 214 players │ ⚡▮▮▮▯ 🌡 31° │ Day 3 14:00 ☀ │ ⏸ 1× 2× 4× │ 📖 ☰ │
├ STAGE ───────────────────────────────────────────────┬ SIDE PANEL (340px) ───┤
│ ┌ Objective ─────────┐      ┌ Alert pills ┐            │ 🎮 Studio · 🤝 Gigs · 🏢 Company · 🌐 Network │
│ │ Next: the Garage   │      │🔧 2 failed  │            │                        │
│ │ ✓ Launch your MMO  │      │ Repair $300 │            │  the tab, or the       │
│ │ ◻ 250 peak players │      └─────────────┘            │  inspector for what's  │
│ │ [Move in · $2,500] │                                 │  selected (✕ back)     │
│ └────────────────────┘                                 │                        │
│                         (the room)              Feed ▸ │                        │
│ ┌ DOCK ────────────────────────────────────────────┐   │                        │
│ │ Compute │ Cooling │ Power │ Network │ 💡 next │ 🔥⚡ │   │                        │
│ └──────────────────────────────────────────────────┘   │                        │
└────────────────────────────────────────────────────────┴────────────────────────┘
```

- **Top bar: six things.** Era badge (click: Company tab), cash with income per hour, players online (the load, click: Studio tab), power and heat meters (tooltips carry the tariff, solar and battery detail), clock and season, speed, Handbook and menu. Everything else moves to where it belongs: reputation, fans, ◆ and the loan to the Company tab; failures, wear, DDoS and heatwaves to alert pills.
- **Objective card** (top left of the stage): the era, the next turning point's milestones with ticks, and its primary button when ready. Collapsible. It replaces the "Getting started" hints.
- **Alert pills** (top centre): problems with their fix on the pill (🔧 Repair all, 🧰 Service all, 🛡 DDoS, 🔥 Heatwave, ⚡ Overload). At most three; the worst first.
- **Feed** (bottom right, above the dock): the old toasts as a short stack of one-line items with an icon, fading after a few seconds; moments get a taller card in the era colour; breakthroughs a 💡 card. At most four; never over the objective card or the dock.
- **Dock** (bottom centre): big build buttons grouped (Compute, Cooling, Power, Network, Defence), each with its art, name and price; the hotkey shows small on hover. Only learned tech shows; each group ends with a 💡 slot for its next breakthrough (tooltip: how to learn it). The cable tool, Expand room and the heat/power overlays live here.
- **Side panel**: three or four tabs with icons and words: 🎮 **Studio** (your games and projects: the primary panel), 🤝 **Side gigs** / **Clients**, 🏢 **Company** (era, milestones, tech, Improvements, bank, Calls, autopilots, Course, stats), 🌐 **Network** (sites, from era 4). Selecting something in the room swaps in the **inspector** with a ✕ back; the tab comes back when you deselect.
- **Cards** have one primary button (filled accent); secondary actions are quiet text buttons; destructive ones stay two-step.
- **Screens** (menu, Handbook, skill tree, rebirth, end screens) share the same tokens and type scale.
- **Shortcuts kept**: Space and 1/2/3 for speed, Esc to cancel, B Handbook, H and P overlays, K cable tool, M mute, the build letters, right-drag and the wheel for the camera. The mouse path for each is visible.
- Rules kept: buttons act on **pointerdown** via `data-act`; `setHTML` only when the string changes; no `window.confirm/alert/prompt`.

Design tokens: one dark theme, an accent per era (amber Basement, teal Garage, blue Data Hall, violet Network, cyan Global, white Autonomy) used for the era badge, the objective card, moment cards and primary buttons. Type: system UI at 13/15/20px, tabular numbers for money.

### 25.10 Every existing system: keep, reshape or retire

| System | Verdict | How |
|---|---|---|
| Company tiers (goals: lifetime, rep, releases) | **Reshape** | Eras: same index, doing-based milestones plus a turning-point act; rewards plus mains, room and kit |
| Licences | **Retire** | Replaced by tech breakthroughs (§25.2). Paying again for what you could afford had no story (decision RT1) |
| Upgrades | **Reshape** | "Improvements", grouped by era; Rooftop Solar needs the Solar tech and Traffic Filtering the Firewall tech. Same numbers, same cash sink |
| Founder Skill Tree, rebirth, ◆ | **Keep** | Copy reshaped: Fast Track lowers era milestones, Patents keeps learned buildings and servers, each ready once its era is reached (TE3), Head Start starts in the Garage. Selling ("step away") from the Network era as before |
| Locations | **Reshape** | Still where a new company's HQ is; now also where remote sites go, with climate driving a site's power and wear |
| Energy (tariff, batteries, solar) | **Keep** | Moves to the Data Hall: the tariff starts there, batteries and solar are learned there |
| DDoS | **Keep** | From the Garage; your first attack teaches Firewalls |
| Wear and servicing | **Keep** | Towers wear faster; Self-healing takes it over |
| Bank | **Keep** | Same loans; named by era: Mum and Dad, the bank, investors |
| Studio (projects, games, DLC, updates, sequels, fans) | **Reshape** | The MMO is the first product; only it in eras 1–2; other genres and sizes from the Data Hall |
| Live ops (marketing, calendar, events) | **Keep** | Events from the Garage; the Live-ops Director automates them |
| Rivals and the Game Awards | **Keep** | From the Data Hall |
| Contracts and client types | **Reshape** | "Side gigs" in eras 1–2, "Clients" after; mechanics unchanged |
| Clusters and cables | **Keep** | The Garage's verb |
| Server builds (parts), rack sizes | **Keep** | The Data Hall's parts bench |
| Random events (heatwave, flicker, spike) | **Keep** | A flicker teaches UPS |
| Achievements | **Keep** | Plus era achievements |
| Feature guides (27 pausing coach popups) | **Retire** | They paused the game and stacked over the room. Era briefings, breakthrough notes, inline help in panels and the Handbook do the job (decision RT2). `flags.guidesSeen` and `guidesOff` stay in saves, unused |
| "Getting started" hints, v0.2 tips | **Retire** | The objective card replaces them (RT3). Their flags stay in saves, unused |
| Toasts | **Reshape** | The feed plus alert pills |
| Six right-hand tabs, left build menu | **Retire** | Studio / Gigs / Company / Network tabs, the inspector and the dock (RT4) |
| Tutorial | **Reshape** | Basement steps: place a shelf and a tower, set it to build your MMO, unpause, launch, watch the players arrive |
| Handbook | **Keep** | Chapters for eras, tech, the basement kit, sites, automation, the Course and Calls; tiers and licences chapters rewritten |
| Sound, rebirth cinematics, debug | **Keep** | New sounds for moments and breakthroughs reuse existing voices |

### 25.11 State, saves, tick order

New state (save v12, migration from v11 in `save.ts`):

- `exp: Record<ExpId, number>`; `tech: TechId[]` (replaces `licences`).
- `power.fuseTicks`.
- `company: { flagship: number | null; firstPlayer: string; course: Course | null; courseSetAt: number; autopilots: Record<AutopilotId, boolean> }`.
- `sites: Site[]`.
- `story: { moments: MomentId[]; call: { id: CallId; until: number } | null; calls: CallId[]; nextCallAt: number; rng: RngState }`.

**Migration v11 → v12:** tiers become eras one for one, never below the Garage (SV14: v1.0's first tier was itself a garage with racks), with every earlier era's tech and v1.0's unlicensed Fan Wall and PDU; each licence becomes its tech; every kit tech of the reached era and earlier is granted; experience counters start from what the save knows (releases, attacks, game peaks); moments of earlier eras are marked seen so an old save isn't flooded; `flagship` is null (story beats about the MMO skip it); the room keeps its size. Nothing is wiped.

**Tick order is unchanged** (rule 6). New work goes inside existing steps: the fuse in `stepPower`; hot hours in `stepHeat`; site capacity in the compute step; site running costs in `stepCosts`; discoveries in `stepStats`; site wear and autopilots in `stepTimers` (after the Maintenance Crew); moments and Calls in `stepEvents` (decision TK1).

### 25.12 Balance targets (M55)

- The bot reaches $1M (a person ≈ 2.5–3h), 0 bankruptcies.
- Eras (bot): Garage ~8–12 min, Data Hall ~30–40, Network ~55–70, Global ~75–90, Autonomy before $1M.
- Every breakthrough is learned in normal play by the era it belongs to.
- Sites pay back in a few in-game days; a Nordic site is cheaper to run than a Desert one.
- An autopilot's fee is less than the value of the job for a mid-size company.

**Result (M55, decision B14; bot, 10 seeds, 400 days):** Garage 10.7 min, Data Hall 36.5, Network 64.1, Global 89.1 (10/10), Autonomy 108.7 (9/10); $1M at 1.70h (a person ≈ 2.2–2.5h); electricity 20% of gross to $1M; 0 bankruptcies. Gaps: Autonomy lands just after $1M rather than before it; upgrades are 19% of gross to $1M because era moves now take that money.

**v2.1 (L57, decision B15).** The bot's report now measures what these targets mean in v2.0: growth spend (upgrades plus era moves, sites and modules, B8's 40–55% of gross to $1M), electricity with the sites' share, energy saved against HQ's bill, and the first PDU from the Garage move (within ~5 min). Worn-out failures should be rare for a player who services. **Result (bot, 10 seeds, 400 days):** Garage 11.3 min, Data Hall 37.0, Network 59.2, Global 85.1, Autonomy 97.8 (10/10, first on 6/10 seeds); $1M at 1.61h; electricity 20.2% (sites 2.0); growth spend 41.7%; service 4.1%; worn-out failures 0; energy saved 17.3% of HQ's bill; rebirth run 2 36% faster to the Network; 0 bankruptcies. Gap: $1M lands under its 1.8–2.2h target; Autonomy lands with it rather than clearly before.

**v2.2 (L58, decision B16).** Autonomy's target becomes 110–125 min for the bot (a person ≈ 2.5–3h); "before $1M" is retired, since the finale is told whichever comes first (FI1). Global asks for 3 sites and 8,000 peak players, Autonomy for 40 releases and 12,000; the autopilots are learned by hand in the Global era. **Result (bot, 6 seeds, 400 days):** eras 11 / 38 / 60 / 90 / 122 min, Autonomy 6/6, $1M 1.67h, electricity 20.4%, growth spend 45.2%, 0 bankruptcies.

### 25.13 Milestones

| # | Milestone |
|---|---|
| M50 | This design; the progression model (eras, milestones, turning points, tech and experience); save v12 and its migration; the bot and tests on the new model |
| M51 | The new UI shell: top bar, objective card, alert pills, feed, dock, side-panel tabs, inspector, restyled screens |
| M52 | The Basement and the MMO: shelf, tower, box fan, the fuse, the MMO start, your first player, era 1–2 moments, basement and garage art, the tutorial |
| M53 | The later eras: Data Hall and Network looks, sites and the Network map, Founder's Calls, era 3–5 moments |
| M54 | The automation endgame: autopilots, the Course, Autonomy, the finale |
| M55 | Balance and polish: sim retune, Handbook, README, achievements, the download |
