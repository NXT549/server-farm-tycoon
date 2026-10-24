<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §17.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 17. v0.5: server builds, Founder Skill Tree, rebirth animations (M25–M28)

**Status:** M25–M28 built 2026-10-18; waiting on the user's playtest. The user asked in chat: "add animations for a rebirth, make a skill tree, add Gemini's custom CPU and stuff" (decision V7). The skill tree is the rebirth tree: the Founder Perks become a tree. "Custom CPU and stuff" is the component section of the user-shared review (CPU, memory, GPU/ASIC, PSU). Not included from that section: 42U unit heights (the 4/8/12-slot racks already cover rack space) and hardware wear (it would add chores; it can follow if wanted). All numbers are starting values in `balance.ts`; M28 tunes them.

### 17.1 Server builds (M25, decision SB1)

Every rack has a **build**, and all its servers share it. That matches one job per rack and keeps the UI to one panel per rack. A build is four parts:

| Slot | Part | Opens | Price (× chassis price) | Watts | Heat | Compute by job |
|---|---|---|---|---|---|---|
| CPU | Standard | T1 | 0 | ×1 | ×1 | ×1 |
| CPU | High-Clock | T2 | 0.2 | ×1.15 | ×1.25 | ×1.25 contracts, ×1.6 HFT, ×1.1–1.2 others |
| CPU | Many-Core | T3 | 0.35 | ×1.25 | ×1.35 | ×1.4 contracts, ×1.5 hosting / bot farm / shield, ×0.9 HFT |
| Memory | Standard | T1 | 0 | ×1 | ×1 | ×1 |
| Memory | High-Memory | T3 | 0.2 | ×1.05 | ×1.05 | ×1.3 hosting and training, ×1.25 science, ×1.1 contracts |
| Accelerator | None | T1 | 0 | ×1 | ×1 | ×1 |
| Accelerator | ASIC | T2 | 0.4 | ×1.3 | ×1.35 | ×3.5 mining only |
| Accelerator | GPU | T4 | 0.6 | ×1.6 | ×1.7 | ×2.5 training, ×2 mining, ×1.6 science |
| PSU | Standard | T1 | 0 | ×1 | ×1 | ×1 |
| PSU | Titanium | T2 | 0.15 | ×0.85 | ×0.88 | ×1 |

- The multipliers stack with each other, with upgrades and with the job's heat. The default build is all Standard, so an old save plays exactly as before (identity rule).
- **Prices.** A new server in a rack costs its chassis plus the rack's parts. Selling a server refunds 50% of both. **Refitting** (changing a rack's build) pays for each new part and refunds 50% of each part it replaces, per server. It reboots the rack's running servers, like a job switch. Bulk Purchasing applies to parts.
- `Entity.build?` lives on racks; missing means the default. `placedStats(s, kind, rack)` gives a server's watts, heat and compute in its rack, and every system reads it (power, heat, compute, timers, actions).
- UI: a **Build** card on the rack. Each slot has its part buttons, each showing the refit cost and its effect for this rack's job; locked parts show their tier. Below is a summary line ("×1.40 compute · ×1.06 W · ×1.19 heat per server"). Server faceplates show the parts: a GPU stripe, an ASIC chip, a CPU mark, memory ticks, a Titanium tag.

### 17.2 Founder Skill Tree (M26, decisions ST1, ST2)

The 8 Founder Perks become 19 nodes in four branches under a free root. A node can be bought (still with ◆, still only between companies) once its parent has at least one level. The old perks keep their ids, costs and effects, so profiles keep every level they bought. Levels from before the tree are grandfathered even if their new parent is empty; only further buys need the parent.

| Branch | Nodes (parent → child) |
|---|---|
| Capital | Seed Funding → Investor Network → **Venture Fund** (rack-job income +10%/level) → **Golden Parachute** (+10% ◆ per sale/level); Seed Funding → Bulk Deals |
| Infrastructure | Grid Connection → **Solar Subsidies** (electricity −4%/level) → **Silicon Partners** (server parts −15%/level); Grid Connection → **Prefab Datacenter** (+4 starting columns/level) → **Cooling Research** (+5% cooling/level) |
| Reputation | Brand Recognition → Fast Track → Patents; Brand Recognition → Corporate Office → **Client Relations** (under-served satisfaction loss −15%/level) |
| Operations | **Maintenance Crew** (level 1: failed servers repair themselves when cash allows; levels 2–3: repairs −15%) → **Hardened Network** (DDoS strength −8%/level) → **Head Start** (each company starts at Tier 2); Maintenance Crew → **Insurance** (police-raid fines −25%/level) |

- Effects go through `mods()` as always (new fields: `jobPayMult`, `partPriceMult`, `raidFineMult`, `autoRepair`; existing ones gain the new factors). Golden Parachute changes `salePoints(s)`. Prefab and Head Start apply in `createInitialState`.
- **Auto-repair (ST2)** runs in the timers step (no tick-order change). It repairs failed servers lowest id first, only while cash covers the repair, never below $0.
- **Save v5 (SV6):** the v4 → v5 migration adds the new perk keys at 0. Racks need nothing (missing build = default).
- **UI:** the Perk shop becomes a tree on the left, drawn in SVG with links from parent to child, and a detail card on the right. Clicking a node selects it; the card shows its level, effect now → next, cost, what it needs, and a Buy button. Node states: locked, open, affordable (glows), maxed (gold).

### 17.3 Rebirth animations (M27, decision RA1)

Shell-only cinematics (`ui.cinematic`). The sim is paused while one plays; a click, Esc or Space skips it; `prefers-reduced-motion` shortens each to a quick fade.

- **Sale (~4.5 s):** the room powers down in a sweep: LEDs go dark rack by rack, fans spin down and the room dims. A **SOLD** stamp slams in. Founder Points count up ("◆ +10") while ◆ particles fly to the counter. Then the tree fades in.
- **Tree:** on first show, nodes pop in branch by branch and the links draw themselves. Buying a node bursts it (a ring and "−◆ n" floating up), lights the links to its children, and newly opened children pulse.
- **Found (~3 s):** the new room builds itself: floor panels flip in from the centre outwards, then the walls rise. A title card shows "Company #n", the tier name and the active perks.

### 17.4 Balance and polish (M28)

The bot gives each new rack a build suited to its job, and buys tree nodes in priority order with parents first. Targets as in B5/B6; run 2 should reach Tier 4 30–40% faster. README, download, docs. **Then stop for a playtest.**

### 17.5 Tests

| M | Tests |
|---|---|
| 25 | Identity (default build = v0.4 numbers); each part's watts, heat and per-job compute; tier gating; server price, fill price and refunds include parts; refit cost (new − 50% old, a negative refund), reboot, cash check; heat with GPU × the training job; save round trip; purity. |
| 26 | Tree shape (one root, every parent exists, no cycles); a node needs its parent; grandfathered levels; each new node's effect reaches its system; auto-repair only with cash, lowest id first; Golden Parachute ◆; Prefab room and Head Start tier; v4 → v5 migration; the bot still deterministic. |
| 27 | Render only: checked by hand in the browser (skip works, reduced motion, no input leaks during a cinematic). |
| 28 | Bot builds and tree buying; deterministic; pacing report. |
