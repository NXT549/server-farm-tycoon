<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §9.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 9. Save / load

- Key `sft.save.v1`. Autosave every 30s, on `visibilitychange` (hidden) and on `beforeunload`.
- Load: parse, then check `saveVersion === 1`. A mismatch or a parse error shows "Save from an older version — start new game?". It never throws.
- The RNG state is in `GameState`, so reloading continues the same random stream. The seed for a new game comes from the shell (e.g. `Date.now() >>> 0`), never from inside `sim/`.

---

## 10. Balance simulator (`tools/balance-sim.ts`, spec §13)

- Runs with `npm run sim` (`tsx tools/balance-sim.ts`). Headless: imports only the pure core.
- 20 seeds × 2,000 in-game days (48,000 ticks) each, at speed 1. Deterministic per seed.
- **Bot, each tick, through `actions.ts`:**
  1. Accept the most profitable offer (`payPerTick × duration`) whose compute it can serve with current spare compute plus servers it can afford right now, if a slot is free.
  2. Buy servers (and racks when full) until online compute ≥ total contract demand. Buy a PDU when the next server would overload.
  3. Place a fan wall next to any rack tile above 35°C.
  4. Repair failed servers when affordable.
- **Output:** for each seed, the tick/day each §13 milestone was reached (first contract served, first fan wall, first PDU, $25k, $1M), the electricity share of gross income, the basic-server payback estimate, and bankruptcies. Then a median/min/max summary across seeds, printed as a table.
