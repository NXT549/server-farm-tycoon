<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §15.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 15. v0.3 extension: more rack jobs, DDoS attacks (M17–M18), then art and balance (M19–M20)

**Status:** M17–M20 built 2026-10-18; waiting on the user's playtest. Tuned numbers are in AGENT.md B5. The user skipped the M14–M16 playtest ("just continue working on the game, you decide") and asked for more uses for servers and DDoS attacks you can prevent, *then* the art redo (decision V4). The old M17 (art) and M18 (balance) become **M19** and **M20**. All numbers are starting values in `balance.ts`; M20 tunes them with the bot.

### 15.1 New rack jobs (M17)

The rack job list grows from 4 to 8. Each new job plays differently from the old ones:

| Job | Tier | Pays | Twist |
|---|---|---|---|
| **DDoS Shield** | 2 | nothing | Scrubs attack traffic: each compute absorbs `ddos.shieldPerCompute` attack units (§15.2). Idle between attacks, so it's a trade-off. |
| **Science Grid** | 3 | a small grant, `science.payPerCompute` per effective compute | **Earns reputation**: `repPerCompute × effective compute` per tick (decision W3). Diminishing returns: effective = `c / (1 + c / softCap)`. |
| **AI Training** | 4 | a lump sum per finished run | Runs one training run at a time. Progress per tick = effective compute (soft cap). A run of `target` compute-hours pays `target × payPerCompute`. The next run is bigger (`+runGrowth` per finished run, up to `runMaxMult`). Progress is saved at checkpoints every 25%. If training compute drops below last tick's (a server tripped, failed, was sold or moved to another job), progress rolls back to the last checkpoint. GPUs run hot: heat ×1.5. |
| **HFT Trading** | 5 | `basePerCompute × effective compute × streak multiplier` | Needs a UPS (no UPS, no pay). The multiplier climbs from ×1 to ×`maxMult` over `streakFull` ticks of perfect uptime. Any trading-rack server that isn't online, a missing UPS, or a DDoS leak resets the streak to 0. |

- Mining, hosting and bot farm are unchanged. Only contracts, hosting and HFT Trading are **public-facing**, which matters for DDoS (§15.2).
- Lifetime earnings count every job's cash (W2). Science Grid's reputation is the one exception to "only contracts change reputation" (W3).
- State: `training: { progress, target, checkpoint, runs, lastCompute }` and `trading: { streak }`. Science needs no state.

### 15.2 DDoS attacks and defence (M18)

From Tier 2, rivals and extortionists DDoS your public services.

- **Schedule.** Attacks have their own scheduler and their own RNG stream (`ddos.rng`, seed XOR a salt, like the market), so they never shift the main game's randomness. The first attack comes `firstMin–firstMax` ticks after Tier 2 is reached. After that, attacks come every `gapMin–gapMax` ticks.
- **Warning.** `warnTicks` (3) before an attack, a "Threat intel" toast names its size. That's enough time to switch racks to DDoS Shield (the reboot takes 2 ticks).
- **Strength** is rolled at the warning: `max(minStrength, round(public compute × U(fracMin, fracMax)))`. Public compute is the online compute of Contracts, Own Hosting and HFT Trading racks. An undefended attack takes out 50–120% of it. The **Traffic Filtering** upgrade (Tier 3, 5 levels, −10% strength per level) shrinks every attack.
- **Defence** = Firewalls × `firewallAbsorb` + DDoS Shield compute × `shieldPerCompute`. **Firewall** is a new 1×1 entity: Tier 2 licence, hotkey X, draws 150W, never trips.
- **Effect** for `durationMin–durationMax` ticks: leak = max(0, strength × filtering − defence). Public compute is scaled by `ddosFactor = max(0, 1 − leak / public compute)`. That flows through partial service (contracts lose satisfaction), hosting (users churn) and HFT Trading (the streak resets). Mining, Bot Farm, Science and Training are internal, so attacks don't touch them.
- **Outcome.** An attack fully absorbed for its whole length is *repelled*: +`repRepelled` reputation and a toast. Otherwise a toast reports the worst share knocked out. Both go in the event log.
- **Tick order is unchanged.** The compute step reads the active attack. `stepTimers` counts it down, so it lasts exactly N ticks (T1). `stepEvents` handles the warning and the start.
- State: `ddos: { nextAt, incoming: { strength, startsAt } | null, active: { strength, ticksLeft, leaked, worst } | null, attacks, repelled, rng }`. `nextAt = 0` means not scheduled yet.

### 15.3 Save v4 (SV5)

`training`, `trading`, `ddos`, `upgrades.filtering` and the new `jobIncome` keys arrive in M17 in their final shape, so M18 needs no second bump. The v3 → v4 migration gives them fresh values. The storage key stays the same.

### 15.4 UI

- Rack Info: eight job buttons in a two-column grid. Locked jobs show "Tier N"; HFT Trading shows "needs a UPS".
- Stats › Jobs: Science rep/day, AI Training run progress (bar, checkpoint mark, payout), HFT streak and multiplier.
- Stats › **Defence** card (from Tier 2): defence total by source, filtering %, the incoming or active attack, attacks repelled / total.
- Top bar: `🛡 DDoS in 3h` (amber) while one is incoming. During an attack it shows `⚠ DDoS −40%` (red) if it leaks, or `🛡 Blocked` (green) if not.
- Map: shield, science, training and trading badges. Public racks flash red while an attack leaks. M19 draws all of this properly.
- Debug: "Trigger DDoS" (warning now, attack in 3 ticks).

### 15.5 Tests

| M | Tests |
|---|---|
| 17 | Job tiers; HFT needs a UPS; Science gives reputation with diminishing returns plus a small grant; AI Training progress, payout, next run bigger, checkpoint rollback on a trip; HFT streak climbs, caps, resets on a non-online server and without a UPS; heat ×1.5 on training racks; save v3 → v4 migration. |
| 18 | Scheduling starts at Tier 2 on its own stream (the main RNG is unchanged); warning, then start after `warnTicks`; lasts exactly N ticks; strength formula and filtering; firewall and shield absorb; a leak scales contract, hosting and trading compute but not mining; repelled gives reputation; a leak resets the HFT streak. |
| 19 | Render only: build and frame time checked by hand. |
| 20 | The bot uses jobs and defence (and grows racks when out of floor, which it rarely is); deterministic; pacing near targets (AGENT.md B5). |

### 15.6 Art (M19) and balance (M20)

M19 is §14.6 plus the visual ideas from the user-shared review (decision V4): small particles (smoke from failed servers, sparks on trips, CRAC mist, heat shimmer), fan speed that follows the cooling load, the floor cached in an offscreen canvas, and a Firewall sprite. M20 is the old M18, plus the bot defending against DDoS and using the new jobs.
