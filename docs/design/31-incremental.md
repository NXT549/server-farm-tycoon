<!-- Part of DESIGN.md. Status: BUILDING (decision V24, approved: user in chat 2026-12-13: "redesign the entire game to fit the new theme of a tycoon incremental like server game"; their answers: incremental/idle, the room on an incremental economy, idle time capped by automation, short runs with many resets). Milestones M121–M131; M127–M128 are the AI lab (decision AI1, DESIGN §32). Decisions IN1, IN2, AW1, GO1, PR1, PR2, TK4 and B22 in AGENT.md hold what was built; this section is the target, and its numbers are drafts until M131 tunes them. -->

## 31. V24 Part B: an incremental tycoon

You run a hosting company whose numbers climb by orders of magnitude.
- **Every server earns** from the moment it is racked: clients pay a premium, and a spot market buys the rest.
- **Each next machine of a kind costs more**, and owning enough of a kind doubles its output.
- **Every chore starts as a click and becomes a script**, and scripts are what let you close the game: the company runs alone only as long as its automation can carry it.
- **A run climbs the six eras.** Selling the company turns its earnings into Founder Points (◆) that make the next run faster.
- **After lights out**, going public trades even those for Legacy, and an endless endgame keeps the numbers climbing.

"A data centre that runs itself" becomes literal: the idle game plays itself.

### 31.1 What stays, what changes

| System | Verdict |
|---|---|
| Room building, power, heat, wear, cables and clusters, DDoS, energy | **Kept**. Prices go geometric (§31.3) and bulk tools arrive (§31.3, §31.6) |
| Eras, goals, moves | **Kept**, as the incremental's ladder: each era earns about 10× the last (§31.5) |
| Clients, your friend's MMO, renewals, client types | **Kept**, as the premium layer over the spot market (§31.5) |
| Scripts, levels, the automation level, Hands-off, lights out | **Kept**. They also set how long the company runs while you're away (§31.8) |
| Upgrades, Research, Tune-up, Projects, sites | **Reshaped** as incremental content: one-off upgrades, levels and generators (§31.6, §31.7) |
| Rebirth and the Founder tree | **Reshaped** into prestige layer 1 (§31.10), with layer 2, Legacy, added (§31.11) |
| Bankruptcy, the $1M win screen | **Retired.** There is no game over (§31.9). $1M is a first-run achievement and moment, and the finale stays with lights out |
| Story, moments, Founder's Calls, chatter, the Log | **Kept**, reworded for repeat runs (§31.12) |
| Pause and 1×, 2×, 4× | **Kept**. One tick is one game hour, a 24 s day at 1×, and time away counts at 1× |

The hard rules hold:
- The core is pure; there is no `Math.random`.
- Every number lives in `content/balance`.
- The timestep is fixed; input goes through commands; the tick order stays (TK4).
- `src/` stays frozen.

### 31.2 Big numbers (M121)

**The formats.** `formatMoney` and `formatNumber` (`app/text/format.ts`):
- **Below a million:** grouped digits, as now ("$12,345").
- **From a million:** three significant digits and a suffix: K, M, B, T, Qa, Qi, Sx, Sp, Oc, No, Dc ("$1.23M", "$45.6B").
- **Past 10³⁶:** scientific notation ("$1.23e39").

**The setting.** Settings › Numbers chooses Short (the default) or Scientific; Scientific writes "$1.23e6" from a million. The format module holds the style (`setNumberStyle`), and the app sets it from the settings on load and on every change.

**No library.** Plain numbers reach 1.8 × 10³⁰⁸, which is enough.

**The guard.** A number that would be `NaN` or `Infinity` is clamped where it is made (`safe()` in `core/ops/num.ts`), and tests fail on one in the state.

### 31.3 Geometric prices, refunds, milestones, bulk buys (M121)

**Prices.** The next machine of a kind costs `base × growth^owned × mods.priceMult`:
- `owned` is how many of that kind the company has, failed ones included. Machines in the room count; a site's modules count separately (§31.6).
- `priceOf(item, w, m)` takes the world; its callers (commands, scripts, view-models and the bot) follow.
- A purchase of `n` sums its units: `base × growth^owned × (growthⁿ − 1) / (growth − 1)`.

| Kind | Base (now) | Growth (draft) |
|---|---|---|
| Tower PC | 350 | 1.25 |
| Basic | 600 | 1.15 |
| Pro | 2,800 | 1.10 |
| Blade | 9,000 | 1.07 |
| Wire Shelf | 150 | 1.30 |
| Rack | 1,000 | 1.08 |
| Box Fan, Fan Wall | 120, 700 | 1.15 |
| CRAC, Chiller | 4,500, 12,000 | 1.12, 1.10 |
| PDU, UPS, Substation | 1,500, 3,000, 8,000 | 1.12, 1.12, 1.15 |
| Firewall, Battery, Switch | 1,500, 2,500, 1,200 | 1.15, 1.12, 1.12 |

Some prices stay as they are:
- repairs and services, priced from the kind's base;
- parts;
- cables;
- the levelled upgrades, which were geometric already.

**Refunds.** Selling pays `sellRefund` (today's share) of the **last unit's** price, the price you'd pay to buy it back. A buy followed by a sell always loses money, and a test holds that.

**Milestones.** Owning enough of a server kind doubles the compute of every server of that kind, once for each threshold reached.

| Kind | Thresholds (draft) |
|---|---|
| Tower PC | 4, 8 |
| Basic | 10, 20, 40 |
| Pro | 10, 25, 50, 100 |
| Blade | 10, 25, 50, 100, 200, then every 100 |

- The multiplier is derived (`mods.kindMult[kind]`). `rackCompute` applies it, so clients, spot, goals and the bot all see it.
- Power and heat don't double: a milestone is a gain in compute per watt.
- Owning the threshold count is what counts: selling below it loses the doubling.
- The Room shows each kind's next threshold as a meter in the server picker, and reaching one is an event (`milestone`) with a floater and a Log line.

**Bulk buys.** One command each, checked and then applied, so scripts and the bot use them too:
- `server.fill { scope, kind, count }`. The scope is a rack, a cluster or `all`; the count is a number or `max`. It fills empty slots in slot order and stops at the count, the cash, or the last slot. The server picker offers ×1, ×10 and Max, on the selected rack (*Fill rack*) or its cluster (*Fill cluster*).
- `server.swap { scope, from, to }`, *Upgrade all*: sells every `from` server in the scope at its refund and buys `to` in its slot, as far as the cash goes, the oldest first. It is refused where `to` doesn't fit the holder: towers live only on shelves.

**As built (M121).** AGENT.md › IN1 has the whole list. In short:
- `priceOf(g, item, m)` takes the game, not the world.
- The scope is `{ rack: id }`, `{ cluster: id }` (any holder of the cluster) or `'all'`.
- `rack.fill` is gone. A bulk buy's power warning is `servers.waitingPower`, and `milestone` carries the holder that got the last server, where its floater rises.
- The picker's Upgrade swaps within the holder's cluster, to the newest kind the holder takes.
- A swap can give cash back when the old kind's last refund is more than the new kind's next price. A round trip still loses money.
- `compactMoney` writes the slots' add buttons ("$35.0K").

### 31.4 The spot market (M122)

**What sells.** Spare compute sells on the spot market every hour: what the clients didn't use in each HQ cluster and at each site, after any DDoS leak. The spot sale runs in the compute step, after clients (TK4), and pays:

    spot = spare compute × spot.rate (0.15, draft) × the era's pay × mods.spotMult

**Every server earns at once.** A server racked with no client still pays spot, and the tutorial says so. Clients pay a premium of about 2.5× spot (their rates, 0.34–0.5 × type, are unchanged), so hosting them well is still the game.

**Where it shows.**
- The income event per rack (`income`) includes spot, so the room's floaters show it.
- `stats.income.spot` is a new stats field.
- Reports splits income into Clients, Your friend's MMO and Spot.

**Spot covers the power.** Spot pays more than a server's electricity at the base price (a tower: $0.90 against $0.59 an hour), so a running server never loses money. Time-of-use peaks can still bite.

### 31.5 The era ladder (M122)

**Each era pays more.** `progression.eras[].pay`, ×1, ×1, ×1, ×0.6, ×0.45, ×0.35 under B21, becomes a rising ladder, ×1, ×2, ×5, ×12, ×30, ×75 (draft). It applies to:
- new offers;
- renewals;
- the MMO's pay per compute;
- spot.

B21's "compute gets cheaper" is reversed: geometric prices are now the brake. The Handbook's *Cheaper compute* page becomes *Bigger markets*.

**Goals and moves are rebased** on the new curve: move costs climb about ×10 to ×20 an era. M131 sets them from the bot so that the run meets B22's times (§31.15):

| Era | Move cost (draft) | Goals (draft) |
|---|---|---|
| Garage | 5,000 | peak load 20, clients 3, automation 1 |
| Data Hall | 60,000 | peak load 150, clients 10, attacks 3, automation 5 |
| Network | 1,500,000 | peak load 900, reputation 40, automation 10 |
| Global | 40,000,000 | sites 3, peak load 4,000, automation 16 |
| Autonomy | 1,000,000,000 | peak load 15,000, automation 37 |

**The $1M screen retires.** The `won` event stays, as an achievement (Millionaire, as now) and a moment. The finale stays with lights out (FI1). `world.win` stays in saves, unused.

### 31.6 Bigger blocks (M123)

Later eras build in bigger pieces:

| From | Tool | Command |
|---|---|---|
| Garage | **Lines**: drag a building tool to place a straight line of it | `build.line { kind, from, to }`. It places on each free tile along the main axis, in order, and stops at the cash. The price is the sum of the geometric prices |
| Data Hall | **Blueprints**: select an area, *Copy*, then paste it where the ghost fits | `build.paste { at, items, cables }`. The items are `{ kind, dx, dy, servers }`, the cables pairs of item indexes. It is refused unless every tile is free and in the room and the whole price fits; then it places the machines, racks the servers and lays the cables. The clipboard lives in the view, and the command carries the blueprint, so the log replays it |
| Network | **Sites as generators**: modules ×1, ×10 or Max; Site Ops buys them | `site.modules { site, count }` (a number or `max`). `moduleGrowth` drops from 1.35 to 1.12 (draft), because sites are now the main generators. **Module milestones** count modules across all sites (10, 25, 50, 100, 200, then every 100) and double module compute |

**Project levels.** Each project on the globe (Undersea Cable, Edge Caches, Satellite Uplink, Orbital Relay) is built again for its next level:
- **Price:** `price × levelGrowth^level` (2.5, draft), over the project's days.
- **Effect:** applied once per level: site reach × `siteReach^level`, and the edge need for Edge Caches.
- **Cap:** level 5 until lights out; then endless (§31.11).
- **State:** `infra.built: InfraId[]` becomes `infra.levels: Record<InfraId, number>`, a schema bump.

### 31.7 Upgrades, achievements, research (M124)

**One-off upgrades** (`content/balance/boosts.ts`). About 36 upgrades sit beside the ten levelled improvements, spread across the whole curve. Each has:
- an era;
- a price (cash);
- a condition that unlocks it, from what you did: own N of a kind, serve N load, learn a script, open a site, weather N attacks;
- an effect:

| Effect | Example |
|---|---|
| A kind's compute ×2 | *Tuned BIOS* (own 4 towers) |
| Client pay ×1.25 | *Account Plans* (10 clients) |
| Spot ×1.5 | *Spot Desk* (Data Hall) |
| A kind's power ×0.8 | *Efficient PSUs* (own 25 Pros) |
| The away cap +1 h | *Pager Rota* (Auto-repair level 3) |
| Script fees ×0.75 | *Cron Cleanup* (automation 10) |
| Wear ×0.8 | *Dust Filters* (30 repairs) |

- **Once per company.** Each is bought once and the sale resets them. The state is `progress.boosts: BoostId[]`, a schema bump.
- **In the Upgrades program:** the ones *Ready* first, as cards sorted by price, then the next ones you could unlock, with their conditions.

**Achievements pay.** Each earned achievement adds +1% income (draft), for good: `mods.incomeMult × (1 + 0.01 × earned)`.
- **About thirty new ones:**
  - milestones (own 10, 25, 50, 100 of each kind);
  - speed (the Garage in a run under 5 minutes, the Data Hall under 15, Autonomy under an hour);
  - automation (levels 10, 20, 30, 40);
  - time away (come back to $1M earned while away; a day away);
  - prestige (sell 1, 5, 10 and 25 companies; go public);
  - numbers ($1B and $1T in one run).
- **Where they show:** Company › Achievements, with the bonus at the top.

**Research as a resource.** Research yields **research points** (RP) every hour: you yield 1, and each hire more by their level.
- **Studies cost RP** and land when bought, with no queue. The RP balance and RP per hour show in Research's head.
- **Hiring** gets dearer with each hire (geometric).
- **Finance studies** stay research-only: no cash shortcut buys them.

### 31.8 Time away (M125)

**Measuring the gap.** The app measures how long you were away; the core never reads a clock.
- On load: now minus the save envelope's `savedAt`.
- For a tab that was hidden: now minus the moment it was hidden.

The gap runs as ordinary ticks at 1× (one tick a second), up to the **away cap**.

**The cap** (`mods.awayCapHours`, real hours):
- base 1 h (draft);
- +0.25 h per automation level, so a company with every script at level 5 (automation 40) runs alone for 11 h;
- *Night Shift* (Founder tree), *Pager Rota* (a one-off upgrade) and the Legacy tree add more.

The top bar shows it as "runs alone for 3 h".

**Catching up.**
- The ticks run in chunks behind an overlay that counts up: "Catching up: 2 h 10 min of 3 h".
- Toasts, sounds, the room's effects and the per-tick samplers are held back until it ends; the history keeps a coarse sample.
- **A company left paused stays paused.** Gaps under 10 s are ignored.
- **Determinism:** catching up is `store.advance(n)`, exactly the ticks the loop would have run, so the state hash and the replay are the same as playing those hours at 1×. The sim is never approximated.
- **Cost:** M125 measures it. If 3 h of ticks takes more than about 2 s, the chunks spread across frames (or move to a worker) and the base cap comes down.

**While you were away.** A report then opens:
- **earned:** cash and income;
- **the chores the scripts did:** the `script.ran` jobs, by script;
- **what piled up:** failed servers, clients lost or ended, renewals missed, worn racks, unhappy clients, each with its fix (Repair all, Open Clients, Tune-up);
- what was earned: achievements, goals met, milestones.

Without scripts, servers fail and stay failed and clients drift away, but spot keeps paying for whatever still runs. That is why scripts are the way to idle.

### 31.9 No game over (M125)

**Bankruptcy retires.** Below $0 the company is *in the red*:
- **Paused:** script fees and research salaries are not charged. Electricity still is.
- **The alert:** "In the red: fees and salaries paused" stays up, with the fixes (Sell a machine, Repair all).
- **Credit:** a repair, or the era's cheapest server while nothing earns, may take cash down to −`credit` (`1,000 × the era's pay`, draft), so a broken company can always restart itself.
- **Selling machines** always works.

**Old saves.** The `bankrupt` status is never set again. A save that holds it loads as running, in the red (the migration of §31.13). `negativeCashTicks` stays and counts the hours in the red, for the alert and the Log.

### 31.10 Prestige 1: sell the company (M126)

**When.** From the Data Hall: `rebirth.minTier` goes from 4 to 3.

**Founder Points.** A sale earns `floor((the run's lifetime earnings / 10,000)^0.5 × mods.pointGain)` ◆ (draft).
- $1M gives 10 ◆, $100M gives 100 ◆, $10B gives 1,000 ◆.
- Later runs earn far more, so they pay far more.

**Unspent ◆ pay.** Each adds +2% income (draft), so spending them on perks is a trade-off, as in every good incremental.

**The Founder tree is rewritten** for an incremental: 4 branches and 14 perks, each with levels at geometric ◆ costs.

| Branch | Perks (draft effects per level) |
|---|---|
| Money | Seed Money (start cash ×2), Investors (income ×1.25), Brand (client pay +10%), Spot Desk (spot +20%) |
| Machines | Silicon Partners (machine prices −5%), Prefab (buildings −5%), Overclocked (compute +10%), Milestone Rush (milestone thresholds −10%) |
| Scripts | Script Library (start with the next script learned: Auto-repair first), Night Shift (away cap +1 h), Cheap Cron (fees −15%) |
| Time | Head Start (start one era later, up to the Data Hall), Fast Track (moves −10%), Founder's Network (◆ gain +10%) |

Patents (TE3) folds into Head Start.

**The refund.** Every ◆ spent in the old tree is refunded once, when the profile migrates (§31.13).

**The sale screen** previews:
- the ◆ you'd get now;
- the ◆ an hour this run has been earning;
- what the next ◆ needs.

It also says plainly that the best time to sell is when the rate stops climbing.

**Records** keep each era's best time across runs (`profile.records.eraTicks`), shown on the sale screen and in Company › Achievements.

### 31.11 Prestige 2: going public, and the endless endgame (M129)

**When.** Going public unlocks once the company has reached lights out (`automation.lightsOutAt`).

**Legacy.** It pays `floor((◆ earned since the last listing / 100)^0.5)` Legacy (draft); `profile.pointsEarned` counts the ◆.

**It resets:**
- the company, as a sale does;
- the ◆, both unspent ones and the tree;
- `pointsEarned`.

**It keeps:** achievements, records, Legacy and its tree.

**The Legacy tree:**

| Perk | Draft effect per level |
|---|---|
| Kept Scripts | Every company starts with every script learned at this level |
| Old Address | Start in a later era (up to the Network) |
| Always On | Away cap ×1.5 |
| Old Money | ◆ gain ×1.5 |
| Dynasty | Income ×2 |

**The endless endgame.** In Autonomy after lights out:
- **Fleet upgrades:** one per server kind and one for site modules, with endless levels; each gives compute ×1.1 at `base × 1.6^level` (draft).
- **Project levels** have no cap.

The numbers climb without end; tests hold that 400 hours of bot play leaves no `NaN` or `Infinity`.

### 31.12 Words (M130)

- **The tutorial teaches the loop:**
  - place a shelf and a tower, and watch spot pay;
  - host your friend's MMO for the premium;
  - see the second tower cost more, and the fourth double them all;
  - repair by hand, then script it;
  - step away and come back.
- **Briefings, moments and Founder's Calls** know a repeat run: "Back in the basement. You know the way."
- **Help** gets a chapter for each new system (big numbers, spot, milestones, bulk tools, blueprints, time away, in the red, the sale, going public, endless levels, the AI lab); the coverage test checks it.
- **The AI lab** (§32): its briefing line, its moments (your first model, your first #1, a rival passing your best), the rival labs' names and the name suggestions.
- **The docs:** README, `package.json`'s description and CLAUDE.md say *incremental*.

### 31.13 Tick order and saves

**TK4.** The tick order is unchanged:
- the spot sale runs in the compute step after clients;
- milestones, one-off upgrades and achievement bonuses work through `mods`;
- prestige happens in commands;
- time away is ticks;
- the in-the-red pause is in the costs step, where fees and salaries are charged.

**Schema bumps** (each with a migration, a fixture and a test; the v1–v12 chain still lands on the newest):

| Schema | Milestone | Change |
|---|---|---|
| 19 | M122 | `stats.income.spot` |
| 20 | M123 | `infra.built` becomes `infra.levels` |
| 21 | M124 | `progress.boosts`; research's RP balance |
| 22 | M125 | `bankrupt` becomes running |
| 23 | M126 | The ◆ refund, the new tree, `records` |
| 24 | M127 | The AI lab: `world.lab` (the run, trained models, published models) (§32.8) |
| 25 | M128 | The lab's rivals and `nextRivalAt`; `profile.lab.best` (§32.8) |
| 26 | M129 | Legacy, `pointsEarned`, the Legacy tree, fleet levels |

### 31.14 The bot (`tools/bot/`)

Each milestone teaches the bot its mechanic:
- it buys with the bulk commands;
- it values spot;
- it buys one-off upgrades when ready;
- it opens modules ×Max;
- it sells when the ◆ rate peaks;
- it plays several runs (`--runs N`, carrying the profile);
- it steps away (`--away H`: H hours with no commands);
- it trains, publishes and retires models in the AI lab (§32.9).

**New report lines:**
- the minutes to each era, per run;
- ◆ per sale;
- the time to lights out and to going public;
- income per era at its move;
- earnings while away against playing.

Every milestone that changes the game re-records the golden traces and `tools/bot/baseline.json`.

### 31.15 Balance targets (B22)

Measured with the bot over 40 seeds, in minutes at 1× as `npm run sim` reports them:

| Target | Value |
|---|---|
| Run 1 | The Garage at 4–6 min; the Data Hall (selling possible) at 15–20 min; the bot sells at 30–45 min |
| Later runs | Run 2 reaches the Data Hall at least 40% faster; Autonomy first in run 3–5; lights out and going public after about 4–6 h of play |
| Pace | At each era's move, income at least 10× the last era's at its move; never 5 minutes with nothing worth buying |
| Away | An hour away earns at least 30% of an hour played with no scripts, and at least 80% with the era's scripts on |
| Endless | No `NaN` or `Infinity` over 400 h |

### 31.16 Milestones (Part B)

| # | Milestone |
|---|---|
| M121 | Big numbers; geometric prices and refunds; each kind's milestones; bulk buys (`server.fill`, `server.swap`) |
| M122 | The spot market; the era pay ladder; goals and moves rebased; the $1M screen retired (schema 19) |
| M123 | Lines, Blueprints, sites as generators, project levels (schema 20) |
| M124 | One-off upgrades, achievements that pay, research points (schema 21) |
| M125 | Time away: the cap, the catch-up, the report; no game over (schema 22) |
| M126 | Prestige 1: the sale from the Data Hall, the ◆ income bonus, the rewritten Founder tree, records (schema 23) |
| M127 | The AI lab: GPU racks from the Data Hall, training runs, sizes by era, publishing with a name, open or closed (schema 24; DESIGN §32) |
| M128 | The AI lab's market: closed models' users served and paying, rival labs and the leaderboard, the best model's bonus across sales (schema 25; DESIGN §32) |
| M129 | Prestige 2: going public, Legacy, the endless endgame (schema 26) |
| M130 | Words: the tutorial, briefings, moments, Founder's Calls, Help, README, CLAUDE.md, and the AI lab's |
| M131 | The bot plays the whole loop, the lab included; balance to B22 and §32.9; traces, baseline, e2e and a browser pass. **Stop for the owner's playtest** |
