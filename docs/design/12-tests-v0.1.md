<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §12.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 12. Tests by milestone (`tests/`)

| M | Tests |
|---|---|
| 1 | RNG determinism (same seed → same sequence; state round-trips through JSON), clock formatting (`Day 3, 14:00`), accumulator tick counts for each speed (pure helper) |
| 2 | Placement validity (wall, occupied, out of bounds, unaffordable, locked), sell refund 50%, rack sell refunds its servers, purchases never make cash negative |
| 3 | Trip order (newest first), recovery after adding a PDU (exactly 2 ticks restarting), no restart stampede (reservation), tripped/failed draw 0, `addServer` online vs tripped |
| 4 | Allocation order (oldest first, skip-continue), served/not-served payout & satisfaction, completion bonus, cancel penalty & rep (auto −8, manual −4), cancel beats complete, slot limit, first offer = Dental Clinic, offer generation bounds, day reputation bonus |
| 5 | §6.2 sanity check (none > 45, 1 fan 35 ± 3, 2 fans < 32), cooling stacking, failures only above crit, repair cost and exactly 3 ticks, unlock thresholds and `unlockAll` |
| 6 | Heatwave applies for exactly 24 heat steps, spike for 12, flicker offline exactly 2 ticks, UPS blocks flicker, first event in [96, 144], gaps 48–96, log capped at 20, spike reroll |
| 7 | Save round-trip equals the original state, version mismatch and corrupt JSON handled, bankruptcy at 48 ticks, counter resets when cash recovers, win sets `speed = 0` once |
| 8 | Balance sim runs headless, deterministic per seed (same seed → identical output) |

All sim and action tests deep-freeze their input state, to catch mutation.

v0.2 tests (M9–M13) are listed in §13.11.
