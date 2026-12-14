# DESIGN.md — Server Farm Tycoon

How the game is built. The spec (`SERVER_FARM_TYCOON_SPEC.md`) says **what** v0.1 is; this file says **how**. This file holds the core that every sim change touches (§1–§5). Every later system has its own file under `docs/design/`; open only the one you're working on.

- **Current values** are in `src/balance.ts`. Numbers in the design files are the ones chosen at the time and may have been retuned since (the balance decisions in `AGENT.md` say when).
- **Types**: `src/state.ts` is the source of truth. §2 shows the v0.1 core; later sections list what each version added.
- Code comments cite sections as `DESIGN §n.m`. Look the number up in the index.

## Index

| § | Topic |
|---|---|
| §1–§5 | This file: architecture, core types, `balance.ts` layout, tick pipeline, actions |
| §6–§8 | [UI layout and visual language, input, debug panel](docs/design/06-08-ui-input-debug.md) |
| §9–§10 | [Save/load and the balance simulator (v0.1)](docs/design/09-10-save-balance-sim.md) |
| §11 | [Spec ambiguities and their resolutions](docs/design/11-spec-resolutions.md) |
| §12 | [Tests by milestone (v0.1)](docs/design/12-tests-v0.1.md) |
| §13 | [v0.2: company tiers, licences, upgrades, rebirth, late-tier kit](docs/design/13-progression.md) |
| §14 | [v0.3: bigger racks, rack jobs, client types, detailed art](docs/design/14-racks-jobs-clients-art.md) |
| §15 | [v0.3: more rack jobs, DDoS attacks, art and balance](docs/design/15-more-jobs-ddos.md) |
| §16 | [v0.4: quality of life, telemetry, achievements](docs/design/16-qol-telemetry-achievements.md) |
| §17 | [v0.5: server builds, Founder Skill Tree, rebirth animations](docs/design/17-builds-skilltree-rebirth-anim.md) |
| §18 | [v0.6: server wear and sound](docs/design/18-wear-sound.md) |
| §19 | [v0.7: locations and the bank](docs/design/19-locations-bank.md) |
| §20 | [First-run tutorial](docs/design/20-tutorial.md) |
| §21 | [Handbook and feature guides](docs/design/21-handbook-guides.md) |
| §22 | [v0.8: energy (time-of-use prices, Battery Banks, rooftop solar)](docs/design/22-energy.md) |
| §23 | [v0.9: Game Studio (clusters, game development, live games, fans)](docs/design/23-game-studio.md) |
| §24 | [v1.0: Live Ops (hype and marketing, holidays and live events, rivals, the Game Awards)](docs/design/24-live-ops.md) |
| §25 | [v2.0: Eras: from the basement to a company that runs itself (the arc, tech from doing, the MMO, sites, automation, voice, the new UI)](docs/design/25-eras.md) |
| §26 | [v3.1 (planned): Alive and Shady (visible activity, grey ventures, Notoriety, more ideas)](docs/design/26-alive-and-shady.md) |
| §27 | [v3.0 "98": the Windows 98 desktop, pixel art, research, tune-ups, globe projects, a living log (V21)](docs/design/27-win98.md) |
| §28 | [V22: a data-centre tycoon about automating everything (clients hosted on clusters, the anchor MMO, scripts with levels, lights out; the studio retired)](docs/design/28-automation.md) |
| §29 | [V23: refining the UI (the bugs, the room fitted and at a glance, wide screens, life in the room, the world map, the checks)](docs/design/29-polish.md) |
| §30 | [V24 Part A: the console look (tokens, the responsive shell, the kit, vector icons, the room in vector art)](docs/design/30-console.md) |
| §31 | [V24 Part B: an incremental tycoon (big numbers, geometric prices, milestones, spot, bigger blocks, time away, no game over, prestige and Legacy)](docs/design/31-incremental.md) |
| §32 | [The AI lab: train and publish your own LLMs (training runs on spare compute, GPU racks, a closed model's users served like clients, open releases, rival labs, a bonus that survives a sale)](docs/design/32-ai-lab.md) |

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
 (the v0.1–v2 bot, tools/balance-sim.ts, played src/ this way; it went at Decision 1, M93: tools/bot/ plays the core)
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
