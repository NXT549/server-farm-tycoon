<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §14.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 14. v0.3: bigger racks, rack jobs, client types, detailed art

**Status:** M14–M16 built. The art and balance milestones moved to M19–M20 (see §15, decision V4). The user asked for it in chat on 2026-10-18 (decision V2) and chose: detailed top-down art, per-rack size upgrades, one job per rack, client types plus partial service, two playtest stops. Every number below is a starting value in `balance.ts` that M20 tunes with the bot.

### 14.1 Bigger racks (R1)

- A rack grows **4 → 8 → 12 slots** with the `expandRack(s, rackId)` action. 8 slots needs Tier 2 and costs $2,500; 12 needs Tier 4 and costs $6,000 (`BALANCE.racks.sizes`). Bulk Purchasing applies.
- The size is derived from `slots.length`; no new field. The sell refund adds 50% of the current price of each size step bought.
- More servers on one tile means more heat on that tile, so a 12-slot rack of Blades needs serious cooling. That's the trade-off.
- Drawing: the cabinet shows 4/8/12 server units (M17 art).

### 14.2 Rack jobs (W1)

Every rack has a `job`: **Contracts** (default), **Crypto Mining**, **Own Hosting** or **Bot Farm**. Its online servers' compute only goes to that job. `setRackJob(s, rackId, job)` reboots the rack's online servers (they go `restarting` for the normal restart delay), so switching jobs isn't free. Jobs open by tier (`BALANCE.jobs.*.tier`): Mining at Tier 2, Own Hosting and Bot Farm at Tier 3.

Job income runs in the compute step right after contracts (`stepWorkloads` in `src/sim/workloads.ts`), so the tick order is unchanged (decision T3). **Lifetime earnings include all job income** (it's still earnings, so tiers and ◆ count it), but **only contracts give reputation** (decision W2).

**Crypto Mining.** Income per tick = `price × effective mining compute`. `GameState.market.price` is a seeded random walk: it drifts back toward `base`, wobbles by `volatility` each tick, and each day has a small chance of a boom (×1.6) or a crash (×0.5). Diminishing returns stop "mine with everything": effective compute = `c / (1 + c / softCap)`. Mining racks run flat out, so their server heat is ×1.25. Overclocking and the other hardware upgrades help mining; Sales Team and Investor Network don't (they're contract pay).

**Own Hosting** (your own game servers or SaaS). `GameState.hosting.users` grows while you serve them: demand = `users × computePerUser`, served fraction `f = min(1, compute / demand)`. Income per tick = `users × f × payPerUser`. If `f ≥ 1`, users grow (a base inflow plus logistic growth toward `marketCap + reputation × capPerRep`); if `f < 1`, users churn in proportion to the shortfall. It starts slowly and pays off as a long-term base, so you have to keep spare hosting compute ahead of growth.

**Bot Farm** (grey-market social media bots). The best steady pay per compute, but it builds **suspicion** (0–100): `+suspicionPerCompute × compute` per tick, decaying slowly. At each day boundary there's a raid chance of `(suspicion / 100)² × raidChanceMax`. A raid fines you (`fineTicks` × the farm's current hourly income), costs reputation, sets every bot-farm server to `failed` (it needs repair) and resets suspicion. The top bar shows a suspicion chip while any bot farm runs.

### 14.3 Client types and partial service (C6, C7)

Every offer and contract has a `type`. Types change pay, how strict the client is, and when they appear:

| Type | Pay rate | When under-served | Special | Appears |
|---|---|---|---|---|
| Web Host | ×1.0 | normal | | always |
| Streaming | ×1.15 | normal | demand ×1.5 from 18:00 to 23:59, ×0.5 from 00:00 to 05:59 | Tier 2 |
| Research Batch | ×0.85 | never loses satisfaction | flexible: happy with whatever you spare | Tier 2 |
| Fintech | ×1.4 | loses satisfaction ×2.5 as fast | can only be accepted while you own a UPS | Tier 3 |

**Partial service (C7)** replaces all-or-nothing (C1). Allocation still goes oldest first, but each contract takes `min(need, left)`, so the last one served can be partly served. Research Batch clients come after all others (C7a). A contract that gets a fraction `f` this tick is paid `f × payPerTick × payMult`. At `f = 1` it gains satisfaction as before; below that it loses `satUnserved × (1 − f) × strictness`. The completion bonus and cancel penalty are unchanged (based on full pay). Uptime and the daily reputation bonus count a tick as served only when every contract got `f = 1`.

Offer cards show the type badge, its rule in one line, and pay. The generator picks a type by weight from those open at the current tier, then scales the rate.

### 14.4 State changes (save v3, SV4)

- `Entity.job?: Job` on racks (`'contracts' | 'mining' | 'hosting' | 'botfarm'`).
- `Contract.type` and `Offer.type`: `ClientType` (`'web' | 'streaming' | 'research' | 'fintech'`).
- `GameState.market: { price: number; history: number[] }` (the last 48 prices, for a sparkline).
- `GameState.hosting: { users: number }` and `GameState.botfarm: { suspicion: number; raids: number }`.
- `GameState.jobIncome: Record<Job, number>`: income per job this tick, for the UI.
- **Migration v2 → v3:** racks get `job: 'contracts'`, contracts and offers get `type: 'web'`, and the new blocks get their starting values. The storage key stays the same.

### 14.5 UI

- Rack Info panel: size and an **Expand rack** button; a **Job** selector (four buttons; locked ones show "Tier N"); per-job stats.
- **Jobs** card in the Stats tab: income per job this tick, the coin price with a sparkline and trend arrow, hosting users and growth, bot farm suspicion. A rack's job also shows on the map as a tint and badge (M17 draws it properly).
- Contracts tab: a type badge on every card, and partial service shown as "served 80%" in amber.

### 14.6 Detailed top-down art (M19, A1)

All art stays code-drawn (no image files). A new `src/render/art.ts` holds the drawing kit: gradients, bevels, soft shadows, an LED helper, and cached offscreen sprites for static parts (keyed by kind, size and job) so frames stay cheap.

- **Floor:** raised-floor panels with perforated tiles and subtle wear. **Walls:** depth, a top highlight, corner posts.
- **Racks:** a cabinet with a door frame and rails. Each server is a 1U faceplate drawn by kind (Basic: vents; Pro: blue trim; Blade: dense modules), with blinking status LEDs (online green, restarting amber pulse, tripped grey, failed red, repairing amber). Racks show their job: a mining glow and coin badge, a green hosting badge, a purple bot badge.
- **Cooling:** fan walls and Chillers with spinning blades; a CRAC with vent slats and airflow lines. **Power:** a PDU with outlets and cable stubs, a UPS with charge bars, a Substation transformer with insulators and hazard stripes.
- Shadows under every object, heat shimmer above hot racks, better ghost and selection outlines.
- **Build menu thumbnails** drawn with the same code, so the UI matches the room.

### 14.7 Tests (v0.3)

| M | Tests |
|---|---|
| 14 | Rack expansion: tier, cash, max size, refund; heat on a 12-slot tile; `setRackJob` reboots servers and respects tiers; contracts only use Contracts-job compute; save v2 → v3 migration; mining income, diminishing returns, deterministic price walk, boom and crash. |
| 15 | Hosting growth while served, churn when short, cap from reputation; bot farm suspicion gain and decay, raid roll at the day boundary, raid effects; lifetime counts job income, reputation doesn't. |
| 16 | Client types: rate, strictness, Fintech UPS requirement, Streaming hours, Research never loses satisfaction, type weights by tier; partial service pay and satisfaction; uptime counts only full service. |
| 19 | Art is render-only, so no sim tests. Check the build and frame time by hand (a DEV FPS readout). |
| 20 | The bot uses rack expansion and jobs; it's deterministic; pacing is within the targets. |
