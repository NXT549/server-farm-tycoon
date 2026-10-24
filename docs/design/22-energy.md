<!-- Part of DESIGN.md. Section numbers are stable, so "DESIGN §22.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later decisions in AGENT.md win over earlier ones. -->

## 22. v0.8: energy, with time-of-use prices, Battery Banks and rooftop solar (M39–M41)

The user said "keep working" after the guides (decision V12), so the agent picked the scope. It's the user-shared review's §2.2.3 ("dynamic electricity tariffs & solar"), simplified. Before v0.8, electricity was a flat cost and nothing but Streaming demand followed the clock. v0.8 makes the hour matter and gives the player two ways to play it. It's all additive: Tier 1 and the tutorial are unchanged, the tick order is unchanged, and the heat and power-trip rules aren't touched.

Not taken from the review: directional heat, power circuits, 42U parts and the payout formula. They would rewrite core rules and the balance under every existing save.

### 22.1 Time-of-use prices (M39, decision EN1)
- From **Tier 2** (`energy.tariffFromTier`) the price follows the hour:
  - **night** 00:00–07:00 ×0.6;
  - **peak** 17:00–21:00 ×1.8;
  - **day** the rest of the time, ×1.

  A day averages ×1.017, so a player who ignores it pays about the same as before. Tier 1 pays the flat rate at every hour (identity rule).
- The hour is `tick % ticksPerDay` of the tick being run, the same convention Streaming uses. The top-bar chip shows the band of the coming hour.
- `src/sim/energy.ts`: `hourOf`, `tariffOn`, `tariffBand`, `bandMult`, `tariffMult`, `electricityRate` (moved here from `economy.ts`), `stepEnergy`. `stepCosts` calls `stepEnergy` in place of `cash −= draw × rate`, so it runs inside the running-costs step (hard rule 6 unchanged).

### 22.2 Battery Banks (M39, decision EN2)
- A floor entity (hotkey **T**, licence Tier 2, $2,000). It costs $2,500 (M39: $3,500) and draws 0W. Each one stores 16 kWh and moves up to 4,000W (M39: 12 kWh, 3,000W; B11). Charging is 90% efficient (the loss is on the way in).
- All batteries share one pool: `energy.stored` in Wh, capacity = count × `storeWh`, rate = count × `rateW`. Selling one caps the pool at the new capacity, so the sold battery's share is lost.
- Each tick, in `stepEnergy`:
  1. **Peak:** the batteries cover the load, up to `min(rate, stored, load)`.
  2. **Night:** they charge from **spare** grid capacity, up to `min(rate, room left / efficiency, capacity − draw)`, billed at the night price.
  3. Whatever load is left is bought at the hour's price.
- **Billing only:** batteries never change `power.draw` or `capacity`. They can't trip a server, take watts a server needs, or cover an overload.
- `energy` also records the last tick for the UI and the bot:
  - `gridW`, `solarW`, `batteryW` (+ when supplying, − when charging);
  - `priceMult` and `lastBill`;
  - `saved`: what this company has saved against paying the tariff for its whole draw. Night charging counts against it, peak discharge for it.
- UI:
  - the canvas draws a cell cabinet with a charge gauge that pulses green while charging and amber while discharging;
  - the Info panel shows stored/capacity, what the battery is doing, the pool's rate and the saving;
  - the top-bar price chip (🌙 Night / ☀ Day / ⚡ Peak ×n) adds 🔋% once there's a battery;
  - the Stats Electricity row shows the real bill and the saving.
- Guides: `energy` fires when the tariff starts (it points at the price chip, then at the Battery Bank button) and `battery` when the first one is placed. Handbook: a new **Energy prices and batteries** chapter.

### 22.3 Save v8 (decision SV9)
- `state.energy` (`freshEnergy()`). A v7 → v8 migration starts the pool empty.
- On load, `upgrades` is filled from `freshUpgrades()`, so an upgrade added later (Rooftop Solar, M40) starts at 0 without another version bump.

### 22.4 Rooftop Solar (M40, decisions EN3, LO2)
- An upgrade, not a floor entity: panels go on the roof, so they don't compete with racks for floor space. Tier 2, 5 levels, $2,500 × 1.5^level, **+2,000W at noon** per level (M40: $3,000 × 1.8, 1,500W; B11) (`mods().solarPeakW`).
- Output = peak × `daylight(hour)`, a sine arch from 06:00 to 18:00 (`energy.sunrise`/`sunset`), 0 at night. It needs no RNG and lands mostly in the day-price hours, so on its own it saves at ×1, and its surplus fills batteries for the peak.
- Order in `stepEnergy`: solar covers the load first; the surplus charges the batteries (sharing their rate, with efficiency); the rest is wasted, never sold back. Solar works at Tier 1 prices too.
- Locations scale it (`solarMult`, LO2): Hometown ×1, Nordic ×0.6, **Desert ×1.6**, Metro ×0.8 (shaded roofs). `locationEffects()` lists it.

### 22.5 Day and night, telemetry (M40)
- The room floor darkens at night and warms slightly at midday (render-only, from `s.tick`), so the clock behind prices and solar is visible.
- Top bar: a `☀ n kW` chip while solar produces.
- Stats: an **Energy** chart showing draw, what the grid supplied and solar (new `grid`/`solar` history series), plus "saved $X". The Electricity row reads "Saved by solar and batteries".
- A `solar` guide fires the first time the upgrade is affordable. The Handbook chapter is now "Energy: prices, batteries, solar", with a solar-by-location table.
- Not done: a ☀/🌙 icon on the clock (the price chip already shows the band, and two icons that disagree from 06:00 to 07:00 would confuse).

### 22.7 Balance and polish (M41, decision B11)
- Bot: buys the Battery Bank licence and batteries (one more while draw ≥ (batteries + 1) × 4,000W, with 4× its price spare, plus a PDU so it can charge) and Rooftop Solar in its cheapest-upgrade loop, all from Tier 3. `--noEnergy` buys neither. The report adds the energy saved, batteries and solar level.
- 8 seeds, $1M:

| | Tariff only | With the kit | Saved of the bill |
|---|---|---|---|
| Hometown | 2.20h (v0.7 2.18h) | 2.22h | 30% |
| Desert | 2.13h (2.11h) | 2.18h | 39% |
| Nordic | 2.23h (2.22h) | 2.29h | 26% |
| Metro | — (2.10h) | 2.10h | 25% |

- The tariff is neutral. The kit saves a quarter to two-fifths of the bill but doesn't make the bot faster: it buys the cheapest upgrade first, so solar levels delay Sales Team, and late in a run time to $1M depends on tiers and offers more than on cash. Accepted. M39's numbers (battery $3,500/12 kWh, solar ×1.8) were 2–4% slower. All 0 bankruptcies.
- Achievement 21 **Off the Grid**: draw ≥ 5 kW for an hour with under 1W bought from the grid.
- The Handbook Energy chapter gets an animated figure: the day's price bars, the sun's arch, a clock line sweeping across, and a battery filling at night and emptying at peak. README covers energy and the `T` key. The download is rebuilt.

### 22.6 Tests
| M | Tests |
|---|---|
| 41 | Off the Grid: its own condition only, and it unlocks in a real noon tick with full solar; 21 unique achievements. The battery-saving run is three days (the first fill costs more than a small room uses at peak). |
| 40 | Level 0 is the identity; daylight is 0 at night and at sunrise/sunset, 1 at noon and symmetric; solar at noon = level × perLevel; it lowers the grid bill and adds to `saved`; spare sun charges the battery with efficiency and the rest is wasted; it works at Tier 1; it scales by location; a save without the upgrade loads at level 0. `upgrades.test.ts` covers the solar mod. |
| 39 | Tier 1 is flat at every hour; the night, day and peak bands and their bills; the day averages within 3% of ×1. Charging: only at night, only from spare capacity, at up to the rate, with efficiency, stops when full, and leaves `power.draw` alone. Discharge: only at peak, capped by rate, stored energy and load, and `saved` adds up. Two batteries double the pool. Selling caps the pool. The licence gates placement. A two-day run saves money and is deterministic. Save round trip and the v7 → v8 migration. |
