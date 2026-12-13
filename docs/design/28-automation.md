<!-- Part of DESIGN.md. Status: APPROVED (decision V22, approved: user, in chat 2026-12-12; the details are the agent's). Built in milestones M103–M108. Numbers here are drafts: content/balance holds the real ones, and the balance decision B21 says what the balance pass changed. -->

## 28. V22: a data-centre tycoon about automating everything

The owner, in their words: "i wana rebrand the game a bit i want it to be like a data center tycoon almost where you focus on improving automation". Asked three questions, they chose:

1. **Retire the game studio; clients pay.** Hosting customers are the business. The MMO stays, as your first customer.
2. **Automation is scripts you unlock and level up.** Every chore you do by hand teaches a script; scripts level up; each era asks for more of the data centre to run itself, ending in a lights-out data centre.
3. **Keep the name** Server Farm Tycoon. The tagline, the description and the story change.

This section is decision **V22**. It replaces the studio parts of §23 (Game Studio), §24 (Live Ops) and §25.3, §25.6 (the MMO as your product, the autopilots and the Course), and leaves everything else in §25 and §27 standing. `src/` and `/legacy.html` stay frozen (Decision 1); all of this lands in `content/`, `core/` and `app/`.

### 28.0 The idea in one paragraph

You run a hosting business. Clients rent compute and pay by the hour while you keep them served; your friend's little MMO is the first of them and it grows with you. Everything you do over and over (repairing a failed tower, servicing a worn rack, taking a client on, moving one off a full cluster, renewing one, adding a server, sending a crew to a site) is a **chore**, and doing a chore by hand teaches you a **script** that does it for you. Scripts cost a small fee an hour and come in five **levels**, each faster, broader, cheaper or smarter. Every era asks for a higher **automation level** to move on, and the arc ends when the data centre runs with nobody in it: **lights out**.

The emotional arc stays **scrappy → vast → hands-off**, and now the hands-off part is something you build, script by script, instead of something the last era hands you.

### 28.1 What stays, what changes, what goes

| System | Verdict | How |
|---|---|---|
| Eras, rooms, moves, the fuse, power, heat, wear, cables and clusters, DDoS, energy, research, tune-ups, sites, projects, the bank, rebirth, the skill tree, locations, the Windows 98 desktop, pixel art, sound, saves | **Keep** | Reworded where they named games; cables and clusters gain a new purpose (§28.2.1) |
| Contracts ("Side gigs", "Clients") | **Reshape** | The business: hosted on clusters, bigger by era, renewed, more types (§28.2) |
| The MMO | **Reshape** | Your friend's game, your first and biggest client, the **anchor** (§28.2.2) |
| Studio: projects, live games, genres, sizes, models, DLC, updates, sequels, fans, trends, quality and sentiment | **Retire** | Clients are the load and the income |
| Live ops: hype and marketing, live events, rivals, the Game Awards | **Retire** | Holidays stay, as traffic peaks for web and streaming clients |
| Rack roles (contracts, dev, live) and the cluster task | **Retire** | Every holder hosts clients; parts give one compute multiplier |
| The four autopilots, the Maintenance Crew | **Reshape** | Eight scripts with levels (§28.3) |
| The Course | **Reshape** | Growth, Efficiency, Reliability, Margin (§28.5.1) |
| Founder's Calls, moments, achievements, skill-tree perks that named games | **Reshape** | Rewritten for a hosting company (§28.5) |
| The Studio program | **Retire** | Replaced on the taskbar by **Automation** (§28.6) |

### 28.2 Clients are the business

#### 28.2.1 Hosting on clusters

- A contract gains **`host`**: the id of a holder (rack or shelf) or of a remote site, or `null`. Ids are global (`nextId`), so one field names either. A client is served by its host's **cluster** (every holder cabled to the host) or by its site.
- **Capacity.** Each HQ cluster's raw compute (online servers, parts, tune-ups) is shared among the clients it hosts, oldest first, flexible clients (Research) last, as the pool is today (decision C7a). A client's need costs `need / (1 − overhead)` of raw compute, where the overhead is the cluster's hop overhead times its type's latency (§23's `overheadOf(cluster, latencyMult)`). A leaking DDoS takes its share of every HQ cluster first; sites are untouched (as they were for games). A site serves the clients on it from `siteCompute(site)`, with no overhead.
- **Accepting** an offer places it on the cluster with the most spare raw compute that may host it (a GPU rack for AI clients); with no holder at all it waits **unhosted**. An unhosted client is served nothing.
- **Moving** (`client.host { contract, host }`) is free and instant. This is the chore: a cluster that hosted three clients comfortably at noon may be short at the evening peak, after the MMO grows, or after a spike. **Host all** (`client.hostAll`) places every unhosted client by the same rule as accepting.
- **When the room changes.** Selling a host moves its clients to another holder of the same cluster, or leaves them unhosted. A cable that splits a cluster leaves each client with its host's side; one that joins two clusters pools them.
- So cables and switches keep their purpose: a big client needs a big cluster, and a cluster with many hops serves latency-sensitive clients badly.

#### 28.2.2 The anchor: your friend's MMO

- A new company starts with one client already signed and unhosted: your friend's MMO (title from `NAMES.MMO_TITLES`, the friend's handle from `NAMES.FIRST_PLAYERS`, as today's first player). It is a `game` client marked `anchor: true`: it has no end date and never refreshes off the board.
- **It grows when it is served.** Its need moves toward the era's **anchor cap** (`anchor.cap[era] × reach`): it closes `anchor.growth` of the gap each fully served hour and loses `anchor.churn × (1 − served)` of itself each hour it lags. So it grows to fill whatever you give it, shrinks if you don't, and keeps pushing you out of each room.
- It pays `anchor.payPerCompute` per compute an hour (more than a contract: your friend shares the game's takings), and its curve is the `game` type's (evening peak, night dip). The UI shows its need as players (`need / anchor.computePerPlayer`), so the story's numbers still read "a thousand players".
- If its satisfaction reaches 0 it does **not** cancel: your friend can't afford to move. It stops growing, and every hour under 50 costs reputation (`anchor.repLossPerHour`). Founder's Calls may end it (§28.5.2).

Draft numbers: start 6 compute (built: 2.4, decision CL1); cap by era 18 / 70 / 240 / 700 / 1,600 / 3,000; growth 0.01; churn 0.04; pay $0.55 per compute an hour; 0.03 compute per player.

#### 28.2.3 Renewals

A contract that ends with satisfaction ≥ `renew.at` puts a **renewal** on the board: the same client, `renew.growth` × the compute, `renew.pay` × the rate, a fresh term. Renewals sit beside the three generated offers, marked, for `renew.keepHours`, and accepting one keeps its old host. Renewals count toward the `clients` goal like a completion. Draft: at 80, ×1.25 compute, ×1.05 pay, kept 24 hours. **Capped** (decision CL2, M105): a renewal grows to at most `renew.cap` (1.5) × the largest offer of its type the board could show now (a client already past that renews at its own size), and its rate is first brought down to the board's best (`rateMax` × the type's rate × the Sales Desk's negotiating), then × `renew.pay`. Uncapped, a client that renewed every term compounded ×1.25 compute and ×1.05 pay for good, and the bot's companies ended worth hundreds of billions.

#### 28.2.4 Client types and offers

| Type | From era | Weight | Pay | Strictness | Demand | Needs |
|---|---|---|---|---|---|---|
| Web | 1 | 4 | ×1 | 1 | flat; holidays ×1.3 | |
| Game servers | 1 | 3 | ×1.1 | 1.2 | evening ×1.4, night ×0.6; latency ×1.5 | |
| Streaming | 2 | 2 | ×1.15 | 1 | evening ×1.5, night ×0.5; holidays ×1.3 | |
| Research | 2 | 2 | ×0.85 | 0 (flexible) | flat | |
| Fintech | 3 | 2 | ×1.4 | 2.5 | flat | a UPS in the room |
| AI training | 4 | 2 | ×1.6 | 1.5 | flat, offers ×1.5 bigger | a GPU rack in its cluster |

- **Offers** are sized by the era, not mostly by reputation: `max = era.offerMax × (1 + rep × offerPerRep) × reach × course`, then the type's size; the rest of the generator is unchanged (decision C3, the main stream). Draft `offerMax`: 15 / 40 / 120 / 350 / 900 / 1,800; `offerPerRep` 0.005. Slots by era: 3 / 4 / 6 / 8 / 10 / 12.
- **Reach** (`reachMult`, §25.5, §27.8.4) now grows offers instead of audiences: each remote site and each project on the globe makes new clients bigger. **Edge Caches** cut web and streaming need by 10% instead of growing audiences.
- **Parts.** With roles gone, each part has one compute multiplier: High-Clock ×1.25, Many-Core ×1.4, High-Memory ×1.1, GPU ×1.5 (dense, hot and hungry, and the only way to host AI training).
- **Holidays** (§24.2) keep their dates and warnings and now raise web and streaming need by `holiday.mult`.

### 28.3 Scripts

A **script** automates one chore. It is learned, switched on, and levelled.

| Script | Takes over | Learned by doing | Era |
|---|---|---|---|
| **Auto-repair** | repairing failed servers | repairs | Basement |
| **Auto-service** | servicing worn holders (a Quick tune, with its bonus) | services | Basement |
| **Sales Desk** | accepting offers with room at their busiest hour beside the place's other clients, best pay per compute first | offers accepted | Basement |
| **Scheduler** | moving clients off clusters that are short, and hosting unhosted ones | clients moved | Garage |
| **Account Manager** | accepting renewals with room where the client ran | renewals accepted | Garage |
| **Provisioner** | adding servers to clusters near capacity, within power headroom | servers added | Data Hall |
| **Site Ops** | servicing worn sites, then hosting clients on them and adding modules | sites serviced | Network |
| **Orchestrator** | runs the others: cuts every script's fee and how long they wait between runs | script levels bought | Global |

- **Learning** works like tech (decision RT1, §27.8.2): a chore counter (`exp`) and a need, plus research-hours on the **Operations** queue (the Firewall and the eight scripts; the four autopilots leave it). A script is learned when `exp / need + study / hours ≥ 1` and its era is reached; experience before the era counts. Learning gives **level 1**, switched off.
- **Levels 1–5.** Level 2 to 5 cost cash: `priceBase` × `automation.priceGrowth` (2.5) for each level past 2. A level is a row of the script's table: `every` (hours between runs), `jobs` (chores per run), `fee` ($ an hour while switched on) and a few named rules that switch on at a level (Scheduler 3 weighs latency, 4 uses sites, 5 plans for the evening peak; Provisioner 3 avoids hot tiles, 4 buys the best server you have learned; Sales Desk 3 skips poor offers, 4 and 5 negotiate +3% and +6%; Account Manager 3 and 5 renew at +3% and +6%; Auto-repair 4 and 5 repair cheaper and faster; Auto-service services earlier at each level). Every level is better than the last; the fee rises a little and the work rises a lot.
- **Running.** In the timers step, where the Maintenance Crew and the autopilots ran (decisions TK1, TK2), after the countdowns: the fees, then each switched-on script whose `nextAt` has come, in table order. A script acts only through the player's commands (`check`, then `apply`: the `adopt` pattern), keeps the autopilots' reserve (a day of running costs, at least `automation.reserveFloor`, $250; `reserve`/`spare`), buys machines (servers, site modules) only with twice their price spare, and does at most `jobs` chores a run. The Sales Desk and the Account Manager accept an offer only where the place it would go has room for its busiest hour beside the busiest hours of the clients already there (spare compute now let the night take on what the evening could not hold). In Autonomy every learned script stays on (as the autopilots did).
- **Automation level** = the sum of every learned script's level (0–40). It is an era goal and the Dashboard's headline.
- **Hands-off** = the share of yesterday's chores done by scripts, shown in Statistics and on the Dashboard (a dash on a day with no chores). Chores are counted where their counters are; the script runner counts its own.
- **Lights out.** In Autonomy, every script at level 5 is the end of the arc: a moment and the finale (FI1: told by whichever comes second, lights out or $1M).

Tables as built (`content/balance/scripts.ts`, decision SC1). The fees follow each era's income: the draft's $1–4 an hour for the Basement's three took half a Basement company's income, and every bot company went bankrupt.

| Script | Need | Research h | Price L2 → L5 | Every (h) L1 → L5 | Jobs L1 → L5 | Fee $/h L1 → L5 |
|---|---|---|---|---|---|---|
| Auto-repair | 8 repairs | 200 | 300 → 4,688 (×2.5) | 4, 2, 1, 1, 1 | 1, 2, 3, 5, all | 0.1, 0.15, 0.25, 0.35, 0.5 |
| Auto-service | 6 services | 250 | 400 → 6,250 | 6, 4, 2, 1, 1 | 1, 1, 2, 3, all | 0.1, 0.15, 0.25, 0.35, 0.5 |
| Sales Desk | 6 accepted | 300 | 500 → 7,813 | 6, 4, 2, 1, 1 | 1, 1, 2, 3, all | 0.1, 0.15, 0.25, 0.35, 0.5 |
| Scheduler | 10 moves | 800 | 1,500 → 23,438 | 4, 2, 1, 1, 1 | 1, 2, 3, 5, all | 0.25, 0.35, 0.5, 0.7, 1 |
| Account Manager | 4 renewals | 900 | 2,000 → 31,250 | 6, 3, 2, 1, 1 | 1, 2, 3, 5, all | 0.25, 0.35, 0.5, 0.7, 1 |
| Provisioner | 60 servers | 2,000 | 6,000 → 93,750 | 6, 3, 2, 1, 1 | 1, 2, 3, 4, 6 | 1, 1.5, 2, 3, 4 |
| Site Ops | 4 services | 3,000 | 20,000 → 312,500 | 4, 2, 1, 1, 1 | 1, 1, 2, 3, all | 3, 4, 5, 7, 9 |
| Orchestrator | 20 levels | 8,000 | 50,000 → 781,250 | every script each hour | fees −10% … −50% | 10 |

### 28.4 Progression

- **Goals** (`progression.eras[n].goals`, decision ER1's shape): `peakLoad` (the most compute served at once), `clients` (contracts completed plus renewals), `attacks`, `rep`, `sites`, `automation` (automation level). Draft:

| Era | Goals | The act |
|---|---|---|
| Garage | peak load 20, clients 3, automation 1 | Move into the Garage |
| Data Hall | peak load 150, clients 10, attacks 3, automation 5 | Sign the Data Hall lease |
| Network | peak load 600, reputation 40, automation 10 | Open a second site |
| Global | sites 3, peak load 2,000, automation 16 | Go global |
| Autonomy | peak load 4,000, automation 26 | Hand over the keys |
| (the end) | automation 40 | Lights out |

- **Experience counters.** `peakPlayers`, `playerHours`, `releases`, `events` and `fixes` go. New: `peakLoad` (teaches Blade Servers and Chillers, era 4), `contracts` (completions and renewals), and one per chore: `repairs`, `services`, `accepted`, `moves`, `renewals`, `serversAdded`, `siteServices`, `scriptLevels`.
- Moving into an era still grants the earlier eras' tech (TE2), and Patents still carries tech (TE3). Scripts are not tech: a new company learns them again (the Runbook perk starts it with Auto-repair).
- Since M105 the Autonomy goal is automation 26, and Self-healing, the last autopilot, is gone: schema 18 makes a learned Self-healing into Auto-repair and Auto-service (§28.8).

### 28.5 The company around it

#### 28.5.1 The Course (Autonomy)

| Course | Does |
|---|---|
| **Growth** | offers ×1.25 bigger; electricity ×1.1 |
| **Efficiency** | electricity ×0.85; script fees ×0.8; offers ×0.9 |
| **Reliability** | satisfaction lost ×0.5; wear ×0.75; pay ×0.95 |
| **Margin** | pay ×1.15; satisfaction lost ×1.5 |

Through `mods` like everything else; changeable every `course.cooldownDays`. Saved Course ids map grow → growth, craft and community → reliability, harvest → margin.

#### 28.5.2 Founder's Calls and moments

The mechanism stays (decision FC1). The calls that were about games are replaced; effects touch cash, reputation, the anchor, pay or prices:

| Era | Call | Answers |
|---|---|---|
| 2 | **Guild server**: your friend's biggest guild wants a private server | host it free (cash −, the anchor grows +) / charge them (cash +, anchor satisfaction −) |
| 2 | **Streamer**: a streamer will play the MMO live tonight | get ready (cash −, the anchor jumps +20% for good) / let it happen |
| 3 | **Crypto miner**: wants your whole spare floor for a month | take the money (cash +, reputation −) / refuse (reputation +) |
| 3 | **Poacher**: a big host offers to take the MMO off your hands | match their price (anchor pay −20% for good, reputation +) / let it go (the anchor leaves, a goodbye cheque) |
| 4 | **The first tower** is still running | keep it forever / recycle it (kept) |
| 4 | **Green pledge** (kept) | sites 10% cheaper to run / decline |
| 4 | **The night shift**: your scripts do their work now | retrain them (cash −, reputation +) / let them go (cash +, reputation −) |
| 5 | **Audit**: a bank wants to read your runbooks | open the books (cash −, fintech pay +10% for good) / decline |
| 5 | **Merger** (kept) | |
| 5 | **Open-source your scripts** | publish (cash −, reputation +, script levels −10%) / keep them |
| 6 | **Sunset**: your friend is retiring the MMO | keep it running for the last players (cash −) / let it go (the anchor ends) |
| 6 | **IPO**, **Museum** (kept) | |

Moments keep their eras and their voice; those about players become about the anchor's players (a hundred, a thousand, the sea, good ping), and new ones mark the first script ("twelve lines of bash, and you're very proud"), the first night a script fixed something while you slept (Global's "4am" fits as it is) and **lights out** (Autonomy). The award moment goes. As built in M107 (decision WD1): "twelve lines of bash" is Auto-repair's lesson, and a moment, *While you made tea*, marks the first chore a script does, in the Basement or the Garage; "4am" ends on a line in the Log a script wrote; lights out is its own card.

#### 28.5.3 Perks and achievements

- Skill-tree ids stay so profiles load. **Venture Fund** becomes *Automation Fund* (script level prices −10% a level), **PR Team** (`insurance`) becomes *Change Control* (script fees −15% a level), **Maintenance Crew** (`autoMaint`) becomes *Runbook* (level 1: every company starts with Auto-repair learned; levels 2–3: repairs −15% each, as now).
- Achievements about games retire: they stay valid in saved profiles and are shown as earned, but can't be earned again. New ones: Hello, Cron (learn a script), Hands Off (kept id: every script learned), Maxed Out (a script at level 5), Lights Out (all forty levels), Anchor Tenant (the MMO at 10,000 players), Loyalty (10 renewals), Full House (every slot filled and served), Machine Learning (host an AI client). As built: the four about clients in M104, the three about scripts in M107 (decision WD1); Reports lists a retired achievement only to a profile that earned it.

### 28.6 The desktop

- **Taskbar**: Dashboard, Server Room, **Clients**, **Automation**, Research, Tune-up, Network, Upgrades, Bank, Reports. The Studio program goes. Clients is "Clients" in every era (the Basement's voice can still say side gigs).
- **Automation** (a Windows 98 *Scheduled Tasks* window): a report view of every script (icon, name, status: the era it opens in / Learning n% / Off / Running / Always on, level as five boxes, fee an hour, chores today), a header with the automation level, Hands-off, the fees, the next era's automation goal and lights out, and a property sheet for the selected script with three tabs: **General** (what it does, its switch, how to learn it with a progress bar), **Level** (Now against Next, in the Upgrade Impact box's format: every, jobs, fee, the rule it gains; the Buy button), **History** (its newest lines from the Log). The taskbar badge lights while a learned script waits to be switched on, or the next era's automation goal is short and a level is affordable. As built in M106: `app/vm/automation.ts`, `app/ui/programs/Automation.tsx`; decision SC2.
- **Clients**: the board (offers and renewals), and the clients with their host, Move…, and an Unhosted warning with Host all. The anchor's row shows its players.
- **Server Room › Selected**: a holder's cluster lists the clients it hosts, its load against its capacity, and Host here… for an unhosted client.
- **Statistics**: Load (served compute against capacity) replaces Players; Clients replaces Studio; an **Automation** group (level, Hands-off, fees an hour); an alert whose chore has a learned but switched-off script says **Automate it**.
- **Dashboard**: the era, goals and the move, the lights-out gauge (the automation level, with Hands-off, the fees and an Open Automation button), Founder's Calls, the Course.
- **Log**: the scripts speak in it, one line a run that tells its chores ("Sales Desk: Took on Acme and Bolt", "Auto-repair: Repaired 2 failed servers"), with a **Scripts** box to hide them; chatter's speakers become clients, your friend, staff and the scripts.
- **Art**: a script icon each (16×16 by hand in `app/icons/art.ts`; 32×32 from `tools/art/icons32.ts`), the Automation program's icon, a client-type icon each. No emoji (RB-L8).

### 28.7 Words

- **Tagline** (the Welcome dialog, `package.json`, the README): "From a tower PC in the basement to a data centre that runs itself."
- **The tutorial** (the Basement's opening scene): your friend's MMO needs a home; a shelf; a tower; **host the MMO on the shelf**; start the clock; players are load; the first failure, **repaired by hand**; "do that a few times and you can script it" (the Automation program); the fuse; outgrow the basement.
- The era briefings name each era's chores and scripts; the lessons, moments, calls, chatter, achievements, Handbook and Help are rewritten. The voice (§25.8) stays, and gains a thread: you, slowly, writing yourself out of the job.
- As built in M107 (decision WD1): the tagline is on the Welcome dialog, in `package.json` and atop the README; the tutorial's *Chores become scripts* step follows *Players are load* and points at the Automation program; each briefing lists the scripts it opens; running scripts speak in the Log's chatter; `tests/app/words.test.ts` keeps every moment and call worded and the game's words free of the studio's.

### 28.8 State, saves, tick order

- **Schema 17 (M104)**, migration from 16:
  - `world.studio`, `company.flagship`, `stats.income.games` and the `studio` RNG stream go; every entity's `task` goes.
  - If the flagship was live, it becomes the anchor client (its players × 0.03 as need, unhosted; the save opens with a Host all alert); otherwise the company has no anchor.
  - Every contract gains `host: null`; the old pool is gone, so a loaded company's clients need hosting (Host all, one click).
  - Experience counters are remapped (peak players × 0.03 → peak load, completed contracts → contracts, the retired ones dropped, the new ones at 0); retired techs (`autoScale`, `autoStudio`, `autoLiveOps`) and their research leave; a pending call that was retired is dropped; the Course id is mapped.
- **Schema 18 (M105)**: `world.automation { scripts: Record<ScriptId, { level, on, nextAt, jobs }>, day: { start, byScript }, last, lightsOutAt }`, the day's tally starting from the save's counters; `company.autopilots`, the `autoOps` tech and patent and its research go; a learned Self-healing becomes Auto-repair and Auto-service at level 1, switched on if it was; the Runbook's Auto-repair is learned as in a new company.
- Both get a fixture from the current build and a test; the v1–v12 chain and the classic-save adoption still land on the newest schema.
- **Tick order unchanged** (rule 6; decision TK3 places the new work): hosting and the anchor's growth in the compute step where contracts and live games were; renewals posted when a contract completes there; holiday notices stay in the compute step; the day's chore tally in stats at the day boundary; scripts in timers after the countdowns, where the crew and autopilots ran.

### 28.9 The bot and balance

The bot (`tools/bot/play.ts`) stops making games. It builds and cools as now, accepts offers that fit (best pay per compute), hosts and moves clients, adds servers when a cluster is near capacity, learns scripts by doing, switches them on, buys a level when its price is below a few hours of income and saves for moves as now. The golden traces and `tools/bot/baseline.json` are re-recorded in M104 and M105, and again by the balance pass if it changes the game.

Targets for the balance pass (M108, decision B21), bot over 40 seeds × 400 days:
- eras near today's: Garage ~10, Data Hall ~36, Network ~59, Global ~80, Autonomy ~107 minutes;
- $1M in 1.5–2 hours; 0 bankruptcies;
- every script learned in its own era; Hands-off rising era by era (none in the Basement, about a third in the Data Hall, most by Global);
- each script's fee below the value of the chore it does for a company of its era.

**As built (M108, decision B21).**
- **Compute gets cheaper.** Each era has a `pay` (`progression.eras[].pay`: ×1 up to the Data Hall, then ×0.6, ×0.45 and ×0.35). It multiplies a new offer's rate, the rate a renewal is capped at, and your friend's MMO's pay. The Handbook's clients chapter names it (*Cheaper compute*). A server costs about the same for each compute in every era, so without it the late game compounded: Global lasted 5 minutes.
- **The Provisioner's rules moved down a level.** From level 2 it adds a server only where the tile's cooling can take its heat once the tile settles (`heatHeadroom`: it stays under the critical line). From level 3 it buys the best server learned. Below that it buys more of what a rack already runs.
- **Firewalls** absorb 200, since every client faces the internet.
- **Moves and goals:** Data Hall $8,000 and a peak load of 120; Network $30,000; Autonomy $150,000, a peak load of 6,000 and automation 37. The late eras' offers and the MMO's caps are smaller.
- **The bot** cools before it grows, measures a rack's heat by where it settles, swaps old servers for the best ones, and takes an offer it must grow for only while HQ can grow.

Over 40 seeds × 400 days:
- eras at 7.8 / 38.1 / 62.5 / 88.8 / 106.8 min, with every script learned in its own era;
- Hands-off by era 0 / 13 / 49 / 75 / 82 / 77%; fees 0.4% of gross;
- $1M at 1.31 h, short of the 1.5–2 h target; lights out at 143.5 min;
- 148 heat failures and 36 cancellations a run, reputation 97 at the end, 0 bankruptcies.

### 28.10 Milestones

| # | Milestone |
|---|---|
| M103 | This design; V22 and its decisions |
| M104 | Clients become the business: the studio retired from `content/`, `core/` and `app/`; hosting, moving, the anchor, renewals, client types and offers by era; goals and counters; the Course; perks; the tutorial's steps for the new start; schema 17; the bot plays clients; traces re-recorded |
| M105 | Scripts: content, learning, levels, fees, the runner, automation level, Hands-off, lights out, the automation goals; schema 18; a plain script list on the Dashboard; the bot learns and levels scripts; traces re-recorded |
| M106 | The Automation program, its badges, Statistics and Dashboard pieces, the Log's script lines, icons, a Help chapter |
| M107 | The words: Welcome, tutorial, briefings, lessons, moments, calls, chatter, achievements, Handbook, README, `package.json`, CLAUDE.md |
| M108 | Balance and polish (B21), e2e and screenshot baselines, the phone layout. **Stop for the owner's playtest** |

### 28.11 Open questions

None block the work. V17 Layer B (grey ventures) stays parked. The release (a version number, a tag, a merge to `master`, which is what GitHub Pages publishes) waits for the owner's OK.
