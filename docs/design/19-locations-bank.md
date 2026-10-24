<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §19.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 19. v0.7: locations and the bank (M32–M34)

The user said "keep working on the game" again after v0.6 (decision V9): the agent picked the scope. Locations give every company after a sale a different setup; the bank adds an early-game choice from the user-shared review (§5.2), simplified. Build M32 → M34, then stop for a playtest.

### 19.1 Locations (M32, decisions LO1, SV8)
- A new game starts in **Hometown**. Every company founded after a sale or bankruptcy picks one of four on the skill-tree screen, above "Found company":

| Location | Air | Power | Contract pay | DDoS strength |
|---|---|---|---|---|
| 🏠 Hometown | 22°C | ×1 | ×1 | ×1 |
| ❄️ Nordic Fjord | 12°C | ×0.8 | ×0.9 | ×1 |
| ☀️ Desert Solar Park | 30°C | ×0.55 | ×1 | ×1 |
| 🏙️ Metro Hub | 22°C | ×1.35 | ×1.2 | ×1.3 |

- `state.location`; `mods().ambient` (= `heat.ambient` + the location's delta) replaces the fixed ambient in the heat target, the starting room and new floor from room expansions. Fans spin up relative to it. The heat overlay stays an absolute thermometer (a Desert room reads warm). Power, pay and DDoS multiply into the existing `electricityMult`, `payMult` and `ddosMult`, so they stack with upgrades and skills.
- `meta.locations` lists where the profile has founded companies ("been here" on the picker).
- Save v7: a v6 save is in Hometown, and that's the only place its profile has been.
- UI: a location card per place (air, power, pay and DDoS changes, a one-line blurb), the "Found company #n in <place>" button, the place in the founding title card, and its icon as a top-bar chip outside Hometown.

### 19.2 Bank (M33, decisions BK1, BK2)
- One loan at a time, always the largest the tier allows: **$5,000** from Tier 1, **$40,000** from Tier 3, **$300,000** from Tier 5 (`BALANCE.bank.loans`).
- You owe the amount + **25%** (`loanOwed`). In the running-costs step, the bank takes **25%** of everything earned that tick (the rise in lifetime earnings: contract pay, completion bonuses and job income) until it's paid. No earnings, no repayment, so a loan alone can't push cash below $0. Loans don't count as earnings (tier goals and ◆ ignore them).
- M33 first shipped fixed daily instalments (BK1: +20% over 20 days). In M34 every careful bot that borrowed went bankrupt, mostly on the $300,000 loan's $18,000-a-day instalments, and borrowing never sped it up. Repayment from earnings (BK2) fixed both.
- **Repay now** pays the whole remaining balance at once; there's no discount, because the fee is the price of the money. Then you can borrow again.
- Selling or going bankrupt leaves the debt with the old company; a new company starts with no loan.
- State: `bank: { loan: { amount, owed, perDay, daysLeft } | null, repaid }` (`repaid` counts this company's paid-off loans). It's part of save v7 (v7 saves from M32 get an empty bank).
- UI: a 🏦 Bank card at the top of the Upgrades tab (borrow button with the total owed and the loan ladder; or the balance, a progress bar and "Repay now"), and a "🏦 $owed" chip in the top bar while a loan runs.

### 19.3 Balance and polish (M34, decision B10)
- Bot: `--location <id>` founds every company there; `--loans` borrows whenever the bank will lend.
- Bot, 8 seeds, one company, $1M (Tier 6): Hometown **2.18h** (125 min); Nordic **2.22h** (127); Desert **2.11h** (121; first fan wall Day 1, electricity 12%); Metro **2.10h** (120; electricity 29%) after its pay bonus went ×1.2 → **×1.15** (it was 2.02h). All 0 bankruptcies. Each place trades something: Desert's cheap power for early cooling, Metro's pay for power and DDoS, Nordic's cool air for pay.
- Loans (BK2): a bot that always borrows reaches Tier 2 at 4.8 min (6.6 without) and $1M at **2.05h** (−6%), 0 bankruptcies, ~6 loans per company. An optional speed-up with a real fee, never a trap.
- Achievements 19–20: **Globetrotter** (found a company in every location) and **Good Credit** (pay off a loan).
- A faint location-coloured glow around the room (frost, sand, city lights); README covers locations and the bank; the one-file download is rebuilt.

### 19.4 Tests
| M | Tests |
|---|---|
| 34 | Globetrotter and Good Credit conditions; 20 unique achievements. |
| 33 | Loan size by tier; amount owed; borrowing adds cash and blocks a second loan; repayShare of each tick's earnings, a loan isn't earnings; nothing taken with no earnings; the last payment never exceeds the balance and clears the loan; early repayment and its cash check; sold company leaves its debt; save round trip. |
| 32 | Hometown is the identity; power, pay and DDoS scale by location; rooms settle around their own air; new floor at the location air; new games start in Hometown and founding takes any location (and rejects unknown ones); the new company's room, location and profile list; v6 → v7 migration; a Desert save round-trips. |
