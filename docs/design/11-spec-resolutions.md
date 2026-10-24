<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §11.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 11. Spec ambiguities & resolutions

All decided under the user's delegation (AGENT.md D1).

| # | Issue | Resolution |
|---|---|---|
| **H1** | **The §6.2 sanity check fails as written.** Simulated on a 10×6 room with diffusion, 4 basic servers settle at **~41°C with no cooling** (never critical), ~34°C with 1 fan wall and ~27°C with 2. Diffusion removes about 37% of the excess heat. | `heat.mult` = **2.5**, which gives ~46 / ~37 / ~28°C and passes all three checks. The M5 test pins it. |
| H2 | Diffusion at walls is undefined. | Walls are adiabatic. Average only in-room floor neighbours. |
| T2 | Cloning per system is too slow for the balance sim. | `tick()` clones once and the systems mutate the draft. |
| T1 | The spec's tick order has no place for countdowns. Naive decrementing causes off-by-one durations. | `stepTimers` runs after stats and before events, with the in-force rule in §4.0. Spec §6.1–6.6 order is unchanged. |
| A1 | `actions.ts` isn't in the spec's file structure. | Added as a pure module (shared by input, debug and the bot). |
| P1 | Restart order, and whether restarting servers draw power. | Lowest id first. Restarting servers draw (reserve) power, which prevents restart stampedes. |
| P2 | Cooling can't trip, so draw can stay above capacity with no servers left. | Allowed. `overloaded` stays true. Placing cooling that overloads is allowed, with a warning. |
| N1 | Do newly added servers have a startup delay? | No. Online immediately if there's headroom, otherwise tripped. |
| C1 | Does allocation stop at the first contract it can't fully serve? | Skip and continue. Oldest still gets priority. |
| C2 | Starting satisfaction isn't specified. | 100. Then 20 straight unserved ticks cancel a contract. |
| C3 | Offer refresh timing, and the first board. | Global 12-tick refresh replaces unaccepted offers and refills empty cards. The first board is the Dental Clinic plus 2 generated offers. |
| C4 | Spike compute rounding. | `ceil(compute × 1.5)`. |
| C5 | Cancel and complete in the same tick. | Cancellation wins. |
| R1 | Daily reputation: what counts as "100% uptime with ≥1 contract"? | Every tick that day served (no-contract ticks count as served, same as uptime) **and** at least one contract was active at some point that day. |
| E1 | Power Flicker duration. | Trip everything, then normal recovery. Offline for exactly 2 ticks (§4.0), matching the spec. |
| E2 | Traffic Spike with no contracts. | Reroll to another event type. |
| E3 | "The timer starts at Day 3." | First event at `48 + rngInt(48, 96)`. |
| S1 | Starting cash isn't specified ("a little"). | $5,000. That covers a rack, a server and a fan wall ($2,300) with a buffer. M8 tunes it. |
| L1 | What counts toward lifetime earnings? | Contract pay and completion bonuses only. Sell refunds and debug cash don't count. |
| K1 | Build hotkeys aren't listed. | R/F/C/E/U (§6). |
| G1 | The spec says "commit" but the folder isn't a git repo. | `git init` at the start of M1. |
