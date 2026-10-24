<!-- Part of DESIGN.md, moved here verbatim on 2026-10-24 so agents read only what they need. Section numbers are unchanged, so "DESIGN §13.x" in code comments points here. Numbers in this file can be out of date: src/balance.ts holds the current values, and later sections or decisions in AGENT.md win over earlier ones. -->

## 13. v0.2: company tiers, licences, upgrades, rebirth

**Status:** M9–M13 built (AGENT.md). Later decisions RB5, RB6 refine §13.5 and B4 the bot's perk choice in §13.10; tuning B3 awaits the user. The user asked for it in chat on 2026-10-17 (decision V0) and approved decisions U1–U3, UP1 and RB1–RB4 the same day. Every number below is a starting value: it lives in `balance.ts`, and M13 tunes it with the bot.

### 13.1 Four layers of progression

| Layer | Paid with | Lasts | What it does |
|---|---|---|---|
| **Tier** | Earned by meeting goals | The run | Free rewards (slots, room cap, bigger clients). Opens licences, upgrades and selling the company |
| **Licence** | Cash, once | The run (kept with the Patents perk) | Unlocks one item (UPS, CRAC, Pro Server…) |
| **Upgrade** | Cash, levelled | The run | Makes the things you already own better |
| **Founder Perk** | Founder Points ◆, levelled | The profile (survives rebirth) | Starting bonuses and permanent multipliers |

The loop: earn → tier up → license new kit and buy upgrades → grow → from Tier 4, sell the company for ◆ → buy perks → the next run goes faster.

Why this replaces "unlocks at $X lifetime": the v0.1 unlocks happen passively and the player never chooses anything. Tiers give clear goals with a visible checklist. Licences turn each unlock into a decision ("save for CRAC or Pro first?"), and they also soak up cash.

### 13.2 Tier ladder (U1, U2)

| Tier | Name | Goals (all required) | Free rewards | Opens |
|---|---|---|---|---|
| 1 | Garage | Start | 2 contract slots, room cap 14 cols | Rack, Basic Server, Fan Wall, PDU (no licence needed) |
| 2 | Startup | $3.5k lifetime (B8; was $5k), 2 contracts completed | 3 slots, cap 18 | Licence: UPS. Upgrades: Efficient PSUs, Hot/Cold Aisles |
| 3 | Colocation | $25k lifetime, rep 25, 10 completed | 4 slots, cap 22 | Licences: CRAC, Pro Server. Upgrades: Overclocking, Energy Deal, Bulk Purchasing, On-call Techs |
| 4 | Regional | $100k lifetime, rep 45, 25 completed | 5 slots, cap 26, offers ×1.25 | Licence: Substation. Upgrades: Sales Team, Account Managers. **Sell company** |
| 5 | National | $300k lifetime, rep 70, 55 completed | 6 slots, cap 30, offers ×1.5 | Licences: Chiller, Blade Server |
| 6 | Hyperscale | $750k lifetime, rep 90, 100 completed | 8 slots, offers ×2 | Nothing new. The $1M win sits just above |

How the goals were picked: a bot probe (8 seeds, median) reached $5k / $25k / $100k / $300k / $750k at 4 / 18 / 45 / 84 / 125 min, with rep 14 / 26 / 56 / 100 / 100 and 2 / 11 / 30 / 59 / 113 contracts completed. The goals sit a little below the bot, so lifetime earnings is usually the goal that holds a player back. Reputation and contracts only bite for players who cancel a lot.

Rules:
- The tier check runs in `stepStats`, after this tick's pay and reputation. That needs no tick-order change (hard rule 6).
- At most **one tier per tick**, so each tier-up gets its own toast. There is **no demotion**: reputation can fall below a goal after the tier is reached.
- Goal values are `ceil(base × mods.goalMult)` (the Fast Track perk lowers them, §13.5).
- A tier-up pushes `{ type: 'tierUp', tier }` plus an info toast, e.g. "Tier 3 · Colocation: 4 contract slots, new licences". Each tier is reached once per run by construction, so `unlocksAnnounced` is dropped in save v2.
- Rewards are **derived, never stored**: `mods(s).slots`, `.roomMaxCols` and `.offerScale` read the tier table.
- Offer scale multiplies the generated offer's max compute. Pay per tick follows from compute × rate. It never touches contracts already accepted.
- The room cap only blocks `expandRoom`. It never shrinks a room (migrated saves can be over the cap).
- `flags.unlockAll` (debug) gives Tier 6 rewards and every licence.

### 13.3 Licences (U1)

| Licence | Tier | Cost |
|---|---|---|
| UPS | 2 | $2,000 |
| CRAC Unit | 3 | $5,000 |
| Pro Server | 3 | $6,000 |
| Substation | 4 | $10,000 |
| Chiller | 5 | $20,000 |
| Blade Server | 5 | $30,000 |

- `availability(s, item)` in `src/sim/progression.ts` returns `{ ok: true } | { ok: false; reason: 'tier'; tier } | { ok: false; reason: 'licence'; cost }`. It replaces `isUnlocked` / `unlockText` everywhere: `placementError`, `addServer`, build menu, rack panel and the bot.
- `buyLicence(s, id)` rejects when the licence is already owned, the tier is too low or cash < cost. Licence prices ignore Bulk Purchasing. Licences don't touch lifetime earnings (L1).
- Lock text: tier-locked shows "Reach Tier 3 · Colocation". Licence-locked shows "Licence $6,000 · Progress tab". Clicking a licence-locked build item opens the Progress tab and highlights that row.

### 13.4 Upgrades (UP1)

Price of the next level: `round(base × growth^level × mods.upgradePriceMult)`.

| Upgrade | Tier | Per level | Max | Base | Growth |
|---|---|---|---|---|---|
| Efficient PSUs | 2 | Server watts −6% | 5 | $2,000 | 1.8 |
| Hot/Cold Aisles | 2 | All cooling +10% | 5 | $2,500 | 1.8 |
| Overclocking | 3 | Server compute +10%, server heat +6% | 5 | $4,000 | 1.9 |
| Energy Deal | 3 | Electricity price −8% | 5 | $5,000 | 1.8 |
| Bulk Purchasing | 3 | Entity and server prices −5% | 5 | $6,000 | 1.9 |
| On-call Techs | 3 | Repair cost −20%, repair time −1 tick | 2 | $8,000 | 2.5 |
| Sales Team | 4 | Contract pay +6% | 5 | $20,000 | 2.0 |
| Account Managers | 4 | Satisfaction loss when unserved −1 | 3 | $25,000 | 2.2 |

Rules:
- Pay multipliers apply **at payout**, so active contracts benefit straight away. Offer cards and the active list show effective pay. The completion bonus and cancel penalty use effective pay too.
- Watts round to whole watts. Compute and heat stay fractional and display rounded.
- Overclocking is the only upgrade with a downside (more heat). That's deliberate: it should be a choice.
- No upgrade touches the restart delay, so a Power Flicker stays exactly 2 ticks offline (E1).
- The sell refund is 50% of the item's **current effective price**, so a discount can't be bought low and sold high.
- At level 0 nothing changes. The §6.2 sanity check must still pass.

### 13.5 Rebirth and Founder Perks (RB1–RB4)

**Flow:**
1. From Tier 3, the Progress tab shows a "Sell company" panel. It stays locked until Tier 4, and it always shows a live ◆ preview and "next ◆ at $X".
2. Pressing it opens the **Rebirth screen**. It shows the ◆ you'd earn (big) and two lists. *You keep:* ◆, perks, profile stats, dismissed hints. *You lose:* cash, room, every entity and server, licences (unless you own Patents), upgrades, tier, reputation, contracts. It uses a two-step confirm: "Sell company" → "Confirm sale".
3. `sellCompany(s)` adds ◆ to `meta.founderPoints` and `s.lifetimeEarnings` to `meta.totalLifetime`. It sets `flags.betweenRuns = true` and `speed = 0`. The old run stays in the state until step 5, so a reload here reopens the Perk shop. `tick()` returns early while `betweenRuns` is set, as it does for `gameOver`.
4. **Perk shop screen:** `buyPerk(s, id)` works only while `betweenRuns` or `gameOver` is set (RB4).
5. "Found new company" → `foundCompany(s)` = `createInitialState(seed, meta')` with `meta.runs + 1`. The seed is drawn from the old run's RNG (`rngInt(d.rng, 1, 2³¹ − 1)`), so the same state always gives the same new run. The new run starts at tick 0, paused, at Tier 1.

**Bankruptcy (RB2):** game over works as now, but the save is **not** deleted. The game over screen shows its stats and "Found new company (perks kept)". That leads to the Perk shop (0 ◆ earned) and then `foundCompany`. Autosave keeps running while `gameOver` or `betweenRuns` is set, so meta progress is never lost. Only "Delete save" on the main menu wipes everything, and its confirm text says so.

**Win (RB3):** `meta.wonEver`. The first $1M in any run shows the win screen as now. Later runs get a toast instead ("Another $1M company in 2h 10m") and update `meta.fastest1MTicks`.

**Founder Points:** `◆ = floor(sqrt(runLifetime / 2,500))`. That's 6 at $100k, 10 at $250k, 14 at $500k, 20 at $1M and 31 at $2.5M. The square root keeps rewarding a longer run but with diminishing returns, so selling at Tier 4–5 and replaying beats idling forever.

| Perk | Per level | Max | Base ◆ | Growth | Applies |
|---|---|---|---|---|---|
| Seed Funding | +$1,500 starting cash | 10 | 1 | 1.5 | Run start |
| Grid Connection | +300W mains | 5 | 2 | 1.6 | Always |
| Brand Recognition | +5 starting reputation | 6 | 2 | 1.5 | Run start |
| Investor Network | Contract pay +10% | 10 | 3 | 1.4 | Always |
| Fast Track | Tier goals −8% | 5 | 3 | 1.6 | Always |
| Bulk Deals | Upgrade prices −10% | 5 | 2 | 1.5 | Always |
| Patents | Keep licences when you sell | 1 | 15 | — | Rebirth |
| Corporate Office | +1 contract slot on top of the tier's count (can exceed 8) | 2 | 8 | 2 | Always |

- Perk price: `ceil(base × growth^level)`. A first sale at about 10 ◆ buys, for example, Seed Funding ×2, Grid Connection ×1 and Investor Network ×1 (1 + 2 + 2 + 3 = 8 ◆).
- Licences kept by Patents still need their tier before they can be used. They just don't cost cash again. That keeps the tier ladder meaningful on every run.

### 13.6 State changes (save v2, SV2)

```ts
type Tier = 1 | 2 | 3 | 4 | 5 | 6;
type LicenceId = 'ups' | 'crac' | 'pro' | 'substation' | 'chiller' | 'blade';
type UpgradeId = 'psu' | 'aisles' | 'overclock' | 'energy' | 'bulk' | 'oncall' | 'sales' | 'accounts';
type PerkId = 'seed' | 'grid' | 'brand' | 'investors' | 'fastTrack' | 'bulkDeals' | 'patents' | 'office';

interface MetaState {
  runs: number;                   // 1 on a fresh profile
  founderPoints: number;          // unspent ◆
  perks: Record<PerkId, number>;  // every key present; 0 = not bought
  totalLifetime: number;          // earnings of finished runs (the UI adds the current run on top)
  fastest1MTicks: number | null;
  wonEver: boolean;
}

interface GameState {
  saveVersion: 2;
  // …every v1 field except unlocksAnnounced…
  tier: Tier;
  licences: LicenceId[];
  upgrades: Record<UpgradeId, number>; // every key present
  meta: MetaState;
  flags: { /* …v1 flags… */ betweenRuns: boolean };
}
```

- Everything stays plain JSON: records with fixed keys and arrays, no Maps.
- M9 already writes the whole v2 shape (`upgrades`, `meta`, `flags.betweenRuns` with their defaults), so M10–M12 need no further version bump (decision SV3).
- M11 adds `'substation' | 'chiller'` to `EntityKind` and `'blade'` to `ServerKind`. That needs no version bump, because old saves never contain them.
- `createInitialState(seed, meta = freshMeta())` applies the start-of-run perks: cash, reputation, and licences if Patents is owned.
- **Migration v1 → v2** (`save.ts`, a `migrate` step inside `deserialize`):
  - `tier`: the higher of (a) the highest tier whose goals the save already meets and (b) the tier the granted licences need. Old saves keep exactly what they could do before.
  - `licences`: UPS if lifetime ≥ $10k, CRAC if ≥ $15k, Pro if ≥ $25k (the v1 thresholds).
  - `upgrades` all 0. `meta = freshMeta()` with `wonEver = flags.won`. `flags.betweenRuns = false`. `unlocksAnnounced` is dropped.
  - Contracts above the new slot count are kept; only new accepts are blocked. Rooms above the cap are kept too.
  - Unknown or newer versions still show the old-save prompt. The storage key stays `sft.save.v1`, because the key isn't the version.

### 13.7 Modifier layer (`src/sim/modifiers.ts`, pure)

One module computes every number that tiers, upgrades and perks change, so the systems never read the upgrade or perk tables themselves.

```ts
interface Mods {
  computeMult: number; heatMult: number; wattsMult: number; coolingMult: number;
  priceMult: number;        // entity and server prices (Bulk Purchasing)
  electricityMult: number;
  repairCostMult: number; repairTicks: number;
  payMult: number;          // Sales Team × Investor Network
  satUnserved: number;
  mainsW: number;           // start.mainsW + Grid Connection
  slots: number; roomMaxCols: number; offerScale: number;
  upgradePriceMult: number; goalMult: number;
}
```

- Helpers: `serverStats(s, kind)` → `{ watts, compute, heat }`, `coolingOf(s, kind)`, `priceOf(s, kind)`, `upgradePrice(s, id)`, `perkPrice(s, id)`, `effectivePay(s, contract)`.
- `tick()` computes `ctx.mods = mods(d)` once at the start. A tier-up in `stepStats` takes effect from the next tick. Actions call `mods(s)` directly.
- **Identity rule:** on a fresh v2 state (Tier 1, no upgrades, no perks), every multiplier is 1 and every value equals the v0.1 `BALANCE` number. A test pins this, and it keeps the existing tests valid.
- Systems to rewire in M10: `power.ts` (server watts, mains), `heat.ts` (server heat, cooling), `timers.ts` (repair ticks), `contracts.ts` (compute in `allocate`, pay, satisfaction, slots, offer scale), `economy.ts` (electricity), `actions.ts` (prices, refunds, repair cost, slots, room cap). M9 already routes slots, room cap and offer scale through `mods()`.

### 13.8 UI

- **Right panel tabs:** Info · Contracts · Progress · Upgrades · Stats. Keep the labels short and check the layout at 1200px.
- **Progress tab:** tier card (badge, name, current rewards) → next tier's goals as 3 progress bars with numbers → "Next tier unlocks" list → licences (owned ✓ / Buy $X / "Tier N") → Sell company panel (from Tier 3, locked until Tier 4, with the ◆ preview).
- **Upgrades tab:** one row per upgrade with its name, level pips ●●○○○, the effect as "now → next" and a Buy $X button. Tier-locked rows are dimmed and say "Tier N".
- **Top bar:** a tier chip after Rep ("T3 Colocation"; its tooltip lists the next goals). A ◆ chip appears once `meta.runs > 1` or ◆ > 0.
- **Build menu and rack panel:** lock tooltips come from `availability()`. "+ Basic / + Pro / + Blade" all use it.
- **Screens (`screens.ts`):** Rebirth, Perk shop. Game over gets "Found new company". The main menu shows "Run 3 · ◆ 4" under Continue. The Delete save confirm says perks are lost too.
- **Tier-up:** a toast plus a 2s glow on the tier chip and the Progress tab label. No modal, so play isn't interrupted.
- **Hints (M13):** first tier-up → "Open Progress to buy licences". First affordable upgrade → "Upgrades improve what you already own". Tier 4 → "You can now sell the company for ◆".
- **Colours:** the tier chip uses `--accent`. ◆ gets a new violet `--meta` token, mirrored in the canvas palette if it's ever drawn there.
- **Hotkeys (M11):** G Substation, L Chiller. Tabs get no keys.
- **Debug panel (DEV):** Tier +1, Unlock all (Tier 6 rewards and all licences via `flags.unlockAll`), Max upgrades, +10 ◆, Sell company now (skips the tier check). All of them go through `debug*` actions.

### 13.9 Late-tier content (M11, U3)

| Item | Kind | Cost | Power | Effect | Licence |
|---|---|---|---|---|---|
| Substation | Entity, hotkey G | $8,000 | — | +10,000W capacity | Tier 4, $10,000 |
| Chiller | Entity, hotkey L | $12,000 | 2,000W | 40 cooling, radius 3 (7×7) | Tier 5, $20,000 |
| Blade Server | Server (rack slot) | $9,000 | 1,600W | 150 compute, 20 heat | Tier 5, $30,000 |

- Blade: $60 per compute and 10.7W per compute, against the Pro's $70 and 17.5W. But 4 blades put 80 heat on one tile, so they need a Chiller nearby.
- Drawing (flat shapes, §6): Substation is a dark box with a lightning bolt. Chiller is a blue circle with radial fins.
- The heat grid's cooling pass already loops over each unit's radius. Radius 3 needs a test with walls clipping the square.

### 13.10 Balance bot and pacing targets (M13)

**Bot additions:**
- Buy a licence once it's open and cash minus the reserve covers it. Priority: Pro, CRAC, UPS, Substation, Blade, Chiller.
- Buy the cheapest open upgrade when cash minus the reserve ≥ 3 × its price.
- Prefer Blade > Pro > Basic when licensed and affordable. Place Chillers instead of CRACs from Tier 5.
- Sell the company once run lifetime ≥ `--rebirthAt` (default $300k) and tier ≥ 4. Between runs, buy the cheapest perk until ◆ runs out.
- New flag `--runs N` (default 1 = never sell). Output adds minutes to each tier, licence purchase times, upgrade spend share, ◆ per run and the run-over-run speedup.

**Targets** (a human at 1×; the bot runs about 1.3–1.5× faster):

| Milestone | Target |
|---|---|
| Tier 2 Startup (3rd contract slot) | ~5 min |
| Tier 3 Colocation (Pro and CRAC licences) | 20–30 min (replaces spec §13's "$25k Pro unlock") |
| Tier 4 Regional (selling opens) | ~60 min |
| Tier 5 National | ~2 h |
| Tier 6 Hyperscale | ~3 h |
| $1M, first run, no perks | 3–4 h (unchanged) |
| ◆ from a first sale at Tier 4–5 | 6–10 |
| Run 2 reaching Tier 4 | 30–40% faster than run 1 |
| Upgrade spend | 40–55% of gross up to $1M (B8: upgrades are the main money sink; the full list costs ~$1.46M; was 15–25%) |
| Electricity share, server payback | Unchanged (spec §13) |

More slots earlier (M9) will speed the economy up. Expect M13 to lower the offer pay rate or growth to bring $1M back to 3–4 hours. Don't retune during M9–M12 unless something is obviously broken.

### 13.11 Tests (v0.2)

| M | Tests |
|---|---|
| 9 | Each goal kind blocks and allows a tier; at most one tier per tick; no demotion when rep falls; slots, room cap and offer scale per tier; `availability()` reasons (tier vs licence); `buyLicence` checks tier, cash and already-owned; `placementError` / `addServer` reject unlicensed kinds; `expandRoom` stops at the cap and never shrinks; v1 → v2 migration (tier, licences, contracts and room kept, `unlocksAnnounced` dropped); `mods()` identity on a fresh state; `unlockAll` opens everything. These replace the M5 "unlock thresholds" tests. |
| 10 | Each upgrade changes exactly its own number at level n (compute, watts, heat, cooling, prices, electricity, repair cost and ticks, pay, satisfaction loss); price curve; max-level and tier rejections; sell refund uses the current price; §6.2 sanity check at level 0; Power Flicker still exactly 2 ticks with On-call Techs maxed. |
| 11 | Substation capacity; Chiller radius-3 coverage (7×7, clipped by walls); Blade stats; licence gating; trip order unchanged with mixed server kinds. |
| 12 | ◆ formula; `sellCompany` rejects below Tier 4 and while between runs; it keeps meta and resets everything else; `foundCompany` is deterministic (same state → same new run) and applies start perks; perk prices, max level, only between runs; Patents keeps licences; bankruptcy keeps meta and allows `foundCompany`; win screen once per profile; save round-trip mid-run and between runs. |
| 13 | Bot deterministic per seed with `--runs 3`; run 2 reaches Tier 4 faster than run 1 on every seed. |
