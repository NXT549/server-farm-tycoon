# DESIGN.md — Server Farm Tycoon v0.1

How the spec (`SERVER_FARM_TYCOON_SPEC.md`) turns into code. The spec says **what**; this file says **how**. Where the spec is silent or ambiguous, §11 gives the resolution. All resolutions were decided by the agent under the user's delegation (AGENT.md D1).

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
