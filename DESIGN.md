# DESIGN.md — Server Farm Tycoon v0.1, v0.2 (+ v0.3 plan)

How the spec (`SERVER_FARM_TYCOON_SPEC.md`) turns into code. The spec says **what**; this file says **how**. Where the spec is silent or ambiguous, §11 gives the resolution. All resolutions were decided by the agent under the user's delegation (AGENT.md D1).

§1–§12 describe v0.1 as built (M1–M8). §13 is v0.2 (M9–M13: company tiers and licences, upgrades, rebirth). **§14 is the v0.3 plan** (M14–M18: bigger racks, rack jobs, client types, detailed art). The user asked for both in chat. Where §13 changes an earlier section (unlocks, contract slots, save version, bankruptcy deleting the save, the win screen), §13 wins once that milestone is built.

---

## 1. Architecture

```
            ┌──────────── browser only ────────────┐
 keyboard/  │ input.ts / ui.ts ──► actions.ts (pure) ─┐
 mouse ────►│                                        ▼
            │ main.ts: accumulator loop ──► tick(state) ──► sim/*  (pure, Node-safe)
            │      │                           │
            │      └─ requestAnimationFrame ──► render/canvas.ts + render/ui.ts (read-only)
            │ save.ts ◄──► localStorage   debug.ts (DEV only) ──► actions / tick
            └──────────────────────────────────────┘
 tools/balance-sim.ts ──► tick(state) + bot calling actions   (Node, no DOM)
```

- **Pure core:** `state.ts`, `balance.ts`, `rng.ts`, `entities.ts`, `actions.ts`, `sim/**`, and the serialise/deserialise half of `save.ts`. `actions.ts` isn't in the spec's file list. It was added so input, debug and the balance bot share one set of validated state transitions (decision A1).
- **Shell:** `main.ts`, `input.ts`, `render/**`, `debug.ts`, and the `localStorage` half of `save.ts`.
- **Transient sim output:** `tick()` returns `{ state, events: SimEvent[] }`. The renderer uses the events for floating text, flashes and toasts. Nothing in `sim/` calls the UI.

### Game loop (`main.ts`)

```ts
let acc = 0, last = performance.now();
function frame(now: number) {
  const dt = Math.min(now - last, 250); last = now;      // clamp after tab sleep
  acc += dt * state.speed / 1000;                        // speed ∈ {0,1,2,4} = ticks per second
  while (acc >= 1 && state.speed > 0) {
    const r = tick(state); state = r.state; acc -= 1; ui.consume(r.events);
  }
  if (state.speed === 0) acc = 0;
  render(state, camera, uiState); requestAnimationFrame(frame);
}
```

- The loop reads **`state.speed`**, so the sim can pause itself (win screen). Speed buttons and hotkeys call the `setSpeed` action.
- Mutation style (T2): `tick()` deep-clones its input once with `structuredClone` and passes the draft through `step*(draft, ctx)`, which mutate it in place. Actions also clone once. `tick()` and every action are pure from the outside, and tests deep-freeze their inputs.

---

## 2. Core types (`state.ts`)

```ts
type EntityKind = 'rack' | 'fanWall' | 'crac' | 'pdu' | 'ups';
type ServerKind = 'basic' | 'pro';
type ServerStatus = 'online' | 'tripped' | 'restarting' | 'failed' | 'repairing';
type EventKind = 'heatwave' | 'flicker' | 'spike';

interface Server { id: number; kind: ServerKind; status: ServerStatus; timer: number; } // timer: restarting/repairing ticks left
interface Entity { id: number; kind: EntityKind; x: number; y: number; slots?: (Server | null)[]; } // slots: racks only, length 4
interface Contract {
  id: number; client: string; compute: number; payPerTick: number;
  duration: number; remaining: number; satisfaction: number;
  acceptedAtTick: number;    // allocation order = oldest first, then id
  spikeTicks: number;        // >0 while a Traffic Spike applies
}
interface Offer { id: number; client: string; compute: number; payPerTick: number; duration: number; }
interface ActiveEvent { kind: 'heatwave'; ticksLeft: number; }   // spike lives on the Contract; flicker is instant
interface LogEntry { tick: number; text: string; }
interface RngState { s: [number, number, number, number]; }      // sfc32 or xoshiro128**, uint32 words

type SimEvent =
  | { type: 'income'; rackId: number; amount: number }         // amount is split across racks by compute served
  | { type: 'serverFailed'; rackId: number }
  | { type: 'toast'; level: 'info' | 'warn' | 'bad'; text: string }
  | { type: 'unlocked'; what: string }
  | { type: 'gameOver' } | { type: 'won' };

interface GameState {
  saveVersion: 1;
  tick: number;              // absolute hour counter; day = floor(tick/24)+1, hour = tick%24
  speed: 0 | 1 | 2 | 4;      // starts 0 (paused)
  rng: RngState; seed: number;
  cash: number; lifetimeEarnings: number;
  reputation: number;        // clamped 0–100
  roomCols: number; roomRows: number; expansions: number;
  entities: Entity[];
  temps: number[];           // row-major, roomCols × roomRows, all floor tiles
  offers: Offer[]; offersRefreshAt: number;           // initial 12
  contracts: Contract[]; contractsCompleted: number;
  power: { draw: number; capacity: number; overloaded: boolean; lastOverloadToastTick: number };
  uptimeHistory: boolean[];  // last 24 ticks
  day: { allServed: boolean; hadContract: boolean };   // reset at each day boundary
  incomeHistory: number[];   // last 6 ticks of net cash change
  events: { nextAt: number; active: ActiveEvent[]; log: LogEntry[] };
  negativeCashTicks: number;
  unlocksAnnounced: string[];                          // so each unlock toast fires once
  flags: { gameOver: boolean; won: boolean; keepPlaying: boolean; hintsDismissed: boolean;
           hints: { accepted: boolean; placedServer: boolean; unpaused: boolean };
           unlockAll: boolean };                       // unlockAll: debug only
  nextId: number;
}
```

Rules:
- `GameState` is plain JSON, so `save.ts` is `JSON.stringify` plus a version check.
- Entities and servers share the `nextId` counter. "Newest first" means the highest id.
- `temps` is resized on room expansion. New columns start at ambient.
- `isUnlocked(state, item) = flags.unlockAll || lifetimeEarnings ≥ unlock`. Unlocks are never stored. Debug "unlock everything" sets the flag and leaves earnings alone, so contract slots, offer sizes and the win check are unaffected.

---

## 3. `balance.ts` layout

A single exported `const BALANCE = { … } as const`, grouped by system. **The block below shows the original spec values. The tuned values live in `src/balance.ts`** (balance pass B1 in AGENT.md changed mains, starting cash, electricity, offer growth, reputation gains and slot spacing).

```ts
export const BALANCE = {
  start: { cash: 5000 /* S1 */, reputation: 10, mainsW: 2000, cols: 10, rows: 6 },
  time: { ticksPerDay: 24 },
  room: { tilePx: 48, expandCols: 4, expandBaseCost: 4000, expandMult: 1.8, maxCols: 30, zoomMin: 0.5, zoomMax: 2 },
  entities: {
    rack:    { cost: 1000, watts: 0,    slots: 4, unlock: 0 },
    fanWall: { cost: 700,  watts: 100,  cooling: 6,  radius: 1, unlock: 0 },
    crac:    { cost: 4500, watts: 1200, cooling: 20, radius: 2, unlock: 15000 },
    pdu:     { cost: 1500, watts: 0,    capacityW: 3000, unlock: 0 },
    ups:     { cost: 3000, watts: 50,   unlock: 10000 },
  },
  servers: {
    basic: { cost: 600,  watts: 250, compute: 10, heat: 4, unlock: 0 },
    pro:   { cost: 2800, watts: 700, compute: 40, heat: 9, unlock: 25000 },
  },
  power: { restartDelay: 2, electricityPerW: 0.004, overloadToastEvery: 6 },
  heat: { ambient: 22, mult: 2.5 /* H1: spec says 2, see §11 */, approach: 0.15, diffusion: 0.1, warn: 35, crit: 45, failChance: 0.02 },
  repair: { costFrac: 0.25, ticks: 3 },
  sellRefund: 0.5,
  contracts: {
    first: { client: 'Local Dental Clinic', compute: 10, payPerTick: 7, duration: 96 },
    offersShown: 3, refreshEvery: 12, maxComputeBase: 15, maxComputePerRep: 3, minComputeFrac: 0.3,
    computeStep: 5, rateMin: 0.55, rateMax: 0.80, durationMin: 72, durationMax: 240,
    startSatisfaction: 100 /* C2 */, satServed: 2, satUnserved: 5, satMax: 100,
    cancelPenaltyTicks: 5, completeBonusTicks: 10,
    repCancelled: 8, repManualCancel: 4, repCompleted: 3, repDailyUptime: 1, repMin: 0, repMax: 100,
    slotsBase: 2, slotsPerLifetime: 20000, slotsMax: 8,
  },
  events: { timerStartsAt: 48, gapMin: 48, gapMax: 96,
            heatwave: { mult: 1.3, ticks: 24 }, spike: { mult: 1.5, ticks: 12 }, logSize: 20 },
  economy: { bankruptTicks: 48, winLifetime: 1_000_000, incomeAvgTicks: 6, uptimeWindow: 24 },
  ui: { autosaveMs: 30000, moneyTextThrottleTicks: 6, debugCash: 10000, debugSkipTicks: 24 },
} as const;
```

`entities.ts` builds the build-menu definitions (label, hotkey, cost, unlock text) from `BALANCE`. The name generator's word lists (adjectives, places, business types) live in `entities.ts`. They're content, not tunables.

---

## 4. Tick pipeline (`sim/tick.ts`)

```ts
export function tick(s: GameState): { state: GameState; events: SimEvent[] } {
  if (s.flags.gameOver) return { state: s, events: [] };
  const ev: SimEvent[] = [];
  s = stepPower(s, ev);       // §6.1
  s = stepHeat(s, ev);        // §6.2
  s = stepFailures(s, ev);    // §6.3 failure rolls
  s = stepContracts(s, ev);   // §6.4 allocate, pay, satisfaction, complete/cancel, offers refresh
  s = stepCosts(s, ev);       // §6.5 electricity
  s = stepStats(s, ev);       // §6.6 uptime, income avg, rep day bonus, unlock toasts, bankruptcy, win
  s = stepTimers(s, ev);      // countdowns: restarting, repairing, heatwave, spike (decision T1)
  s = stepEvents(s, ev);      // §8 schedule & fire
  return { state: { ...s, tick: s.tick + 1 }, events: ev };
}
```

### 4.0 Timer convention (decision T1)
All countdowns decrement in **one place, `stepTimers`**, which runs after stats and before events. **A status or effect with timer N stays in force for exactly N tick() calls**, counting the tick it was set in when it was set by an earlier step of that tick, and counting the next tick when it was set by an action between ticks or by `stepEvents`. Concretely:

| Thing | Set by | In force during | Test asserts |
|---|---|---|---|
| Restart (2) | stepPower at tick T | T, T+1. Online at T+2 | 2 ticks without compute after recovery starts |
| Repair (3) | action before T | T, T+1, T+2. Done at the end of T+2 | 3 contract steps with no compute |
| Heatwave (24) | stepEvents at T | T+1 … T+24 | 24 heat steps with ×1.3 |
| Spike (12) | stepEvents at T | T+1 … T+12 | 12 contract steps with ×1.5 |
| Flicker | stepEvents at T | trips everything; recovery starts T+1, so offline T+1, T+2 | 2 ticks offline (matches spec "trip for 2 ticks") |

When a timer reaches 0 in `stepTimers`: restarting → `online`. Repairing → `online` if `power.draw + watts ≤ power.capacity` (and draw is updated), otherwise `tripped` (normal recovery takes over). A heatwave is removed. `spikeTicks` stops applying.

### 4.1 Power
1. `capacity = mainsW + Σ pdu.capacityW`.
2. `draw = Σ (online + restarting) servers + Σ cooling units + Σ UPS`. Restarting servers count so their watts stay **reserved** (decision P1, an intentional extension of the spec's draw definition). Tripped, failed and repairing servers draw 0. Electricity (§4.5) is charged on this draw.
3. `overloaded = draw > capacity` (measured here, before tripping).
4. While `draw > capacity` and any server is online or restarting: trip the one with the **highest id** (status `tripped`, timer 0) and subtract its watts. Cooling and UPS never trip (P2: if they alone exceed capacity, `overloaded` stays true).
5. **Recovery:** for tripped servers in **lowest id first** order, if `draw + watts ≤ capacity`, set `restarting` with `timer = restartDelay` and add its watts to `draw`.
6. If `overloaded` and `tick − lastOverloadToastTick ≥ overloadToastEvery`, emit a `bad` "Power overload" toast and update `lastOverloadToastTick`.

### 4.2 Heat
- Per floor tile: `heatIn = Σ heat of online servers in a rack there × (heatwave ? 1.3 : 1)`. `coolingIn = Σ cooling of units with Chebyshev distance ≤ radius` (cooling stacks).
- `target = ambient + max(0, heatIn − coolingIn) × mult`. Then `T += approach × (target − T)` on every floor tile.
- Diffusion is double-buffered from a copy, so order doesn't matter: `T += diffusion × (avg(in-room floor neighbours) − T)`. Walls are adiabatic (H2).
- Hottest tile (value + coordinates) is derived for the Stats tab, not stored.

### 4.3 Failures & repairs
- For each rack tile with `T > crit`, each online server rolls `rng() < failChance`. On failure: status `failed`, emit `serverFailed`.
- `repairServer` action (§5): needs `cash ≥ costFrac × cost`. Charges immediately, sets `repairing` with `timer = 3`. Completion is handled in §4.0.

### 4.4 Contracts
- `available = Σ compute of online servers`.
- Sort active contracts by `acceptedAtTick`, then `id`. For each: `need = spikeTicks > 0 ? ceil(compute × 1.5) : compute`. If `available ≥ need` it's **served**: `available −= need`, cash and lifetime += pay, `sat = min(100, sat + 2)`. Otherwise it's **not served** (`sat −= 5`) and allocation **continues** to the next contract (C1).
- Income events: the tick's total pay is split across racks in proportion to their online compute and emitted as `income` events. The renderer throttles them.
- Then `remaining −= 1` on every active contract. Resolve in this order (C5):
  1. `sat ≤ 0` → **cancel**: cash −= 5 × pay, rep −8 (lifetime unchanged).
  2. else `remaining ≤ 0` → **complete**: cash and lifetime += 10 × pay, rep +3, `contractsCompleted++`.
- Offers: `offersRefreshAt` is a tick **count**. When `tick + 1 ≥ offersRefreshAt` (the tick that brings the clock to it), replace every unaccepted offer, fill the board to 3, and set `offersRefreshAt = tick + 1 + 12`. So the first refresh lands after exactly 12 ticks. An accepted offer leaves its card empty until then (C3). Use the same convention for every "at tick N" schedule (events in M6).
- Offer generation: `max = 15 + rep × 3`; `compute = round5(rngRange(0.3 × max, max))`, min 5; `pay = round2(compute × rngRange(0.55, 0.80))`; `duration = rngInt(72, 240)`; `client = generated name`.
- Slots: `min(8, 2 + floor(lifetime / 20000))`.

### 4.5 Costs, stats, end states
- `cash −= draw × 0.004`.
- `incomeHistory` takes the net cash change this tick (pay + bonuses − penalties − electricity; purchases excluded). The top bar shows the 6-tick average.
- Uptime: push `contracts.length === 0 || allServed` onto the 24-tick buffer. Shown as a percentage.
- Day bonus (R1): each tick, `day.allServed &&= (allServed or no contracts)` and `day.hadContract ||= contracts.length > 0`. At `tick % 24 === 23`: if both are true, rep +1. Then reset to `{ allServed: true, hadContract: false }`.
- Unlocks: for each item crossing its threshold that isn't in `unlocksAnnounced`, emit `unlocked` plus a toast and record it.
- Bankruptcy: `cash < 0` → `negativeCashTicks++`, else 0. At 48: `gameOver = true`, emit `gameOver`.
- Win: `lifetime ≥ 1,000,000 && !won` → `won = true`, `speed = 0`, emit `won`. **Keep playing** sets `keepPlaying`, and the screen doesn't show again.

### 4.6 Events
- Initial `events.nextAt = 48 + rngInt(48, 96)`. The timer *starts* at Day 3 (spec §8), so the first event falls between Day 5 and Day 7 (E3).
- When `tick ≥ nextAt`: pick uniformly from the three, then `nextAt = tick + rngInt(48, 96)`. Log it (keep the last 20) and toast it.
- **Heatwave:** add `{kind:'heatwave', ticksLeft:24}`, or refresh an existing one (no stacking).
- **Power Flicker:** if any UPS exists, log and toast "UPS absorbed a power flicker" and nothing else happens. Otherwise every online/restarting server goes `tripped` and recovers through §4.1 (E1).
- **Traffic Spike:** a random active contract gets `spikeTicks = 12`. With no active contracts, reroll among the other two (E2).

---

## 5. Actions (`actions.ts`, pure)

Every action returns `{ ok: true, state } | { ok: false, reason: string }`. The reason shows as a toast or tooltip.

| Action | Validation / effect |
|---|---|
| `setSpeed(s)` | sets `speed`. Unpausing ticks the "Unpause" hint |
| `placeEntity(kind, x, y)` | unlocked, cash ≥ cost, tile is floor, empty and in the room. Placing cooling that would overload is allowed, with a warning (P2) |
| `sellEntity(id)` | refund 50%. A rack also refunds 50% of each server inside it |
| `addServer(rackId, slot?, kind)` | unlocked, cash ≥ cost, empty slot. Goes **online now** if `draw + watts ≤ capacity`, otherwise `tripped` (N1) |
| `sellServer(rackId, slot)` | refund 50% |
| `repairServer(rackId, slot)` | status `failed`, cash ≥ 25% of cost |
| `acceptOffer(offerId)` | active contracts < slots. `acceptedAtTick = tick`, `satisfaction = startSatisfaction` |
| `cancelContract(id)` | penalty 5 × pay, rep −4 |
| `expandRoom()` | cols + 4 ≤ 30, cash ≥ `round(4000 × 1.8^expansions)` |
| `dismissHints()`, `keepPlaying()`, `newGame(seed)` | — |
| `debug*` (DEV only) | see §8 |

Purchases, repairs and expansions never take cash below 0. Only electricity and penalties can (spec §10).

---

## 6. UI layout & visual language

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ $12,340  +$18.4/t   Day 3, 14:00   [⏸][1×][2×][4×]   Rep 14   Up 96%   ⚡ 1,450 / 2,000W │
├──────────┬────────────────────────────────────────────────┬───────────────────────┤
│ BUILD    │                                                │ [Info][Contracts][Stats] │
│ Rack   R │                 canvas (room)                  │                       │
│ Fan    F │                                                │      tab content      │
│ CRAC   C │                                                │                       │
│ PDU    E │                                                │                       │
│ UPS    U │                                                │                       │
│ ──────── │                                                │                       │
│ Expand → │                     [toasts, bottom-centre]    │                       │
└──────────┴────────────────────────────────────────────────┴───────────────────────┘
```

- Fixed-width panels (left ~180px, right ~300px). The canvas fills the rest and resizes with `devicePixelRatio`. Minimum supported viewport: 1280×720.
- **Build menu:** each button shows the name, cost and hotkey. It's greyed out when locked or unaffordable. The tooltip shows the price, or "Unlocks at $15,000 lifetime earnings". The Expand button shows its current cost.
- **Build hotkeys (K1):** R rack, F fan wall, C CRAC, E PDU, U UPS. These avoid the reserved keys: WASD/arrows pan, H heat, P power, Space pause, 1/2/3 speed (1×/2×/4×), Esc cancel, backtick debug.
- Font: system UI stack. Monospace (`ui-monospace`) for numbers so they don't jitter.

### Palette (CSS custom properties, mirrored in `render/canvas.ts`)

| Token | Use | Value |
|---|---|---|
| `--bg` | page | `#0f1419` |
| `--panel` | side panels, top bar | `#161c24` |
| `--floor` / `--floor-grid` | tiles / grid lines | `#1e2630` / `#273140` |
| `--wall` | walls | `#3a4656` |
| `--text` / `--muted` | text | `#e6edf3` / `#8b98a5` |
| `--ok` | online pip, valid ghost, positive income | `#3fb950` |
| `--warn` | 35°C, repairing pip | `#d29922` |
| `--bad` | 45°C, failed pip, invalid ghost, negative income | `#f85149` |
| `--off` | tripped pip; restarting pip = `--off` pulsing toward `--ok` | `#6e7681` |
| `--empty` | empty slot pip | `#0b0f14` |
| `--cool` | heat-map cold end, cooling radius outline | `#388bfd` |

### Entity drawing (flat shapes, 48px tile)
- **Rack:** dark rounded rect with 4 slot pips stacked vertically, coloured by status (spec §5, plus restarting as above).
- **Fan wall:** square with a circle and 3 blade arcs. **CRAC:** larger rounded square with a snowflake. **PDU:** square with a lightning bolt. **UPS:** square with a battery glyph.
- Selecting or hovering a cooling unit shows its radius as a dashed `--cool` outline.
- **Ghost:** the item at 50% alpha, tinted `--ok`/`--bad`.
- **Heat overlay (H):** `--cool` at ≤22°C → transparent at ~28 → `--warn` at 35 → `--bad` at 45+, at 55% alpha. Hover shows the tile's °C.
- **Power overlay (P):** unpowered things at 25% alpha. Powered entities are labelled with their watts.
- **Server failure flash:** the rack tile pulses `--bad` 3 times over about 1s.
- **Floating +$:** at most one per rack every 6 ticks, summing income in between. It drifts up 20px and fades over 1s.

### Right panel tabs
- **Info:** entity name and stats, slot list with status and per-slot actions (Add Basic, Add Pro, Repair, Sell), sell-entity button. Greyed out plus a tooltip when locked or unaffordable.
- **Contracts:** offers (up to 3 cards: client, compute, $/tick, duration, total value, Accept, disabled when slots are full) and an active list (satisfaction bar, ticks remaining, Cancel with confirm). Header: `Active 2 / 3`.
- **Stats:** power bar (red when `overloaded`), compute used/available, hottest tile °C plus coordinates, event log (last 20).

### Screens
Main menu (New Game / Continue if a save exists / Delete save with confirm), old-save prompt, bankruptcy countdown banner while cash < 0 (`Bankrupt in 31h`), game over (days survived, lifetime earnings, contracts completed, Restart), win (same stats plus Keep playing). First-run hint box: 3 steps ticked automatically from `flags.hints`, dismissible.

---

## 7. Input (`input.ts`)

- Mouse to tile: `tile = floor((mouse − canvasOrigin) / (tilePx × zoom) + camera)`.
- Left-click: place in build mode, otherwise select (an empty tile deselects). Shift keeps build mode on after placing. Right-click without dragging, or Esc, cancels build mode. Right-drag pans.
- Wheel zooms around the cursor, clamped to 0.5–2. WASD/arrows pan.
- Camera, selection, build mode and overlays live in `uiState`, not `GameState`. They aren't saved.

---

## 8. Debug panel (`debug.ts`, spec §12)

Only loaded under `if (import.meta.env.DEV)` (dynamic import, so production builds tree-shake it). Backtick toggles it. Every button goes through a pure action or `tick()`:

| Button | Implementation |
|---|---|
| +$10k | `debugAddCash(state)`: cash only, lifetime unchanged |
| Skip 24 ticks | call `tick()` 24 times and feed every event to the UI |
| Trigger Heatwave / Flicker / Spike | `debugTriggerEvent(state, kind)`: same code path as §4.6 |
| Unlock everything | sets `flags.unlockAll` |
| Show temperatures | `uiState.debugTemps`: draws °C on each tile |
| Show RNG seed | displays `state.seed` (and the current tick) |

---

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

---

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

---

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

---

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

---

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


---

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


---

## 16. v0.4: quality of life, telemetry, achievements (M22–M24)

**Status:** M22–M24 built 2026-10-18; waiting on the user's playtest. After v0.3 the user said "just keep working on the game" twice without playtest feedback (decision V6). v0.4 adds no new sim mechanics. It makes the existing game easier to run, easier to read and gives long-term goals. Sound and a public release stay out until the user asks.

### 16.1 Quality of life (M22)

- **Fill rack** (`fillRack(s, rackId, kind)`): fills a rack's empty slots with one server kind, left to right, while cash and the licence allow. It's one action with one result. Each server follows the normal rule: online if its watts fit, else tripped (N1). It fails only if nothing could be added.
- **Repair all** (`repairAll(s)`): repairs every failed server, lowest id first, while cash allows. It fails only if none could be repaired. The top bar shows a `🔧 Repair n · $x` button while any server has failed.
- **Two-step sell** for a rack that holds servers, done in the panel like contract cancel (no `window.confirm`).

### 16.2 Telemetry (M23)

- The Stats tab gets a **History** card with three small charts over the last 72 ticks. Income per tick shows Contracts and the other jobs stacked. Power draw is drawn against capacity. The hottest tile is drawn against the warning and critical lines.
- **PUE** = total draw / server draw (1.00 = all power reaches servers). Cooling, Firewalls and the UPS raise it. Data centres aim for 1.1–1.5.
- History lives in the shell (`ui.history`), sampled after every tick. It isn't saved, so a reload starts the charts fresh. The sim and the save don't change.

### 16.3 Achievements and pacing (M24)

- 16 profile achievements in `meta.achievements` (kept across companies). Each is checked in `stepStats` after the tier-up check, so the tick order is unchanged. The definitions are pure predicates on the state, plus counters the state already has. Unlocking one shows a toast. A list on the Progress tab shows what's done and what's left.
- Older saves get `meta.achievements = []` when loaded (a field added within v4, like `tipsDismissed`), so no version bump is needed.
- **Pacing:** nudge the job economy so the bot's $1M moves from ~1.9h toward 2.2h (≈3h for a person). The current numbers are B5.

### 16.4 Tests

| M | Tests |
|---|---|
| 22 | `fillRack` fills only empty slots, stops at cash, respects licences, trips servers that don't fit, refuses a full rack; `repairAll` repairs lowest id first while cash lasts, refuses when nothing is failed; both are pure. |
| 23 | Shell-only: build, and checked by hand in the browser. A pure `pue(s)` helper is unit-tested. |
| 24 | Each achievement unlocks on its condition and only once; they're kept across `foundCompany`; an old save loads with an empty list; the bot is still deterministic; pacing report. |


---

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

## 18. v0.6: server wear and sound (M29–M31)

Requested by the user in chat ("keep working on the game") with an approved plan (decision V8). Wear comes from the user-shared review's hardware degradation (§2.3.3); sound from its Web Audio section (§4), which spec §14 had out of scope. Not taken, as before: loans, directional heat, power circuits, 42U parts, the payout formula.

### 18.1 Wear (M29, decision SV7)
- Every server has `wear` 0…1 (0 = new). Each tick in `stepFailures` (§6.3, after heat failures; tick order unchanged), online servers gain `BALANCE.wear.perTick` × 3 above 35°C (`heat.warn`) × 8 above 45°C (`heat.crit`) × the job multiplier (mining, training ×1.5). Offline, tripped, failed and repairing servers don't age.
- From `failFrom` (0.6) a server may fail each tick with chance `failMax × ((wear − 0.6) / 0.4)²` (1% at full wear). The roll uses `state.wear.rng`, its own stream like DDoS, so the main RNG sequence is unchanged. A worn-out failure is a normal `failed` server (repair as usual) and counts in `wear.failures`.
- Crossing 0.6 emits `serverWorn`; at most one "worn" toast per 24 ticks.
- Save v6: servers get `wear`, state gets `wear: { rng, failures, lastToastTick }`, meta gets `serviced`. v5 → v6 starts every server at 0.

### 18.2 Servicing
- **Service rack** (`serviceRack`): every working server in the rack (not failed or repairing) back to 0 wear, instantly, no downtime. Cost per server = base server price × `serviceFrac` (0.2) × wear × `repairCostMult` (On-call Techs and Maintenance Crew levels 2–3 make it cheaper, like repairs). A worn Basic at 0.6 costs $108 (B9), against $150 for a repair.
- **Service all** (`serviceAll`): racks with a server at ≥ 0.6, most worn first, while cash lasts (like Repair all).
- A finished repair resets wear (new parts).
- Maintenance Crew (level 1) also services servers at ≥ 0.6 on its own in the timers step, most worn first, while cash covers it.

### 18.3 UI
- Rack inspector: a health bar per server (100% − wear, amber from the worn line) and "🧰 Service $x" on the Servers card.
- Top bar: "🧰 n · $x" (Service all) while any rack has a worn server.
- Canvas: worn servers' LEDs alternate amber; such racks show a small amber wrench tag.
- Tip `wear` on the first worn server.

### 18.4 Sound (M30, decision SND1)
- Shell only: `src/render/audio.ts` (Web Audio synth) and `src/render/sounds.ts` (pure event → sound mapping, tested). Nothing in `src/sim` and no asset files. Hard rule 2 holds: the noise buffer comes from a fixed LCG, not `Math.random`.
- The `AudioContext` starts on the first click or key press (autoplay rules) and is suspended while the tab is hidden.
- Buses: master → effects and ambience. **Ambience** is a 50/100 Hz mains hum plus low rumble that follows power draw ÷ capacity, and an airy fan band that grows with the number of fan walls, CRACs and Chillers. It fades out while paused or behind a menu.
- **Effects**: click on every button, place, error buzz on a rejected action, chime (contract or job payout), ding (other good news), warn, two-tone alarm (bad toasts), DDoS siren, failure crackle, worn chirp, tier-up fanfare, achievement and skill-purchase arpeggio, game-over fall. Sale cinematic: power-down sweep, SOLD stamp thump at 36%, ◆ gem ticks from 72%, a closing chime; skipping cancels what's left. Found cinematic: a swell and a chime.
- `soundsFor(events, now, memory)`: one sound per id per batch, per-sound throttles (`BALANCE.audio.throttleMs`), at most `maxVoices` (3) per batch in `BALANCE.audio.priority` order. A failure's crackle replaces its alarm toast; a worn chirp replaces its warn toast.
- Settings (viewer preference, not `GameState`): master 60%, effects 80%, room hum 40%, mute, in localStorage `sft.audio`. The main menu has 🔊 On/Off and −/+ per channel; the top bar has a 🔊/🔇 button; **M** toggles mute.

### 18.5 Balance and polish (M31, decision B9)
- Bot: services a rack once its working servers average 0.5 wear, with 2× the cost spare. The report adds the service spend share, worn-out failures and mean server wear at $1M.
- Numbers: `wear.perTick` 0.00043 → **0.0011** (~550 ticks, about 9 minutes at 1×, from new to worn on a cool rack; ~180 ticks on a hot one), `serviceFrac` 0.2 → **0.3** (a service at the worn line costs 18% of the server's price, under a repair's 25%).
- Targets: service spend 2–5% of gross up to $1M (bot 2.8%); worn-out failures rare for a player who services (bot 0); pacing unchanged from B8 within noise.
- A bot that never services: ~144 worn-out failures by $1M, about one a minute, with the same pacing (it repairs at once, and a repair resets wear). So for the bot, neglect costs attention and downtime rather than money. For a person, constant failure toasts and contract downtime are the cost.
- Achievements 17–18: **Well Oiled** (service 50 servers on the profile) and **Silent Running** (reach Tier 4 with no worn-out failure in that company).
- README covers wear, servicing, sound and M; the one-file download is rebuilt.

### 18.6 Tests
| M | Tests |
|---|---|
| 31 | Bot services racks and stays deterministic; Well Oiled and Silent Running conditions; achievement table has 18 unique ids; the heat-failure test keeps wear under the worn line. |
| 30 | Event → sound mapping; one per batch and failure crackle replacing its alarm; throttling and release; voice cap with priority; determinism. `audio.ts` checked in the browser (context runs after a gesture, every voice builds nodes, mute silences, settings persist). |
| 29 | Wear rate by temperature and job; only online servers age; `serverWorn` once; failure curve; worn failures on the wear stream with the main RNG unchanged; determinism; service cost, reset, refusals, On-call discount; Service all most-worn-first with partial cash; repair resets wear; Maintenance Crew auto-service; v5 → v6 migration. |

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

## 20. First-run tutorial (M35, decisions V10, TU1)

Requested by the user in chat: "a tutorial with animations when you start a new game for the very first time".

- **When:** a brand-new profile starts with `flags.tutorialStep = 0`. Saves from before M35 load with `null` (their players know the game). New companies copy the flag, so once finished or skipped it never comes back by itself. ☰ Menu has **Replay tutorial** (during a company).
- **Steps** (`src/tutorial.ts`, pure): welcome → accept the first contract → pick Server Rack → place it → add a Basic server → unpause → get paid → power → heat → progress → done. The five action steps finish when the player does the thing (`actionDone`, reading the state plus the UI's `buildKind`); `resolveStep` moves past any already done, so a replay mid-game or doing things out of order never asks for something finished. Info steps have **Next**. Every card has **Skip tutorial**.
- **Overlay** (`src/render/tutorial.ts`): a spotlight (a box with a huge dim shadow) glides between the real controls; a pulsing ring marks the target; an animated hand bobs at action targets (taps with a ripple on the suggested floor tile, points down when there's no room below); the step card slides in next to the target with a progress bar. The welcome card has a small CSS rack with blinking LEDs and a spinning fan; the last card bursts confetti (positions from `hash2`, not `Math.random`). The overlay ignores the pointer except on the card, so the player clicks the real buttons. Steps that point into the side panel open the right tab and scroll the button into view once. Sounds: a ding per finished action step, a fanfare at the end. Reduced motion turns off the movement.
- **Finishing** closes the old "Getting started" box (`hintsDismissed`); **skipping** leaves it as a lighter guide. Tips wait until the tutorial is over.

| M | Tests |
|---|---|
| 35 | New games start at the welcome; info vs action steps; each action step finishes on its action (and `buildKind` for picking the rack); replay skips done steps but never passes the last; step validation and purity; finish vs skip and the hints box; Replay and its between-companies refusal; new companies copy the flag; old saves skip the tutorial, mid-tutorial saves keep their step. The overlay is checked in the browser. |
