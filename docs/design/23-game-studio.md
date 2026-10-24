<!-- Part of DESIGN.md. Section numbers are stable, so "DESIGN §23.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later decisions in AGENT.md win over earlier ones. -->

## 23. v0.9: Game Studio, with clusters, game development and live games (M42–M45)

The user asked for a review of the core mechanics and a new focus (decision V13). In their words, a game where you "link servers together and develop games and launch them on your server", "primarily about running and making games and trying to keep the fan base alive with DLCs, releases etc." Their choices: linking by **drawing cables**, and **server-driven** development (no staff to manage).

### 23.0 What changes, in one paragraph
Before v0.9 the loop was: accept client contracts → rack servers → keep them powered and cool → get paid. Eight rack jobs ran beside it, and the position of servers mattered only for heat. From v0.9 the loop is: **link racks into clusters → develop a game on a dev cluster → launch it on a live cluster → players arrive → keep them served and keep the game fresh with DLC and updates → grow a studio fan base that boosts every release.** Power, heat, wear, energy and DDoS stay: they're what it takes to keep games online. Client contracts stay as early cash only (hosting other companies), and the other seven rack jobs are retired in M44.

### 23.1 Clusters and cables (M42, decision NW1)
- **Cables** run under the floor (tiles stay free) between two nodes: racks and **Network Switches** (a new entity, hotkey `N`, no licence). A cable reaches up to `network.cable.maxTiles` tiles (Chebyshev distance between the two tiles). It costs `base + perTile × length` and is refunded at the sell rate when cut.
- **Ports:** a rack has `network.ports.rack` (2), so racks alone make chains and rings. A switch has `network.ports.netSwitch` (6), so it makes stars. Cables can't be doubled.
- A **cluster** is a connected group of nodes with at least one rack. A lone rack is a cluster of one. Its id is its lowest rack id. Clusters are derived, never stored (`src/sim/network.ts`, pure BFS).
- **Network overhead:** with the cluster's **diameter** (the most hops between two of its nodes; rack → switch → rack is 2), overhead = `perHop × max(0, diameter − freeHops)`, capped at `maxOverhead`. A cluster's effective compute = raw online compute × (1 − overhead), and latency-sensitive genres (shooter, battle royale) count the overhead twice. Long chains lose compute; switches keep big clusters tight.
- **Roles:** every rack has a role, `job` = `contracts` | `dev` | `live` (with `task` = the project or game id). The UI sets a role for a whole cluster at once (`setClusterRole`), and its servers reboot as with a job change. When a cable joins two clusters, the merged cluster takes the role of the one with more racks (ties: the cable's start). Contracts racks don't need linking and pay no overhead.
- **One cluster per task:** if several clusters work on the same project or host the same game (after a cable is cut, say), only the **biggest** one counts and the others show "not linked to the main cluster".
- UI:
  - a **🔌 Cable** tool (`K`): click a node, then another, to lay a cable; it keeps going from the last node so chains are quick; right-click or `Esc` stops;
  - the ghost line is green when the cable is valid, red otherwise, with the reason;
  - cables are drawn under the racks in their cluster's colour, with data pulses on busy clusters;
  - the Info tab of a rack or switch shows a **Cluster** card: racks, switches, compute, overhead, role buttons and each cable with ✂ to cut it.

### 23.2 Developing games (M43, decisions GS1, GS2)
- The **Studio** tab starts a project:
  - a **genre** (opens by tier): Puzzle, Platformer, Racing, Shooter, RPG, Battle Royale, MMO;
  - a **size**: Small, Medium, Large, Huge;
  - a **business model**: Premium (a sale per new player, less per hour) or Free-to-play (no sale, more per hour, more players).

  It costs the size's budget up front and gets a generated title.
- **Work:** a dev cluster set to the project adds its effective compute to the project's work each tick (compute-hours). It's **ready** at `work ≥ size.work` and can be **released** from `rushFrom` (50%) with a quality penalty. Work past 100% is **polish**, up to `polishMax`.
- **Quality** (0–100), rolled at release:
  - base;
  - + genre experience (per earlier release in the genre, capped);
  - + trend (the genre is trending);
  - + polish;
  − rush;
  ± a review roll on the studio's own RNG stream (`studio.rng`, so the main stream is untouched).
- **Trends:** every `trendDays` the studio stream picks a trending genre among the open ones. A new studio starts with Puzzle trending, so a first small puzzle game gets the bonus.
- Projects can also be a **DLC** or an **Update** for a live game (§23.3), or a **Sequel** (a new game with a quality and launch bonus from the original).

### 23.3 Live games and fans (M43, decisions GS3, GS4)
- **Releasing** a game puts it live **on the cluster that built it**: its dev racks become its game servers. The dev cluster of a DLC or update goes back to contracts. Players start at a **launch spike** (× the genre's spike, more with fans), so launch day needs spare capacity. A live cluster set to the game serves it. With no live cluster, nobody can play: the game is "offline", players leave and the rating falls.
- **Each tick, per game:**
  - **Demand** = players × the genre's compute per player × the hour (evenings busier, nights quieter, like Streaming).
  - **Served** f = min(1, cluster effective compute × DDoS factor / demand).
  - **Revenue** = served players × the hourly rate (genre pay per compute × compute per player × model) + new players × sale price (Premium).
  - **Players** move toward a **target audience**: size × genre × model × rating factor × freshness × fan boost × trend boost × viral bonus. Fully served, they grow toward it; above it, they drift down; short of compute, they churn in proportion to the shortfall.
  - **Rating** (sentiment 0–100, shown as ★ out of 5) starts at the quality, recovers toward it while served, and drops with lag and outages.
  - **Freshness** decays every tick toward a floor: games age.
- **Content keeps the fan base alive:**
  - an **Update** (free, small) fixes the rating and adds some freshness;
  - a **DLC** (paid, a third of the game's work) restores freshness past 100%, sells to a share of the players and lifts the rating a little;
  - a **Sequel** inherits a launch boost from the original.
- **Studio fans** grow while well-rated games are played, shrink with badly rated ones, and decay slowly over time. Fans raise every game's target audience and the next launch spike, so a studio that stops releasing loses its fan base.
- **Viral moments:** a well-rated live game may go viral (studio stream, a daily roll): its target audience is multiplied for a while, and the extra players need extra capacity.
- **Sunset** retires a game: its cluster goes back to contracts, and it moves to the studio's history (title, peak, revenue).
- Reputation: each day, a live game rated ≥ 4★ gives a little; one under 1.5★ costs some.
- DDoS attacks hit live clusters as public compute (Firewalls and Traffic Filtering defend).

### 23.4 Focus (M44, decisions GS5, SV11)
- **Retired:** Crypto Mining, DDoS Shield, Own Hosting (games replace it), Bot Farm, Science Grid, AI Training and HFT Trading. `src/sim/workloads.ts` is gone, along with `BALANCE.jobs/mining/hosting/botfarm/science/training/trading`, `ddos.shieldPerCompute`, the ASIC part and the GameState blocks `market`, `hosting`, `botfarm`, `training`, `trading` and `jobIncome`.
- **Rack roles replace rack jobs:** `Role = 'contracts' | 'dev' | 'live'`, from `rackRole(e)` (the rack's task, or contracts). `Entity.job` is gone, and so is the job picker: what a rack does is set for its whole cluster in its Cluster card or from the Studio tab. `roleCompute(s, role)` replaces `jobCompute`. `BALANCE.roles` holds heat (dev ×1.25), and `wear.roleMult` makes dev racks wear ×1.3.
- **Parts by role:** High-Clock (contracts ×1.25, dev ×1.2, live ×1.25), Many-Core (×1.4 / ×1.3 / ×1.5), High-Memory (×1.1 / ×1.3 / ×1.3), GPU (dev ×2.5, live ×1.2), Titanium unchanged.
- **Skills rethemed (ids kept for saves):** Venture Fund is game revenue +10% a level (`gamePayMult`). Insurance becomes **PR Team**: rating lost to lag and outages −25% a level (`lagHitMult`).
- **DDoS:** public compute = contract racks + live game clusters; defence = Firewalls and Traffic Filtering.
- **Achievements** (22): Model Citizen, Five Nines, Busted and Diversified are retired. Going Viral now means 1,000 players in one game. New: Ship It (release a game), Five Stars (rated 90+), Franchise (a sequel), Portfolio (3 live games), Fan Favourite (10,000 fans). Retired ids leave the profile on load.
- **Tier goals:** "contracts completed" becomes **releases** (games, DLCs and updates shipped): 1 / 3 / 6 / 12 / 20 for Tiers 2–6.
- **Tutorial:** rack → server → start a small Puzzle game (Studio tab) → put the rack's cluster on it → unpause → "ship it, then keep it fresh" (contracts are mentioned as side income) → power → heat → progress. A Small game's budget drops to $1,000, so it fits after the first rack and server.
- **Guides:** the job guides go. New ones: `studio` (start your first game, then link racks), `release` (a project is ready), `lag` (a game is short of compute after launch day), `fading` (a game's freshness is under 55%: DLC and updates).
- **Handbook:** the welcome chapter and core loop are about the studio. The jobs chapter is gone; contracts are described as side income; reputation, tiers, builds, DDoS and wear are updated.
- **UI:** the top bar shows ❤ fans instead of bot-farm suspicion. Stats replaces the Jobs card with a Studio card (income by source, every live game). Racks show an amber hammer badge and a warm glow while building, and a green gamepad badge while hosting.
- **Save v10 (SV11):** `migrateV9` drops the retired state, strips `Entity.job`, turns ASIC builds into no accelerator and adds `income`. Older saves chain through it; the v2/v3 migrations no longer create job state.

### 23.5 Balance and polish (M45, decision B12)
- The bot plays a studio. Targets:
  - $1M in ≈3h for a person;
  - from Tier 3, games make most of the income;
  - a game with no content decays to half its players in roughly 10 in-game days;
  - a DLC on a fading game pays for itself;
  - 0 bankruptcies.

### 23.5a Result (M45, B12)
| | Bot median (8 seeds) |
|---|---|
| Tiers 2–6 | 7.6 / 43 / 57 / 94 / 111 min |
| $1M | 1.88h (person ≈ 2.5–2.8h) |
| Game share of income | 63% |
| Upgrades / electricity / service | 32% / 24% / 4% |
| Games, DLCs, retired | 19, 35, 13 per company |
| DDoS repelled | 66% |
| Bankruptcies | 0 / 8 |

Game-side changes: game pay 0.7–0.85 per compute; rating reference 60; DLC priceHours 150 with ×0.75 fatigue per earlier DLC; Update +5 quality for good; Tier 2 at $2.5k. The rest was the bot: the first versions chained every rack (overhead capped at 40%), spent every dollar, left retired games' racks idle on contracts (87% of compute, 38% busy), retired games against their launch peak, and bought licences before the first game could grow. Each of those caused a stall or a bankruptcy.

### 23.6 Tests
| M | Tests |
|---|---|
| 43 | Starting a game: budget, title from the studio stream, tier locks, the project limit. Dev clusters add effective compute after their reboot, capped at the polish limit; one cluster per task. Expected quality parts; the release threshold; cancelling. A release goes live on the building cluster with the launch crowd, xp and releases. Premium sales vs free-to-play. Served games grow toward the target and pay; offline games churn and lose rating; demand by hour; fans. DLC (budget share, freshness, sales, rating) on a spare cluster that goes back to contracts; retiring. Live clusters are DDoS-public. The trend runs on the studio stream. Determinism and saves, including a pre-studio v9 save. |
| 42 | Clusters as connected components; cable length, ports, duplicates and cost; diameter and overhead (chain vs star); role adoption on merge; setClusterRole reboots; one cluster per task; cutting and selling remove cables; determinism; save round trip. |
